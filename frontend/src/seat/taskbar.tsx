import {
  CalendarDays,
  Compass,
  Folder,
  Globe,
  Link2,
  Mail,
  Monitor,
  PanelsTopLeft,
  Pin,
  PinOff,
  RotateCcw,
  SquareTerminal,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { Button, IconButton } from '../controls';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Problem } from '../machines/parts';
import { MAX_PINS, MoveShortcut } from '../shortcutOrder';
import { usePerson } from './person';
import { Page, Unread, useAction, useSetting } from './rows';

interface Shortcut {
  id: string;
  kind: string;
  name: string;
  target: string;
  fixed?: boolean;
}
interface Bar {
  version: number;
  apps: Shortcut[];
  available?: Shortcut[];
  personal?: boolean;
  profile?: string;
}

const modules: Record<string, [LucideIcon, MessageKey | null, string]> = {
  '/': [PanelsTopLeft, null, 'Ponistra'],
  '/files': [Folder, 'rail.files', 'Files'],
  '/mail': [Mail, 'rail.mail', 'Mail'],
  '/calendar': [CalendarDays, 'rail.calendar', 'Calendar'],
  '/workspace': [SquareTerminal, 'rail.projects', 'Projects'],
  '/links': [Link2, 'links.title', 'Links'],
};

export function TaskbarPage() {
  const { t, formatNumber } = useI18n();
  const who = usePerson().data?.person;
  const { data, error } = useSetting<Bar>('taskbar', 3000, !!who);
  const change = useAction(['seat', 'taskbar']);
  if (!data || !who || data.profile !== who.profile) return <Unread error={error} />;
  const order = data.apps.map((a) => a.id);
  const save = (patch: object) =>
    change.mutate({
      path: 'taskbar/pins',
      method: 'PUT',
      body: { version: data.version, ...patch },
      own: { 409: 'seat.pins.changed', 422: 'error.taskbar_full' },
    });
  const move = (from: number, to: number) => {
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    save({ order: next });
  };
  const pending = change.isPending;
  function describe(app: Shortcut) {
    const mod = app.kind === 'ponistra-path' ? modules[app.target] : undefined;
    const Icon =
      mod?.[0] ??
      (app.kind === 'browser'
        ? Compass
        : app.kind === 'player'
          ? Video
          : app.kind === 'guest'
            ? Monitor
            : Globe);
    const name =
      app.kind === 'browser'
        ? t('seat.pins.browser')
        : mod?.[1] && mod[2] === app.name
          ? t(mod[1])
          : app.name;
    return { Icon, name };
  }
  function row(app: Shortcut, i: number, pinned: boolean) {
    const { Icon, name } = describe(app);
    const action = t(pinned ? 'seat.pins.unpin' : 'seat.pins.pin');
    return (
      <li key={app.id} className="flex items-center gap-2 py-1">
        <span className="ponistra-symbol">
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate" title={name}>
          {name}
        </span>
        {pinned && (
          <MoveShortcut name={name} index={i} count={order.length} disabled={pending} move={move} />
        )}
        <IconButton
          label={`${action}: ${name}`}
          title={action}
          disabled={pending || (pinned ? !!app.fixed : order.length >= MAX_PINS)}
          onClick={() => save({ toggle: app.id })}
        >
          {pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />}
        </IconButton>
      </li>
    );
  }
  return (
    <Page title={t('seat.page.taskbar')}>
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--petrol-deep)] p-2 text-[color:var(--paper)]">
        {data.apps.map((app) => {
          const { Icon, name } = describe(app);
          return (
            <span
              key={app.id}
              title={name}
              className="grid size-9 place-items-center rounded-lg bg-[var(--paper)]/10"
            >
              <Icon size={19} aria-hidden />
            </span>
          );
        })}
        <span className="ml-auto px-2 text-sm tabular-nums">
          {formatNumber(order.length)} / {formatNumber(MAX_PINS)}
        </span>
      </div>
      {change.message && <Problem message={change.message} />}
      <section className="ponistra-card p-3 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="ponistra-section">{t('seat.pins.pinned')}</h2>
          <Button disabled={pending || !data.personal} onClick={() => save({ reset: true })}>
            <RotateCcw size={14} aria-hidden />
            {t('seat.pins.reset')}
          </Button>
        </div>
        <ol className="divide-y divide-line">{data.apps.map((app, i) => row(app, i, true))}</ol>
      </section>
      {!!data.available?.length && (
        <section className="ponistra-card p-3 sm:p-4">
          <h2 className="ponistra-section mb-2">{t('seat.pins.available')}</h2>
          <ul className="divide-y divide-line">
            {data.available.map((app, i) => row(app, i, false))}
          </ul>
        </section>
      )}
    </Page>
  );
}
