import { useState, type FormEvent } from 'react';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { isMessageKey, useI18n } from '../i18n';
import { PublicKey } from '../vault/parts';
import { KEEPS, useBackupDisks, useMachineWrite, type BackupStatus, type Keep } from './api';
import {
  composed,
  destinationOf,
  DESTINATIONS,
  FIELDS,
  isDrive,
  isS3,
  isSftp,
  keysOf,
  type Destination,
  type FieldName,
  type Fields,
} from './destinations';
import { Failure, useFormats } from './parts';
import { useSlots } from './slots';
import { Button, Input, TextArea } from '../controls';

const DEFAULT_KEEP: Keep = { hourly: 24, daily: 7, weekly: 4, monthly: 12 };
/** How often a restore test may be asked for here; the agent's own default is the week. */
const TESTS = ['1d', '7d', '14d', '30d', 'never'];
const JURISDICTIONS = ['', 'eu', 'fedramp'] as const;
/** OneDrive slows down whoever asks more often. */
const ONEDRIVE = { RCLONE_TPSLIMIT: '10' };
const KEPT = '••••••••';
const DRAFT = 'machine-backup-draft';

interface Draft {
  fields: Fields;
  at: string;
  keep: Keep;
  test?: string;
}

/** How often copies are restore-tested, `7d` or `never` as the agent keeps it, in words. */
export function useTestEvery() {
  const { t } = useI18n();
  const format = useFormats();
  return (value: string) => {
    const named = `machine.backup.test.${value}`;
    if (isMessageKey(named)) return t(named);
    const days = /^(\d+)d$/.exec(value);
    return days
      ? t('machine.backup.test.days').replace('{n}', format.number(Number(days[1])))
      : value;
  };
}

/** What the form held as its person left to sign in to a drive. */
function drafted(): Draft | null {
  const kept = sessionStorage.getItem(DRAFT);
  return kept && JSON.parse(kept);
}

/** The variables as `NAME=value` lines, null while a line is not one. */
function variables(text: string): Record<string, string> | null {
  const lines = text.split('\n').flatMap((line) => line.trim() || []);
  const pairs = lines.map((line) => /^([A-Z][A-Z0-9_]*)\s*=\s*(.+)$/.exec(line));
  return pairs.every((pair) => pair !== null)
    ? Object.fromEntries(pairs.map((pair) => [pair[1], pair[2]]))
    : null;
}

/** The machine's backup rule: first where the copies go, then only what that place asks for. The
 * machine never shows its keys, and keeps them while the rule stays with the same repository. */
