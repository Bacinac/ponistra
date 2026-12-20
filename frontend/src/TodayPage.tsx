import { useQuery } from '@tanstack/react-query';
import {
  Cake,
  CalendarDays,
  History,
  CalendarPlus,
  ChevronRight,
  Mail,
  MapPin,
  Star,
  Trash2,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { getJson } from './api';
import { doomed, EventDialog, useEventsDeleted } from './calendar';
import { ChoiceList, useChoice } from './choice';
import {
  BIRTHDAYS,
  colorOf,
  dayOf,
  formOf,
  HOLIDAYS,
  linkOf,
  nextOf,
  untilText,
  useCalendars,
  useHidden,
  useNow,
  useWindow,
  type Occurrence,
} from './calendarData';
import { MiniMonth } from './calendar';
import { Frame, Loading, PrimaryAction } from './frame';
import { useI18n } from './i18n';
import { JoinLink } from './meeting';
import { mailHref, useMailActions, useNodeActions } from './search';
import { primaryButton } from './styles';
import { TasksTile } from './tasks';
import { useDark } from './theme';
import {
  errorMessage,
  Failure,
  type FoundNode,
  nodeHref,
  NodeIcon,
  placeText,
  PlaceLink,
  useFavourites,
  useRecent,
} from './tree';
import { correspondents, type Person, useAccounts } from './mailData';

type Dialog = { type: 'new' } | { type: 'event'; occurrence: Occurrence };

function Lake() {
  const sky = useId();
  const water = useId();
  const light = useId();
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="ponistra-lake"
      viewBox="0 0 640 164"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <linearGradient id={sky} x2="0" y2="1">
          <stop stopColor="#a0cec9" />
          <stop offset="1" stopColor="#ffedc5" />
        </linearGradient>
        <linearGradient id={water} x2="0" y2="1">
          <stop stopColor="#97cdc2" />
          <stop offset="1" stopColor="#357c80" />
        </linearGradient>
        <linearGradient id={light} x2="0" y2="1">
          <stop stopColor="#fff3cd" />
          <stop offset="1" stopColor="#f6daa8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={`url(#${sky})`} d="M0 0H640V100H0Z" />
      <circle cx="430" cy="51" r="32" fill="#fff3ce" />
      <path
        fill="#84b4ae"
        d="M0 48L78 25 139 40 170 31 200 39 230 27 286 48 316 38 340 44 380 36 400 48 419 51 441 61 502 36 541 42 608 27 640 42V100H0Z"
      />
      <path
        fill="#508e8c"
        d="M0 38L148 57 170 48 213 57 235 47 264 51 287 60 345 54 377 61 415 72 451 64 490 60 516 48 554 37 588 48 640 38V98H0Z"
      />
      <path
        fill="#306e6d"
        d="M0 64L158 40 209 52 235 68 288 74 320 66 354 70 401 83 460 87 504 71 541 69 599 44 640 46V99H0Z"
      />
      <path fill={`url(#${water})`} d="M0 85H640V164H0Z" />
      <path fill={`url(#${light})`} opacity=".72" d="M419 85H445L472 164H397Z" />
      <path fill="#285b54" d="M640 25Q601 32 562 59T490 83Q449 86 452 90L486 92 565 89 640 96Z" />
      <path fill="#214f4c" d="M0 45Q149 27 232 69T375 92L339 96 272 95 205 103 0 107Z" />
      <path fill="#79aa87" d="M0 86Q130 59 216 85T342 98L296 101 228 100 0 113Z" />
      <path fill="#255853" d="M640 72Q601 85 579 88T528 103Q488 105 475 110L554 114 640 110Z" />
      <path
        fill="#163f43"
        opacity=".34"
        d="M360 122Q392 130 421 126L413 133 395 136 391 157 386 138 376 142 359 127Z"
      />
      <g fill="#173f42">
        <path d="M324 120Q337 115 353 116Q373 105 388 111Q405 108 423 119Q407 128 372 126T324 120Z" />
        <path d="M361 117Q356 112 362 92Q367 109 364 117M373 116Q369 101 375 82Q381 105 376 116M389 116Q383 108 390 88Q396 110 393 116M401 117Q397 110 403 99Q406 113 404 117Z" />
      </g>
      <path
        fill="#89ad76"
        d="M324 120Q342 112 366 114L376 118Q401 113 423 119Q392 117 380 121L353 117Z"
      />
      <path
        stroke="#e1edcf"
        opacity=".6"
        strokeLinecap="round"
        d="M390 96h33m-8 4h26m-16 5h24m-31 6h21m-7 6h30m-50 13h41m-18 7h30m-214-28h27m-6 28h84m-51-7h27m135-9h54m-31 12h17"
      />
      <path fill="#295750" d="M640 110Q610 120 588 119Q560 124 532 142Q489 144 451 164H640Z" />
      <path
        fill="#153e42"
        d="M640 123Q608 122 578 141L575 115 570 143 565 131 559 146Q535 151 518 164H640Z"
      />
    </svg>
  );
}

