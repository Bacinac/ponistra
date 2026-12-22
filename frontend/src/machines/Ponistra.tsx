import { Unlink } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { ActionsMenu, MenuItem } from '../menu';
import type { MessageKey } from '../i18n/hr';
import {
  GUEST_NAME,
  underway,
  useGuests,
  useMachine,
  useMachineApi,
  useMachineWrite,
  usePonistra,
} from './api';
import type { Guest, LinkState, PonistraLink } from './contract';
import { NewGuest } from './NewGuest';
import { Fact, Facts, Failure, Loaded, Pill, useFormats, useGuestWords, type Tone } from './parts';
import { Button, Input } from '../controls';

const TONES: Record<LinkState, Tone> = {
  'not-enrolled': 'quiet',
  connecting: 'quiet',
  connected: 'ok',
  offline: 'bad',
  revoked: 'bad',
};

const STATES: Record<LinkState, MessageKey> = {
  'not-enrolled': 'machine.ponistra.state.notEnrolled',
  connecting: 'machine.ponistra.state.connecting',
  connected: 'machine.ponistra.state.connected',
  offline: 'machine.ponistra.state.offline',
  revoked: 'machine.ponistra.state.revoked',
};

/** The machine's link to the office's Ponistra, whose Computers module manages it. Enrolling and
 * leaving happen only on the machine's own page: through Ponistra both are refused. */
export function Ponistra() {
  const link = usePonistra();
  const machine = useMachine();
  return (
    <Loaded query={link}>
      {(data) => (
        <Loaded query={machine}>
          {(found) => <PonistraParts link={data} base={found.os.variant === 'base'} />}
        </Loaded>
      )}
    </Loaded>
  );
}

function PonistraParts({ link, base }: { link: PonistraLink; base: boolean }) {
  const { t } = useI18n();
  const format = useFormats();
  const local = !useMachineApi().throughPonistra;
  const [enrolling, setEnrolling] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = useMachineWrite((api) => api.send('DELETE', '/v1/ponistra'));
  const enrolled = link.state !== 'not-enrolled' && link.state !== 'revoked';
  const here = local && base && !enrolled;
  const guests = useGuests();
  const guest = here ? guests.data?.find((each) => each.recipe === PONISTRA_RECIPE) : undefined;
  const ready = !!guest && !underway(guest) && guest.status !== 'Error';
  const joinable = ready && !!guest.outputs?.url;
  return (
    <>
      <Headed
        heading={t('machine.ponistra')}
        action={
          local &&
          (enrolled ? (
            <ActionsMenu>
              <MenuItem
                icon={Unlink}
                label={t('machine.ponistra.leave')}
                disabled={leave.isPending}
                onSelect={() => setLeaving(true)}
              />
            </ActionsMenu>
          ) : (
            !joinable && (
              <Button tone="primary" onClick={() => setEnrolling(link.url ?? '')}>
                {t('machine.ponistra.enroll')}
              </Button>
            )
          ))
        }
      >
        <Facts>
          <Fact label="machine.state">
            <span className="flex flex-wrap items-center gap-2">
              <Pill tone={TONES[link.state]}>{t(STATES[link.state])}</Pill>
              {link.since && (
                <span className="text-xs text-muted">
                  {t('machine.ponistra.since')} {format.date(link.since)}
                </span>
              )}
            </span>
          </Fact>
          {link.url && (
            <Fact label="machine.ponistra.url">
              <a href={link.url} className="text-link hover:underline">
                {link.url}
              </a>
            </Fact>
          )}
          {link.enrolled_at && (
            <Fact label="machine.ponistra.enrolledAt">{format.date(link.enrolled_at)}</Fact>
          )}
          {link.error && (
            <Fact label="machine.ponistra.error">
              <span className="text-danger">{link.error}</span>
            </Fact>
          )}
        </Facts>
        {link.recovery_key === 'machine' && (
          <p role="alert" className="text-sm text-danger">
            {t('machine.ponistra.keyOnMachine')}
          </p>
        )}
        {link.backup_password === 'machine' && (
          <p className="text-sm text-muted">{t('machine.ponistra.passwordOnMachine')}</p>
        )}
        <Failure error={leave.error} />
      </Headed>
      {here && <PonistraHere guest={guest} ready={ready} />}
      {enrolling !== null && <Enroll url={enrolling} onClose={() => setEnrolling(null)} />}
      {leaving && (
        <ConfirmDialog
          heading={t('machine.ponistra.leave')}
          confirmLabel={t('machine.ponistra.leave')}
          onConfirm={() => leave.mutate(undefined)}
          onClose={() => setLeaving(false)}
        >
          {t('machine.ponistra.leaveText')}
        </ConfirmDialog>
      )}
    </>
  );
}

