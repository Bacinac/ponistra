import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getFreshJson } from '../api';
import { Labelled } from '../dialogs';
import { inline, inlineField } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { MODULES } from '../modules';
import { button, field, iconButton, primaryButton } from '../styles';
import { refusalText, type App, type AppKind, type Computer } from './data';

/** What the machine's taskbar holds at most (ponistra-os `agent/API.md`, Taskbar). */
const MOST = 12;
const KINDS: [AppKind, MessageKey][] = [
  ['ponistra-path', 'computers.app.kind.ponistra-path'],
  ['guest', 'computers.app.kind.guest'],
  ['url', 'computers.app.kind.url'],
  ['player', 'computers.app.kind.player'],
];

export function server(computer: Computer) {
  return computer.facts.machine?.os?.variant === 'base';
}

export function workstation(computer: Computer) {
  return computer.facts.machine?.os?.variant === 'desktop';
}

function slug(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function unique(base: string, apps: App[]) {
  const taken = new Set(apps.map((app) => app.id));
  const start = base || 'app';
  if (!taken.has(start)) return start;
  for (let n = 2; ; n++) {
    const id = `${start.slice(0, 29)}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** The apps a workstation's taskbar pins, in its order: each change is saved at once. */
export function TaskbarApps({
  apps,
  change,
  pending,
  computers,
}: {
  apps: App[];
  change: (apps: App[]) => void;
  pending: boolean;
  computers: Computer[];
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const moved = (from: number, to: number) => {
    const next = [...apps];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  return (
    <>
      <ol className="flex flex-col gap-1 text-sm">
        {apps.map((app, index) => (
          <li key={app.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">
              {app.name} <span className="text-muted">{app.target}</span>
            </span>
            <button
              type="button"
              className={iconButton}
              aria-label={`${t('computers.app.up')}: ${app.name}`}
              title={t('computers.app.up')}
              disabled={pending || index === 0}
              onClick={() => moved(index, index - 1)}
            >
              <ArrowUp size={14} aria-hidden />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={`${t('computers.app.down')}: ${app.name}`}
              title={t('computers.app.down')}
              disabled={pending || index === apps.length - 1}
              onClick={() => moved(index, index + 1)}
            >
              <ArrowDown size={14} aria-hidden />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={`${t('computers.app.remove')}: ${app.name}`}
              title={t('computers.app.remove')}
              disabled={pending}
              onClick={() => change(apps.filter((each) => each !== app))}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      {adding ? (
        <Adding
          apps={apps}
          computers={computers}
          done={() => setAdding(false)}
          add={(app) => {
            change([...apps, app]);
            setAdding(false);
          }}
        />
      ) : (
        <div>
          <button
            type="button"
            className={button}
            disabled={pending || apps.length >= MOST}
            onClick={() => setAdding(true)}
          >
            {t('computers.app.add')}
          </button>
        </div>
      )}
    </>
  );
}

function Adding({
  apps,
  computers,
  add,
  done,
}: {
  apps: App[];
  computers: Computer[];
  add: (app: App) => void;
  done: () => void;
}) {
  const { t } = useI18n();
  const servers = computers.filter(server);
  const player = apps.some((app) => app.kind === 'player');
  const [kind, setKind] = useState<AppKind>('ponistra-path');
  const [page, setPage] = useState('files');
  const [host, setHost] = useState(servers[0]?.id ?? '');
  const [guest, setGuest] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const guests = useQuery({
    queryKey: ['computers', host, 'taskbar-guests'],
    queryFn: () => getFreshJson<{ name: string }[]>(`/api/computers/${host}/agent/v1/guests`),
    enabled: kind === 'guest' && Boolean(host),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (kind === 'ponistra-path') {
      const today = page === 'today';
      const module = MODULES.find((each) => each.id === page)!;
      add({
        id: unique(today ? 'ponistra' : page, apps),
        name: today ? 'Ponistra' : t(`rail.${page}` as MessageKey),
        kind,
        target: module.to,
      });
    } else if (kind === 'guest') {
      add({
        id: unique(slug(`guest-${guest}`), apps),
        name: guest,
        kind,
        target: `/computers/${host}/guests/${encodeURIComponent(guest)}/console`,
      });
    } else {
      add({
        id: unique(kind === 'player' ? 'player' : slug(name), apps),
        name: name.trim(),
        kind,
        target: address.trim(),
      });
    }
  };
  return (
    <form onSubmit={submit} className={inline}>
      <Pick
        label={t('computers.app.kind')}
        value={kind}
        change={(value) => setKind(value as AppKind)}
        options={KINDS.filter(([each]) => each !== 'player' || !player).map(([each, word]) => [
          each,
          t(word),
        ])}
      />
      {kind === 'ponistra-path' && (
        <Pick
          label={t('computers.app.page')}
          value={page}
          change={setPage}
          options={MODULES.map((each) => [
            each.id,
            each.id === 'today' ? 'Ponistra' : t(`rail.${each.id}` as MessageKey),
          ])}
        />
      )}
      {kind === 'guest' && (
        <>
          <Pick
            label={t('computers.app.server')}
            value={host}
            change={(value) => {
              setHost(value);
              setGuest('');
            }}
            options={servers.map((each) => [each.id, each.title])}
          />
          <Pick
            label={t('computers.app.guest')}
            value={guest}
            change={setGuest}
            options={[
              ['', ''],
              ...(guests.data ?? []).map((each): [string, string] => [each.name, each.name]),
            ]}
          />
        </>
      )}
      {(kind === 'url' || kind === 'player') && (
        <>
          <label className={inlineField}>
            <span className="text-muted">{t('computers.app.name')}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={40}
              className={field}
            />
          </label>
          <label className={inlineField}>
            <span className="text-muted">{t('computers.app.address')}</span>
            <input
              type="url"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              required
              pattern="https://.+"
              placeholder="https://"
              className={field}
            />
          </label>
        </>
      )}
      <button type="button" className={button} onClick={done}>
        {t('tree.cancel')}
      </button>
      <button
        type="submit"
        className={primaryButton}
        disabled={kind === 'guest' && (!host || !guest)}
      >
        {t('computers.app.addButton')}
      </button>
      {guests.error && (
        <p role="alert" className="basis-full text-sm text-danger">
          {refusalText(guests.error, t)}
        </p>
      )}
    </form>
  );
}

function Pick({
  label,
  value,
  change,
  options,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <div className={inlineField}>
      <Labelled label={label}>
        {(labelled) => (
          <select
            id={labelled}
            value={value}
            onChange={(event) => change(event.target.value)}
            className={field}
          >
            {options.map(([option, word]) => (
              <option key={option} value={option}>
                {word}
              </option>
            ))}
          </select>
        )}
      </Labelled>
    </div>
  );
}