export function RuleForm({
  status,
  hostname,
  returned,
  onClose,
  made,
}: {
  status: BackupStatus;
  hostname: string;
  /** The drive whose sign-in the person comes back from. */
  returned: string | null;
  onClose: () => void;
  made: (password: string) => void;
}) {
  const { t } = useI18n();
  const { cloud } = useSlots();
  const { rule } = status;
  const [was] = useState(() => rule && destinationOf(rule));
  const [draft] = useState(() => (returned ? drafted() : null));
  const [to, setTo] = useState<Destination>(
    DESTINATIONS.find((each) => each === returned) ?? was?.to ?? 'onedrive',
  );
  const [fields, setFields] = useState<Fields>(
    draft?.fields ?? { folder: `ponistra/${hostname}`, ...was?.fields },
  );
  const [secrets, setSecrets] = useState({ key: '', secret: '', cacert: '', rclone: '', env: '' });
  const [at, setAt] = useState(draft?.at ?? rule?.at ?? '01:30');
  const [keep, setKeep] = useState<Keep>(draft?.keep ?? rule?.keep ?? DEFAULT_KEEP);
  const [test, setTest] = useState(draft?.test ?? rule?.test ?? '7d');
  // An agent before the restore test leaves its setting out of the rule it has.
  const untested = !!rule && rule.test === undefined;
  const testEvery = useTestEvery();
  const [password, setPassword] = useState('');

  const signed = isDrive(to) && cloud?.signed?.drive === to ? cloud.signed : null;
  const save = useMachineWrite(
    (api, body: object) =>
      signed
        ? cloud!.save<{ password?: string }>(body)
        : api.send<{ password?: string }>('PUT', '/v1/backup', body),
    (answer) => {
      sessionStorage.removeItem(DRAFT);
      if (answer.password) made(answer.password);
      else onClose();
    },
  );
  const leaving = useMachineWrite(async (_, drive: string) => {
    sessionStorage.setItem(DRAFT, JSON.stringify({ fields, at, keep, test } satisfies Draft));
    await cloud!.signIn(drive);
  });

  const plain = composed(to, fields);
  const same = !!was && was.to === to && plain === composed(was.to, was.fields);
  // A restic server's password is a part of its repository, so a new one makes it another.
  const kept = same && !(to === 'rest' && secrets.secret);
  const repository = kept ? rule!.repository : composed(to, fields, secrets.secret);
  const env = variables(secrets.env);
  const given = secrets.key || secrets.secret;
  const ready = {
    drive: !!signed || !!secrets.rclone.trim() || !!rule?.rclone_remotes?.includes(to),
    s3: given ? !!secrets.key && !!secrets.secret : kept,
    rest:
      kept ||
      ((!fields.user || !!secrets.secret) && !(same && rule?.cacert_sha256 && !secrets.cacert)),
  };
  const valid =
    repository !== null &&
    env !== null &&
    (!isDrive(to) || ready.drive) &&
    (!isS3(to) || ready.s3) &&
    (to !== 'rest' || ready.rest) &&
    /^\d{2}:\d{2}$/.test(at) &&
    KEEPS.every((each) => Number.isInteger(keep[each]) && keep[each] >= 0);
  const unchanged =
    kept &&
    !signed &&
    !password &&
    !Object.values(secrets).some((each) => each.trim()) &&
    at === rule!.at &&
    (untested || test === rule!.test) &&
    KEEPS.every((each) => keep[each] === rule!.keep[each]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const variablesGiven = isS3(to)
      ? given && keysOf(to, fields, secrets.key.trim(), secrets.secret.trim())
      : to === 'onedrive'
        ? !kept && ONEDRIVE
        : to === 'other' && Object.keys(env).length > 0 && env;
    const certified = to === 'rest' || to === 'other';
    const configured = (isDrive(to) && !signed) || to === 'other';
    save.mutate({
      repository,
      at,
      keep,
      ...(!untested && { test }),
      datasets: rule?.datasets ?? [],
      ...(variablesGiven && { env: variablesGiven }),
      ...(certified && secrets.cacert.trim() && { cacert: secrets.cacert.trim() }),
      ...(configured && secrets.rclone.trim() && { rclone_config: secrets.rclone.trim() }),
      ...(password && { password }),
    });
  };

  const setSecret = (name: keyof typeof secrets) => (value: string) =>
    setSecrets((old) => ({ ...old, [name]: value }));
  const area = (label: string, name: 'cacert' | 'rclone' | 'env', placeholder: string) => (
    <Labelled label={label}>
      {(id) => (
        <TextArea
          id={id}
          value={secrets[name]}
          placeholder={placeholder}
          onChange={(event) => setSecret(name)(event.target.value)}
          rows={3}
          spellCheck={false}
          className="font-mono text-xs"
        />
      )}
    </Labelled>
  );
  const cacert = area(
    t('machine.backup.cacert'),
    'cacert',
    kept && rule?.cacert_sha256 ? `SHA-256 ${rule.cacert_sha256}` : '-----BEGIN CERTIFICATE-----',
  );
  const remotes = rule?.rclone_remotes?.map((each) => `[${each}]`).join(' ');

  return (
    <Modal wide heading={t(rule ? 'machine.backup.edit' : 'machine.backup.set')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Picker
            label={t('machine.backup.to')}
            value={to}
            options={DESTINATIONS.map((each) => [each, t(`machine.backup.to.${each}`)] as const)}
            onChange={setTo}
          />
          {FIELDS[to].map((name) => (
            <PlaceField
              key={name}
              name={name}
              to={to}
              value={fields[name] ?? ''}
              onChange={(value) => setFields((old) => ({ ...old, [name]: value }))}
            />
          ))}
          {isS3(to) && (
            <>
              <Secret
                label={t('machine.backup.accessKey')}
                value={secrets.key}
                kept={kept}
                onChange={setSecret('key')}
              />
              <Secret
                label={t('machine.backup.secretKey')}
                value={secrets.secret}
                kept={kept}
                onChange={setSecret('secret')}
              />
            </>
          )}
          {to === 'rest' && (
            <Secret
              label={t('machine.signIn.password')}
              value={secrets.secret}
              kept={same}
              onChange={setSecret('secret')}
            />
          )}
        </div>
        {isDrive(to) &&
          (cloud?.ready.includes(to) ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Button
                disabled={leaving.isPending || leaving.isSuccess}
                onClick={() => leaving.mutate(to)}
              >
                {t(`machine.backup.signIn.${to}`)}
              </Button>
              {signed && <span>{signed.account}</span>}
              {to === returned && cloud.refused && (
                <p role="alert" className="text-danger">
                  {cloud.refused}
                </p>
              )}
            </div>
          ) : (
            area(t('machine.backup.rclone'), 'rclone', remotes || `[${to}]`)
          ))}
        {isSftp(to) && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('machine.backup.sshKey')}</span>
            <PublicKey value={status.ssh_public_key} />
          </div>
        )}
        {to === 'rest' && cacert}
        {to === 'other' && (
          <>
            {area(
              t('machine.backup.env'),
              'env',
              (kept && rule?.env?.map((each) => `${each}=${KEPT}`).join('\n')) ||
                'AZURE_ACCOUNT_NAME=…',
            )}
            {cacert}
            {area(t('machine.backup.rclone'), 'rclone', remotes || '[dropbox]')}
          </>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Labelled label={t('machine.backup.at')}>
            {(id) => (
              <Input
                id={id}
                type="time"
                value={at}
                onChange={(event) => setAt(event.target.value)}
              />
            )}
          </Labelled>
          {KEEPS.map((each) => (
            <Labelled
              key={each}
              label={`${t('machine.backup.keep')} · ${t(`machine.backup.keep.${each}`)}`}
            >
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  value={keep[each]}
                  onChange={(event) =>
                    setKeep((old) => ({ ...old, [each]: Number(event.target.value) }))
                  }
                />
              )}
            </Labelled>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Picker
            label={t('machine.backup.test')}
            value={test}
            disabled={untested}
            options={[...new Set([...TESTS, test])].map((each) => [each, testEvery(each)] as const)}
            onChange={setTest}
          />
        </div>
        {untested && (
          <p role="alert" className="text-sm text-danger">
            {t('machine.backup.test.outdated')}
          </p>
        )}
        <Secret
          label={t('machine.backup.repositoryPassword')}
          value={password}
          kept={false}
          onChange={setPassword}
        />
        <Failure error={save.error ?? leaving.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || unchanged || save.isPending}>
            {t('machine.backup.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Secret({
  label,
  value,
  kept,
  onChange,
}: {
  label: string;
  value: string;
  /** The machine has one, which stays while the field is empty. */
  kept: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Labelled label={label}>
      {(id) => (
        <Input
          id={id}
          type="password"
          value={value}
          placeholder={kept ? KEPT : undefined}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
        />
      )}
    </Labelled>
  );
}

const EXAMPLES: Partial<Record<Destination, Fields>> = {
  b2: { endpoint: 's3.eu-central-003.backblazeb2.com' },
  s3: { endpoint: 's3.example.com' },
  hetzner: { user: 'u123456' },
  sftp: { server: 'nas.example.com', port: '22', folder: '/srv/backup' },
  rest: { address: 'https://nas.example.com:8000' },
  other: { repository: 'azure:container:/' },
};

function PlaceField({
  name,
  to,
  value,
  onChange,
}: {
  name: FieldName;
  to: Destination;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  if (name === 'disk') return <DiskField value={value} onChange={onChange} />;
  if (name === 'jurisdiction')
    return (
      <Picker
        label={t('machine.backup.jurisdiction')}
        value={value}
        options={JURISDICTIONS.map(
          (each) => [each, t(`machine.backup.jurisdiction.${each || 'any'}`)] as const,
        )}
        onChange={onChange}
      />
    );
  return (
    <Labelled label={t(`machine.backup.${name}`)}>
      {(id) => (
        <Input
          id={id}
          value={value}
          placeholder={EXAMPLES[to]?.[name]}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      )}
    </Labelled>
  );
}

function DiskField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const format = useFormats();
  const disks = useBackupDisks();
  const found = (disks.data ?? []).map(
    (each) =>
      [
        each.uuid,
        [each.label, each.model, format.space(each.size), each.fstype].filter(Boolean).join(' · '),
      ] as const,
  );
  // The rule's own disk may be unplugged between its copies.
  const missing = value && !found.some(([uuid]) => uuid === value);
  return (
    <div className="flex flex-col gap-1">
      <Picker
        label={t('machine.backup.disk')}
        value={value}
        options={[['', '—'], ...(missing ? [[value, value] as const] : []), ...found]}
        onChange={onChange}
      />
      <Failure error={disks.error} />
    </div>
  );
}