/** The recipe that sets Ponistra up in a guest of this machine. */
const PONISTRA_RECIPE = 'ponistra';

/** An unenrolled server with no Ponistra to join sets one up in a guest of its own, then joins
 * it: the guest's outputs give its address and, until someone claimed it, the code that makes
 * the first person there the administrator; once someone is, the machine takes a code from that
 * Ponistra itself. */
function PonistraHere({ guest, ready }: { guest: Guest | undefined; ready: boolean }) {
  const { t } = useI18n();
  const words = useGuestWords();
  const [creating, setCreating] = useState(false);
  const made = ready ? guest?.outputs : undefined;
  const enroll = useMachineWrite((api, name: string) =>
    api.send('POST', '/v1/ponistra/enroll', { guest: name }),
  );
  const join = guest && (
    <Button tone="primary" disabled={enroll.isPending} onClick={() => enroll.mutate(guest.name)}>
      {t('machine.ponistra.enroll')}
    </Button>
  );
  return (
    <Headed
      heading={t('machine.ponistra.here')}
      action={
        !guest && (
          <Button tone="primary" onClick={() => setCreating(true)}>
            {t('machine.ponistra.setUp')}
          </Button>
        )
      }
    >
      {!guest ? null : !made?.url ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            to={`../guests/${encodeURIComponent(guest.name)}`}
            relative="path"
            className="font-medium text-link hover:underline"
          >
            {guest.name}
          </Link>
          <Pill tone={guest.status === 'Error' ? 'bad' : 'quiet'}>
            {words.status(guest.status)}
          </Pill>
          {guest.error && <span className="text-danger">{guest.error}</span>}
        </p>
      ) : (
        <>
          {made.setup_code ? (
            <ol className="flex list-inside list-decimal flex-col gap-2 text-sm">
              <li>
                {t('machine.ponistra.open')}{' '}
                <a
                  href={made.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-link hover:underline"
                >
                  {made.url}
                </a>{' '}
                {t('machine.ponistra.setupCode')}{' '}
                <span className="font-mono font-medium select-all">{made.setup_code}</span>
              </li>
              <li>{join}</li>
            </ol>
          ) : (
            <div>{join}</div>
          )}
          <Failure error={enroll.error} />
        </>
      )}
      {creating && <NewGuest preset={PONISTRA_RECIPE} onClose={() => setCreating(false)} />}
    </Headed>
  );
}

function Enroll({ url: given, onClose }: { url: string; onClose: () => void }) {
  const { t } = useI18n();
  const machine = useMachine();
  const [code, setCode] = useState('');
  const [url, setUrl] = useState(given);
  const [name, setName] = useState(machine.data?.hostname ?? '');
  const enroll = useMachineWrite(
    (api, body: object) => api.send('POST', '/v1/ponistra/enroll', body),
    onClose,
  );
  const valid = /^[A-Za-z0-9-]{6,64}$/.test(code.trim()) && (!name || GUEST_NAME.test(name));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    enroll.mutate({
      code: code.trim(),
      ...(url.trim() && { url: url.trim() }),
      ...(name.trim() && { name: name.trim() }),
    });
  };
  const input = (
    label: string,
    value: string,
    set: (value: string) => void,
    props: { type?: 'password' | 'url'; placeholder?: string; autoFocus?: boolean } = {},
  ) => (
    <Labelled label={label}>
      {(id) => (
        <Input
          id={id}
          value={value}
          onChange={(event) => set(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          {...props}
        />
      )}
    </Labelled>
  );
  return (
    <Modal heading={t('machine.ponistra.enroll')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {input(t('machine.ponistra.code'), code, setCode, { autoFocus: true })}
        {input(t('machine.ponistra.url'), url, setUrl, { type: 'url', placeholder: 'https://' })}
        {input(t('machine.name'), name, setName)}
        <Failure error={enroll.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || enroll.isPending}>
            {t('machine.ponistra.enroll')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The machine's name, which an enrolled machine first asks its Ponistra for: Ponistra refuses a
 * name another of its computers has. */
export function RenameMachine({ current, onClose }: { current: string; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(current);
  const rename = useMachineWrite(
    (api, given: string) => api.send('PUT', '/v1/machine/name', { name: given }),
    onClose,
  );
  const valid = GUEST_NAME.test(name) && name !== current;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) rename.mutate(name);
  };
  return (
    <Modal heading={t('machine.rename')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.name')}>
          {(id) => (
            <Input
              id={id}
              value={name}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              autoFocus
              maxLength={63}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={name !== '' && !GUEST_NAME.test(name)}
            />
          )}
        </Labelled>
        <Failure error={rename.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || rename.isPending}>
            {t('machine.rename')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
