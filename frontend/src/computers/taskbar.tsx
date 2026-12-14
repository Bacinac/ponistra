import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getFreshJson } from '../api';
import { Picker } from '../dialogs';
import { inline, inlineField } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { MODULES } from '../modules';
import { Button, IconButton, Input } from '../controls';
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
            <IconButton
              label={`${t('computers.app.up')}: ${app.name}`}
              title={t('computers.app.up')}
              disabled={pending || index === 0}
              onClick={() => moved(index, index - 1)}
            >
              <ArrowUp size={14} aria-hidden />
            </IconButton>
            <IconButton
              label={`${t('computers.app.down')}: ${app.name}`}
              title={t('computers.app.down')}
              disabled={pending || index === apps.length - 1}
              onClick={() => moved(index, index + 1)}
            >
              <ArrowDown size={14} aria-hidden />
            </IconButton>
            <IconButton
              label={`${t('computers.app.remove')}: ${app.name}`}
              title={t('computers.app.remove')}
              disabled={pending}
              onClick={() => change(apps.filter((each) => each !== app))}
            >
              <Trash2 size={14} aria-hidden />
            </IconButton>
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
          <Button disabled={pending || apps.length >= MOST} onClick={() => setAdding(true)}>
            {t('computers.app.add')}
          </Button>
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
      <Picker
        label={t('computers.app.kind')}
        value={kind}
        onChange={setKind}
        options={KINDS.filter(([each]) => each !== 'player' || !player).map(([each, word]) => [
          each,
          t(word),
        ])}
      />
      {kind === 'ponistra-path' && (
        <Picker
          label={t('computers.app.page')}
          value={page}
          onChange={setPage}
          options={MODULES.map((each) => [
            each.id,
            each.id === 'today' ? 'Ponistra' : t(`rail.${each.id}` as MessageKey),
          ])}
        />
      )}
      {kind === 'guest' && (
        <>
          <Picker
            label={t('computers.app.server')}
            value={host}
            onChange={(value) => {
              setHost(value);
              setGuest('');
            }}
            options={servers.map((each) => [each.id, each.title])}
          />
          <Picker
            label={t('computers.app.guest')}
            value={guest}
            onChange={setGuest}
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
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={40}
            />
          </label>
          <label className={inlineField}>
            <span className="text-muted">{t('computers.app.address')}</span>
            <Input
              type="url"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              required
              pattern="https://.+"
              placeholder="https://"
            />
          </label>
        </>
      )}
      <Button onClick={done}>{t('tree.cancel')}</Button>
      <Button type="submit" tone="primary" disabled={kind === 'guest' && (!host || !guest)}>
        {t('computers.app.addButton')}
      </Button>
      {guests.error && (
        <p role="alert" className="basis-full text-sm text-danger">
          {refusalText(guests.error, t)}
        </p>
      )}
    </form>
  );
}
