import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { useI18n } from '../i18n';
import { button, field, iconButton, primaryButton } from '../styles';
import { PublicKey } from '../vault/parts';
import {
  KEEPS,
  useBackupDisks,
  useDatasets,
  useMachineWrite,
  type BackupDataset,
  type BackupStatus,
  type Keep,
} from './api';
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

const DEFAULT_KEEP: Keep = { hourly: 24, daily: 7, weekly: 4, monthly: 12 };
const INTERVALS = ['1h', '3h', '6h', '12h', '2d', '7d', '30d'];
const JURISDICTIONS = ['', 'eu', 'fedramp'] as const;
/** OneDrive slows down whoever asks more often. */
const ONEDRIVE = { RCLONE_TPSLIMIT: '10' };
const KEPT = '••••••••';
const DRAFT = 'machine-backup-draft';

interface Draft {
  fields: Fields;
  at: string;
  keep: Keep;
  datasets: BackupDataset[];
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
  const [datasets, setDatasets] = useState(draft?.datasets ?? rule?.datasets ?? []);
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
    sessionStorage.setItem(DRAFT, JSON.stringify({ fields, at, keep, datasets } satisfies Draft));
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
      datasets,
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
        <textarea
          id={id}
          value={secrets[name]}
          placeholder={placeholder}
          onChange={(event) => setSecret(name)(event.target.value)}
          rows={3}
          spellCheck={false}
          className={`${field} font-mono text-xs`}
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
              <button
                type="button"
                className={button}
                disabled={leaving.isPending || leaving.isSuccess}
                onClick={() => leaving.mutate(to)}
              >
                {t(`machine.backup.signIn.${to}`)}
              </button>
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
              <input
                id={id}
                type="time"
                value={at}
                onChange={(event) => setAt(event.target.value)}
                className={field}
              />
            )}
          </Labelled>
          {KEEPS.map((each) => (
            <Labelled
              key={each}
              label={`${t('machine.backup.keep')} · ${t(`machine.backup.keep.${each}`)}`}
            >
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  value={keep[each]}
                  onChange={(event) =>
                    setKeep((old) => ({ ...old, [each]: Number(event.target.value) }))
                  }
                  className={field}
                />
              )}
            </Labelled>
          ))}
        </div>
        <Datasets chosen={datasets} onChange={setDatasets} />
        <Secret
          label={t('machine.backup.repositoryPassword')}
          value={password}
          kept={false}
          onChange={setPassword}
        />
        <Failure error={save.error ?? leaving.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={!valid || save.isPending}>
            {t('machine.backup.save')}
          </button>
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
        <input
          id={id}
          type="password"
          value={value}
          placeholder={kept ? KEPT : undefined}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          className={field}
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
        <input
          id={id}
          value={value}
          placeholder={EXAMPLES[to]?.[name]}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={field}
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
        [each.label, each.model, format.bytes(each.size), each.fstype].filter(Boolean).join(' · '),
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

const within = (name: string, root: string) => name === root || name.startsWith(`${root}/`);

/** The machine's datasets copied beside its guests, each with everything below it but what is
 * left out; one that overlaps a chosen one is not offered. */
function Datasets({
  chosen,
  onChange,
}: {
  chosen: BackupDataset[];
  onChange: (chosen: BackupDataset[]) => void;
}) {
  const { t } = useI18n();
  const datasets = useDatasets();
  const names = (datasets.data ?? [])
    .filter((each) => each.type === 'filesystem' && !each.guests)
    .map((each) => each.name);
  const free = names.filter(
    (name) => !chosen.some((each) => within(name, each.name) || within(each.name, name)),
  );
  const change = (name: string, next: Partial<BackupDataset>) =>
    onChange(chosen.map((each) => (each.name === name ? { ...each, ...next } : each)));
  const adding = (label: string, options: string[], add: (name: string) => void) =>
    options.length > 0 && (
      <select
        aria-label={label}
        value=""
        onChange={(event) => add(event.target.value)}
        className={`${field} max-w-64`}
      >
        <option value="">{label}</option>
        {options.map((each) => (
          <option key={each}>{each}</option>
        ))}
      </select>
    );
  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="text-muted">{t('machine.backup.datasets')}</span>
      {chosen.map(({ name, interval = '', exclude = [] }) => (
        <div
          key={name}
          role="group"
          aria-label={name}
          className="flex flex-wrap items-center gap-2 rounded border border-line px-3 py-2"
        >
          <span className="min-w-32 flex-1 font-mono text-xs break-all">{name}</span>
          <select
            aria-label={t('machine.backup.every')}
            value={interval}
            onChange={(event) => change(name, { interval: event.target.value || undefined })}
            className={`${field} w-auto`}
          >
            <option value="">{t('machine.backup.nightly')}</option>
            {[...new Set([...INTERVALS, interval])].filter(Boolean).map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
          {exclude.map((each) => (
            <button
              key={each}
              type="button"
              className={button}
              aria-label={`${t('machine.backup.include')} ${each}`}
              onClick={() => change(name, { exclude: exclude.filter((one) => one !== each) })}
            >
              <s className="font-mono text-xs">{each.slice(name.length + 1)}</s>
              <X size={14} aria-hidden />
            </button>
          ))}
          {adding(
            t('machine.backup.exclude'),
            names.filter(
              (each) =>
                each !== name && within(each, name) && !exclude.some((one) => within(each, one)),
            ),
            (each) => change(name, { exclude: [...exclude, each] }),
          )}
          <button
            type="button"
            className={iconButton}
            aria-label={t('machine.backup.datasetRemove')}
            onClick={() => onChange(chosen.filter((each) => each.name !== name))}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
      {adding(t('machine.backup.datasetAdd'), free, (name) => onChange([...chosen, { name }]))}
      <Failure error={datasets.error} />
    </div>
  );
}