export function TodayPage() {
  const { t, language, formatDay, formatNumber } = useI18n();
  const now = useNow();
  const today = dayOf(now);
  const [hidden] = useHidden();
  const calendars = useCalendars();
  const shown = useWindow(today, today);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const events = (shown.data?.events ?? []).filter((each) => !hidden.has(each.calendar));
  const holidays = hidden.has(HOLIDAYS) ? [] : (shown.data?.holidays ?? []);
  const birthdays = hidden.has(BIRTHDAYS) ? [] : (shown.data?.birthdays ?? []);
  const writable = (calendars.data?.calendars ?? []).filter((each) => !each.read_only);
  const summary = [
    `${formatNumber(events.length)} ${t(`today.event.${formOf(events.length, language)}`)}`,
    ...holidays.map((each) => each[language]),
    birthdays.length > 0
      ? `${formatNumber(birthdays.length)} ${t(`today.birthday.${formOf(birthdays.length, language)}`)}`
      : null,
  ].filter(Boolean);
  return (
    <Frame
      title={t('rail.today')}
      folders={false}
      side={<MiniMonth day={today} view="day" />}
      primary={
        writable.length > 0 && (
          <PrimaryAction
            icon={CalendarPlus}
            label={t('calendar.newEvent')}
            onClick={() => setDialog({ type: 'new' })}
          />
        )
      }
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
        <div className="ponistra-day">
          <Lake />
          <div className="ponistra-date">
            <h1 className="first-letter:uppercase">{formatDay(now)}</h1>
            {shown.data && <p className="mt-2 text-sm font-medium">{summary.join(' · ')}</p>}
          </div>
        </div>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-4">
            <div className="order-1">
              <Schedule
                today={today}
                now={now}
                events={events}
                holidays={holidays}
                birthdays={birthdays}
                pending={shown.isPending}
                error={shown.error}
                onOpen={(occurrence) => setDialog({ type: 'event', occurrence })}
              />
            </div>
            <div className="order-3">
              <Waiting />
            </div>
            <div className="order-5">
              <Favourites />
            </div>
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-4">
            <div className="order-2">
              <TasksTile />
            </div>
            <div className="order-4">
              <Recent />
            </div>
          </div>
        </div>
      </div>
      {dialog?.type === 'new' && (
        <EventDialog calendars={writable} start={{ day: today }} onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'event' && (
        <EventDialog
          calendars={writable}
          occurrence={dialog.occurrence}
          onClose={() => setDialog(null)}
        />
      )}
    </Frame>
  );
}

function Schedule({
  today,
  now,
  events,
  holidays,
  birthdays,
  pending,
  error,
  onOpen,
}: {
  today: string;
  now: Date;
  events: Occurrence[];
  holidays: { date: string; hr: string; en: string }[];
  birthdays: { contact: number; name: string; age: number | null }[];
  pending: boolean;
  error: Error | null;
  onOpen: (occurrence: Occurrence) => void;
}) {
  const { t, language, formatTime } = useI18n();
  const dark = useDark();
  const calendars = useCalendars();
  const byId = new Map((calendars.data?.calendars ?? []).map((each) => [each.id, each]));
  const heading = useId();
  const next = nextOf(events, now);
  const listed = [...events].sort(
    (a, b) => Number(b.all_day) - Number(a.all_day) || a.start.localeCompare(b.start),
  );
  const nowAt = now.getTime();
  const past = (each: Occurrence) => !each.all_day && new Date(each.end).getTime() <= nowAt;
  const started = (each: Occurrence) => new Date(each.start).getTime() <= nowAt;
  const nowLineBefore = listed.find((each) => !each.all_day && !started(each));
  const nowLineLast = !nowLineBefore && listed.some((each) => !each.all_day);
  const lines: Line[] = [
    ...holidays.map((holiday) => ({ holiday })),
    ...birthdays.map((birthday) => ({ birthday })),
    ...listed.flatMap((occurrence) =>
      occurrence === nowLineBefore ? [{ now: true as const }, { occurrence }] : [{ occurrence }],
    ),
    ...(nowLineLast ? [{ now: true as const }] : []),
  ];
  const choice = useChoice(lines.filter((line) => 'occurrence' in line).map(lineKey));
  const removal = useEventsDeleted();
  const changeable = (each: Occurrence) =>
    each.task === undefined &&
    each.resource === undefined &&
    !(byId.get(each.calendar)?.read_only ?? true);
  const remove = (on: Line[]) =>
    removal.ask(
      on.flatMap((line) =>
        'occurrence' in line && changeable(line.occurrence) ? [doomed(line.occurrence)] : [],
      ),
      () => choice.choose([]),
    );
  return (
    <section aria-labelledby={heading} className="ponistra-card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2 px-2">
        <span className="ponistra-symbol">
          <CalendarDays size={19} aria-hidden />
        </span>
        <h2 id={heading} className="ponistra-section">
          {t('today.schedule')}
        </h2>
        <Link
          to={`/calendar/day/${today}`}
          className="ml-auto flex items-center gap-0.5 rounded text-sm text-link hover:underline"
        >
          {t('rail.calendar')}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {pending ? (
        <Loading />
      ) : error ? (
        <p className="px-2 text-sm text-danger">{errorMessage(error, t)}</p>
      ) : listed.length + holidays.length + birthdays.length === 0 ? (
        <p className="px-2 text-sm text-muted">{t('today.noEvents')}</p>
      ) : (
        <ChoiceList
          items={lines}
          idOf={lineKey}
          choice={choice}
          label={t('today.schedule')}
          rowClass="rounded"
          choosable={(line) => 'occurrence' in line && changeable(line.occurrence)}
          actions={(on) => [
            {
              icon: Trash2,
              label: t('calendar.delete'),
              disabled: removal.pending,
              onSelect: () => remove(on),
            },
          ]}
          onRemove={remove}
        >
          {(line, { opener }) => {
            if ('now' in line)
              return (
                <div className="flex-1">
                  <NowLine now={now} />
                </div>
              );
            if ('holiday' in line)
              return <p className="px-2 py-1 text-sm text-link">{line.holiday[language]}</p>;
            if ('birthday' in line)
              return (
                <Link
                  to={`/contacts/${line.birthday.contact}`}
                  className="flex flex-1 items-center gap-2 rounded px-2 py-1 text-sm hover:bg-hover"
                >
                  <Cake size={14} aria-hidden className="text-muted" />
                  {t('calendar.birthday')}: {line.birthday.name}
                  {line.birthday.age !== null && ` (${line.birthday.age})`}
                </Link>
              );
            const occurrence = line.occurrence;
            const link = linkOf(occurrence);
            const upcoming = occurrence === next;
            return (
              <div
                className={`flex min-w-0 flex-1 items-center gap-3 rounded px-2 ${
                  upcoming ? 'bg-selected' : ''
                } ${past(occurrence) ? 'opacity-60' : ''}`}
              >
                <button
                  type="button"
                  {...opener}
                  onClick={(event) => {
                    opener.onClick(event);
                    if (!event.defaultPrevented) onOpen(occurrence);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 py-1.5 text-left hover:underline"
                >
                  <span className="flex w-12 shrink-0 flex-col text-sm text-muted">
                    {occurrence.all_day ? (
                      <span className="text-xs">{t('calendar.allDay')}</span>
                    ) : (
                      <>
                        <span>{formatTime(new Date(occurrence.start))}</span>
                        <span className="text-xs">{formatTime(new Date(occurrence.end))}</span>
                      </>
                    )}
                  </span>
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: colorOf(byId.get(occurrence.calendar), dark) }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`truncate text-sm font-medium ${
                          occurrence.status === 'cancelled' ? 'line-through' : ''
                        }`}
                      >
                        {occurrence.summary || '—'}
                      </span>
                      {occurrence.response === 'needs-action' && (
                        <span className="shrink-0 rounded bg-panel px-1.5 text-xs text-muted">
                          {t('calendar.awaiting')}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 truncate text-xs text-muted">
                      {upcoming && (
                        <span>
                          {started(occurrence)
                            ? t('today.now')
                            : untilText(language, occurrence.start, now)}
                        </span>
                      )}
                      {upcoming && occurrence.location && !link && <span>·</span>}
                      {occurrence.location && !link && (
                        <>
                          <MapPin size={10} aria-hidden />
                          <span className="truncate">{occurrence.location}</span>
                        </>
                      )}
                    </span>
                  </span>
                </button>
                {link && upcoming && (
                  <JoinLink link={link} className={`${primaryButton} shrink-0`} />
                )}
              </div>
            );
          }}
        </ChoiceList>
      )}
      {removal.error && (
        <p className="px-2 text-sm text-danger">{errorMessage(removal.error, t)}</p>
      )}
      {removal.dialog}
    </section>
  );
}

/** A line of the day's schedule: a holiday, a birthday, an event, or where the hour now falls. */
type Line =
  | { now: true }
  | { holiday: { hr: string; en: string } }
  | { birthday: { contact: number; name: string; age: number | null } }
  | { occurrence: Occurrence };

const lineKey = (line: Line) =>
  'now' in line
    ? 'now'
    : 'holiday' in line
      ? `h:${line.holiday.hr}`
      : 'birthday' in line
        ? `b:${line.birthday.contact}`
        : `o:${line.occurrence.event}:${line.occurrence.recurrence_id ?? ''}`;

function NowLine({ now }: { now: Date }) {
  const { t, formatTime } = useI18n();
  return (
    <div
      aria-hidden
      className="my-1 flex items-center gap-2 px-2 text-xs font-semibold text-danger"
    >
      {t('today.now')} {formatTime(now)}
      <span className="h-px flex-1 bg-danger" />
    </div>
  );
}

interface WaitingMessage {
  id: number;
  folder: number;
  account: number | null;
  subject: string;
  sender: Partial<Person>;
  to: Person[];
  date: string;
  seen: boolean;
  flagged: boolean;
}

function Waiting() {
  const { t, formatDate, formatNumber } = useI18n();
  const heading = useId();
  const waiting = useQuery({
    queryKey: ['mail', 'waiting'],
    queryFn: () => getJson<{ messages: WaitingMessage[]; count: number }>('/api/mail/waiting'),
  });
  const accounts = useAccounts().data?.accounts ?? [];
  const mailActions = useMailActions();
  const choice = useChoice((waiting.data?.messages ?? []).map((message) => message.id));
  const done = () => choice.choose([]);
  return (
    <section aria-labelledby={heading} className="ponistra-card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2 px-2">
        <span className="ponistra-symbol">
          <Mail size={19} aria-hidden />
        </span>
        <h2 id={heading} className="ponistra-section">
          {t('today.mail')}
        </h2>
        <Link
          to="/mail"
          className="ml-auto flex items-center gap-0.5 rounded text-sm text-link hover:underline"
        >
          {t('rail.mail')}
          {waiting.data &&
            waiting.data.count > waiting.data.messages.length &&
            ` (${formatNumber(waiting.data.count)})`}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {waiting.isPending ? (
        <Loading />
      ) : waiting.isError ? (
        <Failure error={waiting.error} />
      ) : waiting.data.count === 0 ? (
        <p className="flex items-center gap-2 px-2 text-sm text-muted">
          <Mail size={14} aria-hidden />
          {t('today.noMail')}
        </p>
      ) : (
        <>
          {mailActions.failure && (
            <p className="px-2 text-sm text-danger">{errorMessage(mailActions.failure, t)}</p>
          )}
          <ChoiceList
            items={waiting.data.messages}
            idOf={(message) => message.id}
            choice={choice}
            label={t('today.mail')}
            rowClass="rounded"
            actions={(on) => mailActions.actionsOf(on, done)}
            onRemove={(on) => mailActions.remove(on, done)}
          >
            {(message, { opener }) => (
              <Link
                {...opener}
                to={mailHref(message, accounts)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded px-2 py-2"
              >
                {message.flagged ? (
                  <Star
                    size={16}
                    role="img"
                    aria-label={t('favourites.title')}
                    className="shrink-0 text-accent"
                  />
                ) : (
                  <Mail size={16} aria-hidden className="shrink-0 text-muted" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`truncate ${message.seen ? '' : 'font-medium'}`}>
                    {message.subject || t('mail.noSubject')}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {correspondents(message, 'inbox')}
                  </span>
                </span>
                <span className="hidden shrink-0 text-xs text-muted sm:block">
                  {formatDate(message.date)}
                </span>
              </Link>
            )}
          </ChoiceList>
        </>
      )}
    </section>
  );
}

function NodeRows({ nodes, label }: { nodes: FoundNode[]; label: string }) {
  const { t, formatDate } = useI18n();
  const actions = useNodeActions();
  const choice = useChoice(nodes.map((node) => node.id));
  const done = () => choice.choose([]);
  return (
    <>
      {actions.failure && (
        <p className="px-2 text-sm text-danger">{errorMessage(actions.failure, t)}</p>
      )}
      <ChoiceList
        items={nodes}
        idOf={(node) => node.id}
        choice={choice}
        label={label}
        rowClass="rounded"
        actions={(on) => actions.actionsOf(on, done)}
        onRemove={(on) => actions.remove(on, done)}
      >
        {(node, { opener }) => (
          <PlaceLink
            {...opener}
            to={nodeHref(node)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded px-2 py-2"
          >
            <NodeIcon node={node} decorative />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{node.title}</span>
              <span className="truncate text-xs text-muted">{placeText(node, t)}</span>
            </span>
            <span className="hidden shrink-0 flex-col items-end text-xs text-muted sm:flex">
              <span>{formatDate(node.updated_at)}</span>
              {node.updated_by && <span>{node.updated_by.name}</span>}
            </span>
          </PlaceLink>
        )}
      </ChoiceList>
    </>
  );
}

const FAVOURITES_SHOWN = 8;

/** Shows nothing until the user keeps something at hand. */
function Favourites() {
  const { t, formatNumber } = useI18n();
  const favourites = useFavourites();
  const heading = useId();
  if (favourites.isPending) return null;
  if (favourites.isError) return <Failure error={favourites.error} />;
  if (favourites.data.children.length === 0) return null;
  return (
    <section aria-labelledby={heading} className="ponistra-card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2 px-2">
        <span className="ponistra-symbol">
          <Star size={19} aria-hidden />
        </span>
        <h2 id={heading} className="ponistra-section">
          {t('favourites.title')}
        </h2>
        <Link
          to="/favourites"
          aria-label={t('favourites.title')}
          className="ml-auto flex items-center gap-0.5 rounded text-sm text-link hover:underline"
        >
          {formatNumber(favourites.data.children.length)}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      <NodeRows
        nodes={favourites.data.children.slice(0, FAVOURITES_SHOWN)}
        label={t('favourites.title')}
      />
    </section>
  );
}

function Recent() {
  const { t } = useI18n();
  const recent = useRecent();
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="ponistra-card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2 px-2">
        <span className="ponistra-symbol">
          <History size={19} aria-hidden />
        </span>
        <h2 id={heading} className="ponistra-section">
          {t('today.recent')}
        </h2>
        <Link
          to="/documents"
          className="ml-auto flex items-center gap-0.5 rounded text-sm text-link hover:underline"
        >
          {t('rail.documents')}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {recent.isPending ? (
        <Loading />
      ) : recent.isError ? (
        <Failure error={recent.error} />
      ) : recent.data.items.length === 0 ? (
        <p className="px-2 text-sm text-muted">{t('today.none')}</p>
      ) : (
        <NodeRows nodes={recent.data.items} label={t('today.recent')} />
      )}
    </section>
  );
}
