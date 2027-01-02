import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Bot,
  Brain,
  CalendarClock,
  Check,
  ChevronDown,
  Circle,
  CirclePause,
  Copy,
  Clock,
  Ellipsis,
  Gauge,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  ClipboardList,
  ImagePlus,
  MailCheck,
  MessageCircleQuestion,
  OctagonPause,
  Pencil,
  FileDiff,
  FolderKanban,
  FolderInput,
  FolderTree,
  Forward,
  GitMerge,
  History,
  Hourglass,
  MessageSquarePlus,
  Monitor,
  PictureInPicture2,
  Pin,
  PinOff,
  Star,
  Play,
  RotateCw,
  Send,
  Square,
  SquareTerminal,
  Upload,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentProps,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  Suspense,
} from 'react';
import Markdown, { type Components } from 'react-markdown';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import remarkGfm from 'remark-gfm';
import { getJson, postJson, upload } from './api';
import { useNow } from './calendarData';
import { clipboardHeld, typedInto } from './clipboard';
import { Cancel, Close, ConfirmDialog, Modal, NameDialog } from './dialogs';
import { Frame, Loaded, Loading, SIDE_SEPARATOR } from './frame';
import { Unfold } from './headed';
import { FOLDERS, useWide, useWidth } from './split';
import { Splitter } from './splitter';
import { useI18n } from './i18n';
import { Memory } from './memory';
import { useMemoryWaiting } from './memoryWaiting';
import { type Account, AccountLimits, type Host, Limits, Machine } from './workspaceLimits';
import {
  type Defaults,
  type Engine,
  type RoleChoice,
  type RoundFavorite,
  STANDARD,
} from './workspaceEngines';
import { refusedText, roleLabel, shownLimits } from './workspaceEnginesData';
import type { MessageKey } from './i18n/hr';
import { ContextMenuArea, Menu, MenuChoices, MenuItem, MenuSub } from './menu';
import { useMenuPress } from './press';
import { ChoiceList, type ChoiceRow, type RowAction } from './choice';
import { useChoice } from './choosing';
import { codeText, errorMessage } from './tree';
import { Failure } from './treeParts';
import { filesHref } from './locationsData';
import { useHeldRelease } from './release';
import { useFilePicker } from './upload';
import { DictateButton } from './voice';
import { FOLDER, PROMPT, setAside } from './workspace';
import { Hours } from './workspaceHours';
import { Spend } from './workspaceSpend';
import { type Compaction, Compacting } from './workspaceCompacting';
import { useWhenText } from './workspaceWaits';
import { type OtherRound, StartWhen, type When } from './workspaceWhen';
import { hasScreens, toNextScreen } from './meetingWindow';
import { useFollowed } from './followed';
import { useTitle } from './title';
import { lazily } from './lazily';
import {
  Button,
  IconButton,
  Input,
  LinkButton,
  OptionButton,
  RowOpener,
  Segmented,
  Select,
  Status,
  TextArea,
  TextLink,
  Tile,
  type State as Standing,
  Wide,
} from './controls';

/** Above this a chat's next turn costs several times one of a fresh chat. */
const LARGE_CONTEXT = 300_000;
const WATCHED = 5_000;

interface Changes {
  files: number;
  added: number;
  removed: number;
}

/** `lost`: a chat the workspace answering from an older copy of itself has not (V3.P3). */
type State = 'new' | 'working' | 'background' | 'waiting' | 'idle' | 'closed' | 'lost';

/** A state as shown: a chat at rest whose last turn was cut short before it answered is no longer
 * done, one its owner stopped waits for the word to go on, and a chat of a round at rest is as it
 * reported, or has not reported. */
type Look = State | 'cut' | 'done' | 'unreported' | 'stopped';

/** Where a chat of a round said its task stands, which stands while it rests. */
interface Report {
  state: 'done' | 'working' | 'waiting';
  text: string;
  at: string;
}

/** A question a waiting chat asks its owner, with the choices it offers. */
interface Question {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
  optional?: boolean;
}

interface Chat {
  id: string;
  title: string;
  at: string;
  open: boolean;
  hosted: boolean;
  state: State;
  cut?: boolean;
  /** Its owner stopped it: nothing starts it or its round's chats until the owner says to go on. */
  stopped?: boolean;
  compacting?: Compaction | null;
  waitingFor: string | null;
  questions?: Question[] | null;
  context: number | null;
  model: string | null;
  effort?: string | null;
  engine?: string;
  changes: Changes | null;
  coordinator: string | null;
  done: string | null;
  kept: boolean;
}

/** The chat another one went on from, or went on in (SA10). */
interface Link {
  id: string;
  title: string;
  engine: string;
}

/** A model a chat may run on: its engine's short name for it, its name and the model it means. */
interface Model {
  engine: string;
  value: string;
  name: string;
  resolved: string;
  standard?: boolean;
  /** The efforts it may think at, as its engine names them. */
  efforts?: Effort[];
}

/** An effort a model may think at: its engine's word for it and the name it shows. */
interface Effort {
  value: string;
  name: string;
}

/** What a chat last said through its hooks: that it answered, or that it waits on its owner. */
interface Heard {
  event: 'stop' | 'notification';
  at: string;
  message: string | null;
  said: string | null;
}

/** A chat of a round, which has no session until its first message is sent. */
interface Member {
  id: string | null;
  name: string | null;
  title: string;
  task: string | null;
  state: State;
  cut?: boolean;
  /** Its owner stopped it: nothing starts it or its round's chats until the owner says to go on. */
  stopped?: boolean;
  compacting?: Compaction | null;
  hosted: boolean;
  waitingFor: string | null;
  questions?: Question[] | null;
  at: string | null;
  context: number | null;
  model: string | null;
  effort?: string | null;
  engine?: string;
  changes: Changes | null;
  heard: Heard | null;
  report: Report | null;
  shown: Look;
}

interface Assignment {
  role: 'coordinator' | 'worker';
  index: number | null;
  session: string | null;
  engine: string;
  model: string | null;
  observedModel: string | null;
  effort?: string | null;
  models?: {
    at: string;
    model: string | null;
    observedModel: string | null;
    effort?: string | null;
  }[];
  created: string;
  started: string | null;
  updated: string;
  status: keyof typeof ASSIGNMENT_STATES;
  error: string | null;
  changes?: Changes | null;
  from?: string;
}

interface PastRound {
  favorite?: string;
  id: string;
  title: string;
  closed: string;
  assignments: Assignment[];
}

const ASSIGNMENT_STATES = {
  pending: ['workspace.state.new', 'off'],
  starting: ['workspace.assignment.starting', 'busy'],
  started: ['workspace.assignment.started', 'running'],
  failed: ['workspace.assignment.failed', 'critical'],
  working: ['workspace.state.working', 'busy'],
  waiting: ['workspace.state.waiting', 'critical'],
  done: ['workspace.state.done', 'ok'],
  replaced: ['workspace.assignment.replaced', 'off'],
  closed: ['workspace.state.closed', 'off'],
} as const satisfies Record<string, readonly [MessageKey, Standing]>;

interface Round {
  favorite?: string;
  assignments?: Assignment[];
  id: string;
  created: string | null;
  started: string | null;
  // The workspace takes a new release only on its Restart, which this page offers, so a service a
  // release behind leaves these out until then.
  when?: When | null;
  paused?: string[];
  done?: string | null;
  auto: boolean;
  asked: string | null;
  finished: boolean;
  coordinator: Member;
  chats: Member[];
}

interface Run {
  tree: string;
  outcome: 'passed' | 'failed' | 'cleared';
  at: string;
  pushed: boolean;
}

interface Gate {
  checked: { tree: string; at: string } | null;
  pushed: { commit: string; tree: string; at: string } | null;
  night: (Run & { failed: number | null }) | null;
}

interface Plan {
  title: string;
  path: string;
}

interface Project {
  name: string | null;
  path: string;
  gate: Gate | null;
  plan: Plan | null;
  chats: Chat[];
  rounds: Round[];
  roundHistory?: PastRound[];
  favoriteUsage?: FavoriteUsage[];
  aside: boolean;
}

interface Restart {
  sessions: number;
  working: {
    id: string;
    name: string | null;
    state: State;
    title: string | null;
    /** The project's name, empty for the workspace's root, null outside every project. */
    project: string | null;
    folder: string;
    hosted: boolean;
  }[];
  scripts: { script: 'check-full' | 'release'; kind: string; project: string | null }[];
  /** A restart waiting for the chats to finish. */
  pending: { id: number; since: string } | null;
}

interface Listed {
  roundWorkers?: boolean;
  roundFavorites?: boolean;
  projects: Project[];
  restart: Restart | null;
  models: Model[];
  defaults: Defaults;
  engines: Engine[];
  /** The engines whose plan's limits their owner took out of the side bar. */
  hidden: string[];
  /** The Claude accounts chats run on, by the rule or as the owner chose (PJ17). */
  accounts: Account[];
  host: Host | null;
  /** When the workspace last answered, while it does not and this is what it said then. */
  away: string | null;
}

type Kind =
  | 'chat'
  | 'start'
  | 'consolidate'
  | 'push'
  | 'auto'
  | 'say'
  | 'answer'
  | 'rename'
  | 'model'
  | 'effort'
  | 'close'
  | 'open'
  | 'archive'
  | 'restart'
  | 'stop'
  | 'move'
  | 'cancel'
  | 'signin';

type Progress = 'sent' | 'waiting' | 'taken' | 'done' | 'failed';

/** What the owner asked of the workspace from here, and how far it got (D52). */
interface Command {
  id: number;
  kind: Kind;
  folder: string | null;
  round: string | null;
  session: string | null;
  text: string | null;
  images: number;
  auto: boolean;
  when: When | null;
  state: Progress;
  error: string | null;
  created_at: string;
  changed_at: string;
}

interface Asked {
  kind: Kind;
  folder?: string;
  round?: string;
  session?: string;
  text?: string;
  images?: string[];
  when?: When;
  engine?: string;
  model?: string;
  worker?: RoleChoice;
  favorite?: string;
  effort?: string;
  /** The chat a new one goes on from (SA10). */
  from?: string;
}

/** `lost`: said before the workspace answered from an older copy of itself, which lacks it. */
type Said = (
  | { role: 'user' | 'assistant' | 'tool'; text: string; at: string | null; images?: number }
  | { role: 'harness'; kind: Harness; text: string; at: string | null }
) & { lost?: boolean };

/** What the harness told the agent in the owner's place: a background task's notice, another
    session's message, the conversation compacted. */
type Harness = 'task' | 'peer' | 'compacted' | 'stopped';

const HARNESS: Record<Harness, MessageKey> = {
  task: 'workspace.harness.task',
  peer: 'workspace.harness.peer',
  compacted: 'workspace.harness.compacted',
  stopped: 'workspace.harness.stopped',
};

interface Transcript {
  id: string;
  title: string | null;
  state: State;
  waitingFor: string | null;
  questions?: Question[] | null;
  said: Said[];
  /** Where in the chat's transcript this page begins, null at its start. */
  earlier: number | null;
  from?: Link | null;
  to?: Link | null;
  /** When this was read, while the workspace does not answer. */
  away?: string;
}

/** The pages of a chat read before its latest one, and where its latest one begins. */
interface Older {
  id: string;
  said: Said[];
  earlier: number | null;
  boundary: number;
}

/** A chat of the workspace as the page knows it, wherever it is listed. */
interface Known {
  id: string;
  title: string;
  project: Project;
  state: State;
  shown: Look;
  cut?: boolean;
  compacting: Compaction | null;
  hosted: boolean;
  waitingFor: string | null;
  questions?: Question[] | null;
  model: string | null;
  effort?: string | null;
  engine: string;
}

/** A chat as its conversation shows it, which may be one the list no longer shows. */
type Viewed = Omit<Known, 'project'>;

/** A chat the list no longer shows, reached through a handoff's link: at rest, as its transcript
    tells the rest. */
function pastOf({ id, title, engine }: Link): Viewed {
  return {
    id,
    title,
    state: 'closed',
    shown: 'closed',
    compacting: null,
    hosted: false,
    waitingFor: null,
    model: null,
    effort: null,
    engine,
  };
}

const STATES: Record<Look, { label: MessageKey; status: Standing; icon?: LucideIcon }> = {
  new: { label: 'workspace.state.new', status: 'off', icon: Circle },
  working: { label: 'workspace.state.working', status: 'busy' },
  background: { label: 'workspace.state.background', status: 'running' },
  waiting: { label: 'workspace.state.waiting', status: 'critical', icon: MessageCircleQuestion },
  idle: { label: 'workspace.state.idle', status: 'ok', icon: CirclePause },
  closed: { label: 'workspace.state.closed', status: 'off' },
  lost: { label: 'workspace.state.lost', status: 'unreachable' },
  cut: { label: 'workspace.state.cut', status: 'critical' },
  done: { label: 'workspace.state.done', status: 'ok' },
  unreported: { label: 'workspace.state.unreported', status: 'warning' },
  stopped: { label: 'workspace.state.stopped', status: 'warning', icon: OctagonPause },
};

const COMMANDS = ['workspace', 'commands'];

/** Words that wait here for the workspace to answer rather than there on a condition. */
const heldBack = (command: Command) =>
  command.state === 'waiting' &&
  !command.when &&
  (command.kind === 'say' || command.kind === 'chat');

const PROGRESS: Record<Progress, { label: MessageKey; status: Standing; icon?: LucideIcon }> = {
  sent: { label: 'workspace.progress.sent', status: 'off', icon: Clock },
  waiting: { label: 'workspace.progress.waiting', status: 'off', icon: CalendarClock },
  taken: { label: 'workspace.progress.taken', status: 'running' },
  done: { label: 'workspace.progress.done', status: 'ok' },
  failed: { label: 'workspace.progress.failed', status: 'critical' },
};

/** What the owner keeps saying to a chat, sent at a press. */
const QUICK: { label: MessageKey; text: string }[] = [
  { label: 'workspace.quick.catchup', text: 'catchup' },
  { label: 'workspace.quick.continue', text: 'nastavi' },
  { label: 'workspace.quick.handoff', text: 'handoff' },
];

function useCommands() {
  return useQuery({
    queryKey: COMMANDS,
    queryFn: () => getJson<{ commands: Command[] }>('/api/workspace/commands'),
    retry: false,
  });
}

function useCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (asked: Asked) => postJson<Command>('/api/workspace/commands', asked),
    onSettled: () => client.invalidateQueries({ queryKey: COMMANDS }),
  });
}

/** A command sent once until it is answered: a page busy when Enter is pressed handles the
    presses queued meanwhile before it renders the first as pending. */
function useSentOnce() {
  const command = useCommand();
  const sending = useRef(false);
  const send = (asked: Asked, after?: { onSuccess?: (command: Command) => void }) => {
    if (sending.current) return;
    sending.current = true;
    command
      .mutateAsync(asked)
      .then(after?.onSuccess, () => {})
      .finally(() => void (sending.current = false));
  };
  return { ...command, send };
}

const PROJECTS = ['workspace', 'projects'];
const CHATS = ['workspace', 'chats'];

function useAside() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (moved: { name: string; aside: boolean }) =>
      postJson<void>('/api/workspace/projects', moved),
    onSettled: () => client.invalidateQueries({ queryKey: PROJECTS }),
  });
}

/** What a chat's model reads as a picture: no more than four, each fitted to the longest side the
    model reads whole and to the size the workspace takes. */
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const PICTURES = 4;
const PICTURE_SIDE = 1568;
const PICTURE_SIZE = 3_750_000;

class PictureRefused extends Error {}

async function encoded(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  if (!blob) throw new PictureRefused('image_unread');
  return blob;
}

async function fitted(file: File): Promise<Blob> {
  if (!PICTURE_TYPES.includes(file.type)) throw new PictureRefused('image_type');
  if (file.type === 'image/gif') {
    if (file.size > PICTURE_SIZE) throw new PictureRefused('image_too_large');
    return file;
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, PICTURE_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= PICTURE_SIZE) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let blob = await encoded(canvas, file.type);
  if (blob.size > PICTURE_SIZE && file.type === 'image/png')
    blob = await encoded(canvas, 'image/jpeg');
  if (blob.size > PICTURE_SIZE) throw new PictureRefused('image_too_large');
  return blob;
}

interface Picture {
  key: number;
  url: string | null;
  sha256: string | null;
  failure: Error | null;
}

let pictureKeys = 0;

/** The images of a message being written, each fitted and uploaded the moment it is added. */
function usePictures() {
  const [items, setItems] = useState<Picture[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const change = (key: number, part: Partial<Picture>) =>
    setItems((all) => all.map((each) => (each.key === key ? { ...each, ...part } : each)));
  const add = (files: File[]) => {
    const pictures = files.filter((file) => file.type.startsWith('image/'));
    setRefused(items.length + pictures.length > PICTURES ? 'too_many_images' : null);
    const taken = pictures
      .slice(0, Math.max(0, PICTURES - items.length))
      .map((file) => ({ file, key: ++pictureKeys }));
    setItems((all) => [
      ...all,
      ...taken.map(({ key }) => ({ key, url: null, sha256: null, failure: null })),
    ]);
    for (const { file, key } of taken)
      fitted(file)
        .then(async (blob) => {
          change(key, { url: URL.createObjectURL(blob) });
          change(key, { sha256: (await upload(blob)).sha256 });
        })
        .catch((failure: Error) => change(key, { failure }));
  };
  useHeldRelease(items.some((each) => !each.sha256 && !each.failure));
  const held = useRef(items);
  useEffect(() => {
    held.current = items;
  }, [items]);
  useEffect(
    () => () => {
      for (const each of held.current) if (each.url) URL.revokeObjectURL(each.url);
    },
    [],
  );
  const drop = (key: number) =>
    setItems((all) =>
      all.filter((each) => {
        if (each.key === key && each.url) URL.revokeObjectURL(each.url);
        return each.key !== key;
      }),
    );
  return {
    items,
    refused,
    refuse: setRefused,
    add,
    drop,
    ready: items.every((each) => each.sha256),
    given: () => items.map((each) => each.sha256!),
    clear: () => {
      for (const each of items) if (each.url) URL.revokeObjectURL(each.url);
      setItems([]);
      setRefused(null);
    },
  };
}

type Pictured = ReturnType<typeof usePictures>;

/** Pasting or dropping images into a field adds them to its message; words pasted stay words.
 * A right click pastes, as in a terminal. */
function picturing(pictures: Pictured) {
  const carries = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return {
    onContextMenu: (event: MouseEvent<HTMLTextAreaElement>) => {
      const field = event.currentTarget;
      event.preventDefault();
      clipboardHeld().then(
        ({ text, files }) => {
          pictures.refuse(null);
          if (text) typedInto(field, text);
          else pictures.add(files);
        },
        () => pictures.refuse('clipboard_refused'),
      );
    },
    onPaste: (event: ClipboardEvent) => {
      const files = [...event.clipboardData.files];
      if (files.length === 0 || event.clipboardData.getData('text/plain')) return;
      event.preventDefault();
      pictures.add(files);
    },
    onDragOver: (event: DragEvent) => {
      if (carries(event)) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      if (!carries(event)) return;
      event.preventDefault();
      pictures.add([...event.dataTransfer.files]);
    },
  };
}

function PictureButton({ pictures }: { pictures: Pictured }) {
  const { t } = useI18n();
  const picker = useFilePicker(pictures.add, { accept: PICTURE_TYPES.join(',') });
  return (
    <>
      {picker.element}
      <IconButton
        label={t('workspace.addImage')}
        disabled={pictures.items.length >= PICTURES}
        onClick={() => picker.open()}
      >
        <ImagePlus size={18} aria-hidden />
      </IconButton>
    </>
  );
}

function Pictures({ pictures }: { pictures: Pictured }) {
  const { t } = useI18n();
  if (!pictures.items.length && !pictures.refused) return null;
  return (
    <>
      {pictures.items.length > 0 && (
        <ul aria-label={t('workspace.images')} className="flex flex-wrap gap-2">
          {pictures.items.map((each) => (
            <li key={each.key} className="relative">
              {each.url ? (
                <img
                  src={each.url}
                  alt=""
                  className={`size-14 rounded border border-line object-cover ${each.sha256 ? '' : 'opacity-60'}`}
                />
              ) : (
                <span className="block size-14 rounded border border-line bg-surface" />
              )}
              {each.failure && (
                <span className="block max-w-28 text-xs text-danger">
                  {each.failure instanceof PictureRefused
                    ? codeText(each.failure.message, t)
                    : errorMessage(each.failure, t)}
                </span>
              )}
              <IconButton
                label={t('workspace.removeImage')}
                place="corner"
                onClick={() => pictures.drop(each.key)}
              >
                <X size={12} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {pictures.refused && <p className="text-sm text-danger">{codeText(pictures.refused, t)}</p>}
    </>
  );
}

function useWhen() {
  const { formatDay, formatShortDay, formatTime } = useI18n();
  const today = formatDay(useNow());
  return (when: string) => {
    const at = new Date(when);
    return formatDay(at) === today ? formatTime(at) : formatShortDay(at);
  };
}

/** How much a chat holds and what it changed in the tree, beside its line. */
function Measures({ context, changes }: { context: number | null; changes: Changes | null }) {
  const { t, formatNumber } = useI18n();
  const large = context !== null && context > LARGE_CONTEXT;
  return (
    <>
      {changes && changes.files > 0 && (
        <span
          className="flex shrink-0 items-center gap-1 text-xs text-muted tabular-nums"
          title={t('workspace.changes')}
        >
          <FileDiff size={12} aria-hidden />
          {formatNumber(changes.files)}
          <span>+{formatNumber(changes.added)}</span>
          <span>−{formatNumber(changes.removed)}</span>
        </span>
      )}
      {context !== null && (
        <span
          className={`shrink-0 text-xs tabular-nums ${large ? 'font-semibold text-danger' : 'text-muted'}`}
          title={t(large ? 'workspace.contextLarge' : 'workspace.context')}
        >
          {formatNumber(Math.round(context / 1000))}k
        </span>
      )}
    </>
  );
}

/** The night's run of the gate, once it failed, as a red line under its project: what is green or
    still running asks nothing of anyone. */
function StatusLine({ project }: { project: Project }) {
  const { t, formatNumber } = useI18n();
  const when = useWhen();
  const night = project.gate?.night;
  if (night?.outcome !== 'failed') return null;
  return (
    <p className="mt-0.5 truncate px-2 text-xs text-danger">
      {[
        t('workspace.gate.night'),
        t('workspace.gate.failed'),
        typeof night.failed === 'number' && `(${formatNumber(night.failed)})`,
        when(night.at),
        !night.pushed && `· ${t('workspace.gate.older')}`,
      ]
        .filter(Boolean)
        .join(' ')}
    </p>
  );
}

const ROW =
  'w-full min-w-0 rounded-xl px-2 py-2 text-left hover:bg-hover disabled:text-muted disabled:hover:bg-transparent';

/** A chat as two lines: its title with its state and time in columns of their own, which every
 * row keeps, and below it what else is known of it. */
function Line({
  title,
  state,
  at,
  meta,
  compaction,
}: {
  title: string;
  state?: { label: string; status: Standing; icon?: LucideIcon };
  at: string | null;
  meta?: ReactNode;
  compaction?: Compaction | null;
}) {
  const { t } = useI18n();
  const when = useWhen();
  const shown = compaction
    ? { label: t('workspace.state.compacting'), status: 'busy' as const, icon: undefined }
    : state;
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
        {shown && <Status state={shown.status} label={shown.label} icon={shown.icon} size={14} />}
        <span className="w-12 shrink-0 text-right text-xs whitespace-nowrap text-muted tabular-nums">
          {at && when(at)}
        </span>
      </span>
      {meta && (
        <span className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted">{meta}</span>
      )}
      {compaction && <Compacting compaction={compaction} />}
    </span>
  );
}

/** The longest name a chat takes, as the workspace allows it. */
const TITLE = 100;

type Choose = (session: string) => void;

/** A chat in the middle of a turn, or waiting on its owner within one. */
const AT_WORK = new Set<State>(['working', 'waiting']);
/** The states a chat may be handed over in: at rest, its process idle or ended. */
const HANDED_AT = new Set<State>(['idle', 'closed']);

const shownOf = ({
  state,
  cut,
  stopped,
}: {
  state: State;
  cut?: boolean;
  stopped?: boolean;
}): Look => (stopped && (state === 'idle' || state === 'closed') ? 'stopped' : cut ? 'cut' : state);

/** A tree the gate found green that no push has carried yet. */
function pushable({ gate }: Project): boolean {
  const checked = gate?.checked;
  if (!checked) return false;
  const pushed = gate.pushed;
  return (
    !pushed || (checked.tree !== pushed.tree && Date.parse(checked.at) > Date.parse(pushed.at))
  );
}

const OFFERS = {
  start: { icon: Play, label: 'workspace.start' },
  push: { icon: Upload, label: 'workspace.push' },
  close: { icon: X, label: 'workspace.close' },
} as const;

/** What the coordinator's row offers once it is due, beneath the row: starting the round's chats,
 * the push of a round consolidated and green, or closing a coordinator that has done its round;
 * a round's start may instead wait on a condition. */
function Offer({
  kind,
  count,
  disabled,
  onPress,
  onWhen,
}: {
  kind: keyof typeof OFFERS;
  count?: number;
  disabled: boolean;
  onPress: () => void;
  onWhen?: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const { icon: Icon, label } = OFFERS[kind];
  return (
    <div className="flex items-center justify-end gap-1 px-2 pb-1">
      {onWhen && (
        <Button
          disabled={disabled}
          onClick={onWhen}
          title={t('workspace.startWhen')}
          aria-label={t('workspace.startWhen')}
          className="px-2"
        >
          <CalendarClock size={16} aria-hidden />
        </Button>
      )}
      <Button disabled={disabled} onClick={onPress} tone="primary" className="whitespace-nowrap">
        <Icon size={16} aria-hidden />
        {count === undefined ? t(label) : `${t(label)} (${formatNumber(count)})`}
      </Button>
    </div>
  );
}

/** What waits on a condition to start, in words, and taking the wait back. */
function Awaiting({
  when,
  rounds,
  disabled,
  onCancel,
}: {
  when: When | null;
  rounds: OtherRound[];
  disabled: boolean;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const said = useWhenText();
  return (
    <div className="flex items-center justify-end gap-2 px-2 pb-1 text-sm">
      <span className="flex min-w-0 items-center gap-1 text-muted">
        <CalendarClock size={14} aria-hidden className="shrink-0" />
        <span className="truncate">{when ? said(when, rounds) : t('workspace.held')}</span>
      </span>
      <Button disabled={disabled} onClick={onCancel}>
        {t('workspace.cancelWhen')}
      </Button>
    </div>
  );
}

/** The project whose chats the list shows, and its rounds, which a chat may be moved into. */
interface Moves {
  folder: string;
  rounds: Round[];
}

const Moving = createContext<Moves | null>(null);

/** Every round still open, which another may wait on to close. */
const OpenRounds = createContext<OtherRound[]>([]);
/** The models a chat may go on in and their engines, for each chat's menu. */
const Offered = createContext<{ models: Model[]; engines: Engine[] }>({ models: [], engines: [] });
/** When the workspace last answered, while it does not. */
const Away = createContext<string | null>(null);
/** The project whose chats are being chosen, so that a choice begun in one ends the other's. */
const Choosing = createContext<[string | null, (folder: string) => void]>([null, () => {}]);

/** The chat being dragged, which a round's drop target reads before the drop shows it. */
let carried: { session: string; folder: string } | null = null;

function joins(round: Round, session: string): boolean {
  return round.coordinator.id !== session && !round.chats.some((chat) => chat.id === session);
}

/** What a chat's line is dragged by: a mouse carries it onto a coordinator of its project. */
function Carried({
  session,
  title,
  children,
}: {
  session: string;
  title: string;
  children: ReactNode;
}) {
  const moves = useContext(Moving);
  return (
    <div
      draggable={Boolean(moves?.rounds.length) && matchMedia('(pointer: fine)').matches}
      onDragStart={(event) => {
        if (!moves) return;
        carried = { session, folder: moves.folder };
        event.dataTransfer.setData('text/plain', title);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => {
        carried = null;
      }}
    >
      {children}
    </div>
  );
}

/** A chat's line as a row of the project's list opens it: a click shows its conversation unless
    rows are being chosen. */
function ChatButton({
  session,
  title,
  chosen,
  opener,
  onChoose,
  children,
}: {
  session: string;
  title: string;
  chosen: boolean;
  opener: ChoiceRow['opener'];
  onChoose: Choose;
  children: ReactNode;
}) {
  // The row is dragged onto a coordinator, which the opener's own refusal would stop.
  const dragged = { ...opener, draggable: undefined };
  return (
    <Carried session={session} title={title}>
      <RowOpener
        opener={dragged}
        onOpen={() => onChoose(session)}
        aria-current={chosen || undefined}
        className={`${ROW} ${chosen ? 'bg-selected' : ''}`}
      >
        {children}
      </RowOpener>
    </Carried>
  );
}

function MemberLine({
  member,
  coordinator,
  chosen,
  opener,
  onChoose,
}: {
  member: Member;
  coordinator: boolean;
  chosen: boolean;
  opener: ChoiceRow['opener'];
  onChoose: Choose;
}) {
  const { t } = useI18n();
  const state = STATES[member.shown];
  const name = member.name !== member.title ? member.name : null;
  const report = member.report?.text;
  const known =
    coordinator || name || report || member.context !== null || Boolean(member.changes?.files);
  const line = (
    <Line
      title={member.title}
      state={{
        label: member.waitingFor ? `${t(state.label)}: ${member.waitingFor}` : t(state.label),
        status: state.status,
        icon: state.icon,
      }}
      at={member.at}
      compaction={member.compacting}
      meta={
        known && (
          <>
            {coordinator && <span>{t('workspace.coordinator')}</span>}
            {name && <span>{name}</span>}
            {report && (
              <span className="min-w-0 truncate" title={report}>
                {report}
              </span>
            )}
            <Measures context={member.context} changes={member.changes} />
          </>
        )
      }
    />
  );
  const id = member.id;
  if (!id) {
    return (
      <details className="rounded px-2 py-1.5">
        <summary className="block min-w-0 hover:no-underline">{line}</summary>
        {member.task && (
          <p className="mt-2 text-sm whitespace-pre-wrap text-muted">{member.task}</p>
        )}
      </details>
    );
  }
  return (
    <ChatButton
      session={id}
      title={member.title}
      chosen={chosen}
      opener={opener}
      onChoose={onChoose}
    >
      {line}
    </ChatButton>
  );
}

function roleOf(row: Assignment, t: (key: MessageKey) => string) {
  return row.index === null
    ? t('workspace.coordinator')
    : `${t('workspace.worker')} ${row.index + 1}`;
}

interface FavoriteUsage {
  favorite: RoundFavorite;
  sessions: number;
  missing: number;
  changed: number;
  input: number;
  cached: number;
  output: number;
  coordinator: number | null;
  worker: number | null;
  total: number;
}

function FavoriteSpend({ usage }: { usage: FavoriteUsage[] }) {
  const { t, formatNumber } = useI18n();
  const columns = [
    ['total', 'workspace.tokenTotal'],
    ['coordinator', 'workspace.coordinator'],
    ['worker', 'workspace.workers'],
    ['input', 'workspace.spend.input'],
    ['cached', 'workspace.spend.cacheRead'],
    ['output', 'workspace.spend.output'],
  ] as const;
  return (
    <Wide className="pb-3">
      <table className="w-full text-right text-xs tabular-nums">
        <caption className="mb-2 text-left text-sm font-semibold">
          {t('workspace.favoriteTokens')}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="text-left">
              {t('workspace.favorites')}
            </th>
            {columns.map(([key, label]) => (
              <th key={key} scope="col" className="px-2">
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {usage.map((row) => (
            <tr key={row.favorite.id} className="border-t border-line">
              <th scope="row" className="min-w-40 py-2 text-left font-normal">
                <strong>{row.favorite.name}</strong>
                <div className="text-muted">
                  {t('workspace.coordinator')} · {roleLabel(row.favorite.coordinator)}
                </div>
                <div className="text-muted">
                  {t('workspace.workers')} · {roleLabel(row.favorite.worker)}
                </div>
                <div className="text-muted">
                  {t('workspace.roleCounts')} · {formatNumber(row.sessions)}
                </div>
                {row.missing > 0 && (
                  <div className="text-danger">
                    {t('workspace.missingCounts')} · {formatNumber(row.missing)}
                  </div>
                )}
                {row.changed > 0 && (
                  <div className="text-muted">
                    {t('workspace.changedRoles')} · {formatNumber(row.changed)}
                  </div>
                )}
              </th>
              {columns.map(([key]) => (
                <td key={key} className="whitespace-nowrap px-2">
                  {row.missing === row.sessions || row[key] == null ? '—' : formatNumber(row[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  );
}

function RoundHistory({ project, onClose }: { project: Project; onClose: () => void }) {
  const { t, formatDay, formatTime } = useI18n();
  const stamp = (value: string) => {
    const date = new Date(value);
    return `${formatDay(date)} · ${formatTime(date)}`;
  };
  const open = project.rounds.flatMap((round) =>
    round.assignments?.length
      ? [
          {
            id: round.id,
            title: round.coordinator.title,
            favorite: round.favorite,
            assignments: round.assignments,
            closed: null,
          },
        ]
      : [],
  );
  return (
    <Modal
      wide
      heading={`${t('workspace.roundHistory')} · ${titled(project) ?? t('workspace.general')}`}
      onClose={onClose}
    >
      <div className="divide-y divide-line overflow-y-auto text-sm">
        {!!project.favoriteUsage?.length && <FavoriteSpend usage={project.favoriteUsage} />}
        {[...open, ...(project.roundHistory ?? [])].map((round, i) => (
          <details key={round.id} className="py-2" open={i === 0}>
            <summary className="cursor-pointer font-semibold">
              {round.title || round.id}
              {round.favorite && (
                <span className="ml-2 text-xs font-normal text-muted">{round.favorite}</span>
              )}
              {round.closed && (
                <span className="ml-2 text-xs font-normal text-muted">{stamp(round.closed)}</span>
              )}
            </summary>
            <div className="mb-1 mt-1 text-xs text-muted">{round.id}</div>
            {round.assignments.map((row, at) => (
              <div key={at} className="space-y-1 border-t border-line py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong>{roleOf(row, t)}</strong>
                  <span>{row.engine}</span>
                  <Status
                    state={row.error ? 'critical' : ASSIGNMENT_STATES[row.status][1]}
                    label={t(ASSIGNMENT_STATES[row.status][0])}
                    size={14}
                  />
                  <Measures context={null} changes={row.changes ?? null} />
                </div>
                {(
                  row.models ?? [
                    {
                      model: row.model,
                      observedModel: row.observedModel,
                      effort: row.effort,
                      at: row.created,
                    },
                  ]
                ).map((item, index) => (
                  <div key={index} className="grid gap-1 break-words sm:grid-cols-2">
                    {row.models && (
                      <time className="text-xs text-muted sm:col-span-2" dateTime={item.at}>
                        {stamp(item.at)}
                      </time>
                    )}
                    <div>
                      <span className="text-muted">{t('workspace.requested')} </span>
                      {item.model ?? '–'}
                    </div>
                    <div>
                      <span className="text-muted">{t('workspace.observed')} </span>
                      {item.observedModel ?? t('workspace.unconfirmed')}
                      {item.effort && (
                        <span className="ml-2 text-xs text-muted">
                          {t('workspace.effort')} · {item.effort}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {row.error && <div className="text-danger">{refusedText(row.error, t)}</div>}
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <time dateTime={row.started ?? row.created}>
                    {stamp(row.started ?? row.created)}
                  </time>
                  <ArrowRight size={12} aria-hidden />
                  <time dateTime={row.updated}>{stamp(row.updated)}</time>
                  {row.session && <code className="break-all">{row.session}</code>}
                </div>
              </div>
            ))}
          </details>
        ))}
      </div>
      <div className="flex justify-end">
        <Close />
      </div>
    </Modal>
  );
}

/** What a round says atop its chats: what its coordinator was asked, a pause, and why a chat
    dropped on it was not moved. */
function RoundHead({ round, refused }: { round: Round; refused: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      {round.asked && (
        <p className="mt-1 px-2 text-sm text-muted" role="status">
          {t('workspace.asked').replace('{word}', round.asked)}
        </p>
      )}
      {Boolean(round.paused?.length) && (
        <p className="mt-1 px-2 text-sm text-danger" role="status">
          {t('workspace.paused')}
        </p>
      )}
      {round.assignments?.map(
        (row, index) =>
          row.error && (
            <p key={index} className="mt-1 px-2 text-sm text-danger" role="alert">
              {roleOf(row, t)} · {row.engine} · {row.model} · {refusedText(row.error, t)}
            </p>
          ),
      )}
      {refused}
    </>
  );
}

/** What the coordinator's row offers beneath it once due: starting the round's chats, now or on a
    condition, closing a coordinator that has done its round, or the push of a round consolidated
    and green. */
function RoundOffers({ round, green }: { round: Round; green: boolean }) {
  const { t } = useI18n();
  const command = useCommand();
  const commands = useCommands();
  const others = useContext(OpenRounds).filter((each) => each.id !== round.id);
  const [timing, setTiming] = useState(false);
  const failed = commands.data?.commands.find(
    (each) => each.id === command.data?.id && each.state === 'failed',
  );
  const asking = command.isPending || Boolean(round.asked);
  const asked = (kind: Kind, text?: string) =>
    command.mutate({ kind, round: round.id, ...(text && { text }) });
  const lead = round.coordinator;
  const consolidated = commands.data?.commands.some(
    (each) =>
      each.kind === 'consolidate' &&
      each.round === round.id &&
      each.state === 'done' &&
      lead.at !== null &&
      Date.parse(each.changed_at) < Date.parse(lead.at),
  );
  const waiting = !round.started && round.chats.some((chat) => !chat.id);
  const pushable = round.finished && lead.state === 'idle' && !round.asked && consolidated && green;
  return (
    <>
      {waiting &&
        (round.when ? (
          <Awaiting
            when={round.when}
            rounds={others}
            disabled={command.isPending}
            onCancel={() => asked('cancel')}
          />
        ) : (
          <Offer
            kind="start"
            count={round.chats.filter((chat) => !chat.id).length}
            disabled={command.isPending}
            onPress={() => asked('start')}
            onWhen={() => setTiming(true)}
          />
        ))}
      {round.done && lead.id && lead.state === 'idle' && (
        <Offer
          kind="close"
          disabled={command.isPending}
          onPress={() => command.mutate({ kind: 'close', session: lead.id! })}
        />
      )}
      {pushable && <Offer kind="push" disabled={asking} onPress={() => asked('push')} />}
      {command.isError && (
        <p className="px-2 text-sm text-danger">{errorMessage(command.error, t)}</p>
      )}
      {failed?.error && <p className="px-2 text-sm text-danger">{codeText(failed.error, t)}</p>}
      {timing && (
        <StartWhen
          heading={t('workspace.startWhen')}
          repeats={false}
          rounds={others}
          pending={command.isPending}
          error={command.error}
          onChoose={(when) =>
            command.mutate(
              { kind: 'start', round: round.id, when },
              { onSuccess: () => setTiming(false) },
            )
          }
          onClose={() => setTiming(false)}
        />
      )}
    </>
  );
}

/** Enter sends, as in Conversations; Shift+Enter starts a new line, and so does a phone's Enter,
    as its keyboard has no Shift to hold for one. */
function sends(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
  return (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.nativeEvent.isComposing &&
    matchMedia('(pointer: fine)').matches
  );
}

/** A new chat's first message, with its images; a new round's is said to its coordinator as
    `nastavi: …`, which it divides. */
function NewChat({
  folder,
  name,
  round,
  prompt = '',
  roundWorkers,
  roundFavorites,
  models,
  defaults,
  engines,
  onStarted,
  onClose,
}: {
  folder: string;
  name: string;
  round: boolean;
  prompt?: string;
  roundWorkers: boolean;
  roundFavorites: boolean;
  models: Model[];
  defaults: Defaults;
  engines: Engine[];
  onStarted: (session: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [said, setSaid] = useState(prompt);
  const preset = round ? defaults.coordinator : defaults.chat;
  const standard =
    models.find((model) => model.engine === preset?.engine && model.value === preset.model) ??
    models.find((model) => model.engine === STANDARD && model.standard);
  const presetLevel = (standard?.engine === preset?.engine && preset?.effort) || '';
  const [model, setModel] = useState<Model | null>(null);
  const [worker, setWorker] = useState<Model | 'same' | null>(null);
  const roles = round && roundWorkers;
  const canSave = roles && roundFavorites;
  const pinned = canSave ? defaults.projectFavorites?.[folder] : undefined;
  const favorites = defaults.favorites ?? [];
  const [picked, setPicked] = useState(pinned ?? '');
  const active = favorites.find((item) => item.id === picked);
  const byRole = (role: RoleChoice) =>
    models.find((item) => item.engine === role.engine && item.value === role.model);
  const available = (role: RoleChoice) => {
    const item = byRole(role);
    return !!item && (!role.effort || item.efforts?.some((each) => each.value === role.effort));
  };
  const missing =
    !!picked && (!active || !available(active.coordinator) || !available(active.worker));
  const [saving, setSaving] = useState(false);
  const [leaderLevel, setLeaderLevel] = useState<string | null>(null);
  const [workerLevel, setWorkerLevel] = useState('');
  const otherLevel = active ? (active.worker.effort ?? '') : workerLevel;
  const chosen = active
    ? byRole(active.coordinator)
    : (model ??
      standard ??
      (roles ? (models.find((each) => each.standard) ?? models[0]) : undefined));
  const level = active
    ? (active.coordinator.effort ?? '')
    : (leaderLevel ?? (chosen === standard ? presetLevel : ''));
  const selectedWorker = active ? byRole(active.worker) : worker === 'same' ? chosen : worker;
  const customize = () => {
    if (active) {
      setModel(chosen ?? null);
      setWorker(selectedWorker ?? null);
      setLeaderLevel(level);
      setWorkerLevel(otherLevel);
    }
    setPicked('');
  };
  const role = (item: Model, effort: string): RoleChoice => ({
    engine: item.engine,
    model: item.value,
    ...(effort && { effort }),
  });
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['workspace'] });
  const pin = useMutation({
    mutationFn: (id: string | null) =>
      postJson('/api/workspace/defaults', { favorite: { action: 'pin', folder, id } }),
    onSuccess: refresh,
  });
  const pinLabel = t(picked === pinned ? 'workspace.unpinProject' : 'workspace.useForProject');
  const label = (item: Model) => {
    const engine = engines.find((each) => each.name === item.engine);
    return item.engine === STANDARD ? item.name : `${engine?.title ?? item.engine} · ${item.name}`;
  };
  const typed = useRef<HTMLTextAreaElement>(null);
  useEffect(() => typed.current?.focus(), []);
  const pictures = usePictures();
  const started = useSentOnce();
  const rounds = useContext(OpenRounds);
  const [timing, setTiming] = useState(false);
  const failed = started.data?.state === 'failed' ? started.data.error : null;
  const start = (when?: When) => {
    const text = said.trim();
    if (missing || (!round && !text)) return;
    started.send(
      {
        kind: 'chat',
        folder,
        text: round ? (text ? `nastavi: ${text}` : 'nastavi') : text,
        ...(pictures.items.length && { images: pictures.given() }),
        ...(picked
          ? { favorite: picked }
          : {
              ...(chosen &&
                (round || chosen !== standard || level !== presetLevel) && {
                  engine: chosen.engine,
                  model: chosen.value,
                  ...(level && { effort: level }),
                }),
              ...(selectedWorker && { worker: role(selectedWorker, otherLevel) }),
            }),
        ...(when && { when }),
      },
      {
        onSuccess: (command) => {
          if (command.session) onStarted(command.session);
          else if (command.state === 'waiting') onClose();
        },
      },
    );
  };
  const titled = t(round ? 'workspace.newRound' : 'workspace.newChat');
  return (
    <section aria-label={titled} className="flex min-w-0 flex-col gap-2">
      <h2 className="text-base font-semibold">
        {titled} <span className="font-normal text-muted">{name}</span>
      </h2>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <TextArea
          ref={typed}
          aria-label={t(round ? 'workspace.newRoundText' : 'workspace.newChatText')}
          placeholder={t(round ? 'workspace.newRoundText' : 'workspace.newChatText')}
          value={said}
          onChange={(event) => setSaid(event.target.value)}
          onKeyDown={(event) => {
            if (sends(event)) {
              event.preventDefault();
              start();
            }
          }}
          {...picturing(pictures)}
          rows={8}
          className="w-full"
        />
        <Pictures pictures={pictures} />
        {started.isError && !timing && (
          <p className="text-sm text-danger">{errorMessage(started.error, t)}</p>
        )}
        {failed && <p className="text-sm text-danger">{refusedText(failed, t)}</p>}
        {timing && (
          <StartWhen
            heading={t('workspace.startWhen')}
            repeats
            rounds={rounds}
            pending={started.isPending}
            error={started.error}
            onChoose={(when) => start(when)}
            onClose={() => setTiming(false)}
          />
        )}
        {canSave && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-w-0 items-center gap-2 text-sm">
              <Star size={16} aria-hidden />
              {t('workspace.favorites')}
              <Select
                density="compact"
                value={picked}
                disabled={started.isPending || pin.isPending}
                onChange={(event) => {
                  setPicked(event.target.value);
                  setModel(null);
                  setWorker(null);
                  setLeaderLevel('');
                  setWorkerLevel('');
                }}
              >
                <option value="">{t('workspace.customRoles')}</option>
                {picked && !active && <option value={picked}>{t('error.favorite_missing')}</option>}
                {favorites.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
            {picked ? (
              <Button
                tone="mini"
                disabled={pin.isPending || started.isPending || (missing && pinned !== picked)}
                onClick={() => pin.mutate(picked === pinned ? null : picked)}
              >
                {picked === pinned ? (
                  <PinOff size={14} aria-hidden />
                ) : (
                  <Pin size={14} aria-hidden />
                )}
                {pinLabel}
              </Button>
            ) : (
              <Button
                tone="mini"
                disabled={!chosen || !selectedWorker || started.isPending}
                onClick={() => setSaving(true)}
              >
                {t('workspace.saveFavorite')}
              </Button>
            )}
            {pin.isError && <p className="text-sm text-danger">{errorMessage(pin.error, t)}</p>}
            {missing && <p className="text-sm text-danger">{t('error.favorite_model')}</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <DictateButton
            onText={(text) => setSaid((now) => (now.trim() ? `${now.trimEnd()} ${text}` : text))}
          />
          <PictureButton pictures={pictures} />
          {chosen && (
            <ModelMenu
              models={models}
              engines={engines}
              engine={chosen.engine}
              value={chosen.value}
              label={roles ? t('workspace.coordinator') : undefined}
              name={label(chosen)}
              disabled={started.isPending}
              onChange={(next) => {
                customize();
                setModel(next);
                setLeaderLevel('');
                if (!active && worker === 'same') setWorkerLevel('');
              }}
            />
          )}
          {canSave && chosen && (
            <RoleEffort
              model={chosen}
              label={t('workspace.coordinatorEffort')}
              effort={level}
              disabled={started.isPending}
              onChange={(next) => {
                customize();
                setLeaderLevel(next);
              }}
            />
          )}
          {roles && chosen && (
            <ModelMenu
              models={models}
              engines={engines}
              engine={selectedWorker?.engine ?? chosen.engine}
              value={active ? active.worker.model : worker && worker !== 'same' ? worker.value : ''}
              label={t('workspace.workers')}
              name={
                active
                  ? selectedWorker
                    ? label(selectedWorker)
                    : active.worker.model
                  : worker === 'same'
                    ? t('workspace.sameModel')
                    : worker
                      ? label(worker)
                      : t('workspace.coordinatorChooses')
              }
              disabled={started.isPending}
              onChange={(next) => {
                customize();
                setWorker(next);
                setWorkerLevel('');
              }}
              extra={
                <MenuChoices
                  value={active ? '' : worker === 'same' ? 'same' : worker ? '' : 'auto'}
                  choices={[
                    { value: 'auto', label: t('workspace.coordinatorChooses') },
                    { value: 'same', label: t('workspace.sameModel') },
                  ]}
                  onChange={(next) => {
                    customize();
                    setWorker(next === 'same' ? 'same' : null);
                    setWorkerLevel('');
                  }}
                />
              }
            />
          )}
          {canSave && selectedWorker && (
            <RoleEffort
              model={selectedWorker}
              label={t('workspace.workerEffort')}
              effort={otherLevel}
              disabled={started.isPending}
              onChange={(next) => {
                customize();
                setWorkerLevel(next);
              }}
            />
          )}
          <Button onClick={onClose} className="ml-auto">
            {t('tree.cancel')}
          </Button>
          <Button
            onClick={() => setTiming(true)}
            disabled={missing || started.isPending || !pictures.ready || (!round && !said.trim())}
          >
            <CalendarClock size={16} aria-hidden />
            {t('workspace.startWhen')}
          </Button>
          <Button
            type="submit"
            disabled={missing || started.isPending || !pictures.ready || (!round && !said.trim())}
            tone="primary"
            busy={started.isPending && t(round ? 'workspace.openRound' : 'workspace.startChat')}
          >
            {round ? <UsersRound size={16} aria-hidden /> : <Send size={16} aria-hidden />}
            {t(round ? 'workspace.openRound' : 'workspace.startChat')}
          </Button>
        </div>
      </form>
      {saving && chosen && selectedWorker && (
        <NameDialog
          heading={t('workspace.saveFavorite')}
          submitLabel={t('tree.save')}
          maxLength={64}
          onSubmit={async (name) => {
            const saved = await postJson<RoundFavorite>('/api/workspace/defaults', {
              favorite: {
                action: 'save',
                name,
                coordinator: role(chosen, level),
                worker: role(selectedWorker, otherLevel),
              },
            });
            await refresh();
            return saved;
          }}
          onDone={(saved) => {
            setPicked(saved.id);
            setSaving(false);
          }}
          onClose={() => setSaving(false)}
        />
      )}
    </section>
  );
}

/** A project by the name its plan gives it (`Plan DIDA` → DIDA), else its folder's capitalised. */
function titled({ name, plan }: Project): string | null {
  if (name === null) return null;
  const planned = plan?.title.replace(/^Plan\s+/, '');
  if (planned?.toLowerCase() === name.toLowerCase()) return planned;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The chats each with those its coordinator led beside it; a chat whose coordinator is not
 * listed stands alone. */
function ledBy(chats: Chat[]): { chat: Chat; led: Chat[] }[] {
  const listed = new Set(chats.map((chat) => chat.id));
  return chats
    .filter((chat) => !chat.coordinator || !listed.has(chat.coordinator))
    .map((chat) => ({ chat, led: chats.filter((each) => each.coordinator === chat.id) }));
}

function ChatLine({
  chat,
  chosen,
  opener,
  onChoose,
}: {
  chat: Chat;
  chosen: boolean;
  opener: ChoiceRow['opener'];
  onChoose: Choose;
}) {
  const { t } = useI18n();
  const state = STATES[shownOf(chat)];
  const measured = chat.context !== null || Boolean(chat.changes?.files);
  return (
    <ChatButton
      session={chat.id}
      title={chat.title}
      chosen={chosen}
      opener={opener}
      onChoose={onChoose}
    >
      <Line
        title={chat.title}
        state={
          chat.open ? { label: t(state.label), status: state.status, icon: state.icon } : undefined
        }
        at={chat.at}
        meta={measured && <Measures context={chat.context} changes={chat.changes} />}
        compaction={chat.compacting}
      />
    </ChatButton>
  );
}

/** A row of a project's list: a round's coordinator or one of its chats, or a chat outside the
    rounds, which may stand under the coordinator that led it. */
type Entry = {
  key: string;
  session: string | null;
  title: string;
  state: State;
  under: boolean;
} & ({ round: Round; member: Member; lead: boolean } | { round: null; chat: Chat });

function ProjectSection({
  project,
  chosen,
  onChoose,
  onTerminal,
  onFiles,
  starting: begun,
  onStart,
}: {
  project: Project;
  chosen: string | null;
  onChoose: Choose;
  onTerminal: (folder: string, name: string) => void;
  onFiles: (folder: string) => void;
  starting: Starting | null;
  onStart: (starting: Starting) => void;
}) {
  const { t, formatNumber } = useI18n();
  const starting = begun?.folder === project.path ? (begun.round ? 'round' : 'chat') : null;
  const [archived, setArchived] = useState(false);
  const [history, setHistory] = useState(false);
  const hasHistory =
    project.favoriteUsage?.length ||
    project.roundHistory?.length ||
    project.rounds.some((round) => round.assignments?.length);
  const name = titled(project) ?? t('workspace.general');
  const pushed = useCommand();
  const asked = useCommand();
  const told = useCommand();
  const dropped = useCommand();
  const commands = useCommands();
  const rounds = useContext(OpenRounds);
  const [sent, setSent] = useState<readonly number[]>([]);
  const away = useContext(Away) !== null;
  const [droppedOn, setDroppedOn] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Entry | null>(null);
  const offered = useContext(Offered);
  const client = useQueryClient();
  // Each handoff under way (SA10), by its command, till the new chat it began opens.
  const [handed, setHanded] = useState<readonly { id: number; from: string }[]>([]);
  const finished = useMemo(
    () =>
      (commands.data?.commands ?? []).filter(
        (command) =>
          (command.state === 'done' || command.state === 'failed') &&
          handed.some((each) => each.id === command.id),
      ),
    [commands.data, handed],
  );
  const handing = handed.filter((each) => !finished.some((command) => command.id === each.id));
  const opened = useRef(new Set<number>());
  useEffect(() => {
    const fresh = finished.filter((command) => !opened.current.has(command.id));
    for (const command of fresh) opened.current.add(command.id);
    const begun = fresh.find((command) => command.state === 'done' && command.session);
    if (!begun?.session) return;
    void client.invalidateQueries({ queryKey: ['workspace', 'projects'] });
    onChoose(begun.session);
  }, [client, finished, onChoose]);
  const timed = (commands.data?.commands ?? []).filter(
    (each) =>
      each.kind === 'chat' &&
      each.folder === project.path &&
      (heldBack(each) || (each.state === 'waiting' && each.when)),
  );
  const moved = useAside();
  const folder = project.name;
  const press = useMenuPress();
  const navigate = useNavigate();
  const green = pushable(project);
  const closed = project.chats.filter((chat) => !chat.open && !chat.kept).length;
  const due =
    green && !project.rounds.length
      ? ledBy(project.chats).find(({ led }) => led.length > 0)?.chat
      : undefined;
  const pushing = due && !AT_WORK.has(due.state) ? due.id : null;
  const inRounds = new Set(
    project.rounds.flatMap((round) => [round.coordinator, ...round.chats].map((each) => each.id)),
  );
  const chats = (
    archived
      ? project.chats
      : project.chats.filter((chat) => chat.open || chat.kept || chat.id === pushing)
  ).filter((chat) => !inRounds.has(chat.id));
  const entries: Entry[] = [
    ...project.rounds.flatMap((round) =>
      [round.coordinator, ...round.chats].map((member, index) => ({
        key: member.id ?? `${round.id}/${index}`,
        session: member.id,
        title: member.title,
        state: member.state,
        under: index > 0,
        round,
        member,
        lead: index === 0,
      })),
    ),
    ...ledBy(chats).flatMap(({ chat, led }) =>
      [chat, ...led].map((each, index) => ({
        key: each.id,
        session: each.id,
        title: each.title,
        state: each.state,
        under: index > 0,
        round: null,
        chat: each,
      })),
    ),
  ];
  // A chat of an open round is closed and archived only with its coordinator until the round is
  // merged, or the work the coordinator still counts on could go with it.
  const held = (entry: Entry) => entry.round !== null && entry.under;
  const choice = useChoice(
    entries.filter((entry) => entry.session && !held(entry)).map((entry) => entry.key),
  );
  const [choosingIn, setChoosingIn] = useContext(Choosing);
  const choosingHere = choice.many > 0;
  useEffect(() => {
    if (choosingHere) setChoosingIn(project.path);
  }, [choosingHere, project.path, setChoosingIn]);
  const [choosingSeen, setChoosingSeen] = useState<readonly [string | null, string] | null>(null);
  if (choosingSeen?.[0] !== choosingIn || choosingSeen[1] !== project.path) {
    setChoosingSeen([choosingIn, project.path]);
    if (choosingIn !== project.path) choice.choose([]);
  }
  const byRound = new Map(project.rounds.map((round) => [round.id, round]));
  const failures = [
    ...new Set(
      (commands.data?.commands ?? [])
        .filter((each) => sent.includes(each.id) && each.state === 'failed' && each.error)
        .map((each) => each.error!),
    ),
  ];
  const refusal = dropped.data
    ? commands.data?.commands.find((each) => each.id === dropped.data.id && each.state === 'failed')
    : undefined;
  const tell = (each: Asked[]) => {
    choice.choose([]);
    for (const one of each)
      told.mutateAsync(one).then(
        (command) => setSent((ids) => [...ids, command.id]),
        () => {},
      );
  };
  const handOver = (from: string, model: Model) => {
    choice.choose([]);
    told.mutateAsync({ kind: 'chat', from, engine: model.engine, model: model.value }).then(
      (command) => {
        setSent((ids) => [...ids, command.id]);
        if (command.state === 'sent') setHanded((now) => [...now, { id: command.id, from }]);
      },
      () => {},
    );
  };
  const accepts = (round: Round) =>
    carried !== null && carried.folder === project.path && joins(round, carried.session);
  const actions = (on: Entry[]): RowAction[] => {
    const sessions = on.flatMap((entry) =>
      entry.session && entry.state !== 'lost' ? [entry] : [],
    );
    const open = sessions.filter((entry) => entry.state !== 'closed');
    return [
      ...(open.length > 0
        ? [
            {
              icon: X,
              label: t('workspace.close'),
              onSelect: () =>
                tell(open.map((entry) => ({ kind: 'close', session: entry.session! }))),
            },
          ]
        : []),
      {
        icon: Archive,
        label: t('workspace.archive'),
        onSelect: () =>
          tell(sessions.map((entry) => ({ kind: 'archive', session: entry.session! }))),
      },
    ];
  };
  const menu = (on: Entry[], entry: Entry) => {
    const session = entry.session;
    if (on.length > 1 || !session) return null;
    const targets = project.rounds.filter((round) => joins(round, session));
    return (
      <>
        <MenuItem icon={Pencil} label={t('tree.rename')} onSelect={() => setRenaming(entry)} />
        {offered.models.length > 0 && (
          <MenuSub
            icon={Forward}
            label={t('workspace.handOver')}
            disabled={!HANDED_AT.has(entry.state) || handing.some((each) => each.from === session)}
          >
            <ModelItems
              models={offered.models}
              engines={offered.engines}
              onSelect={(model) => handOver(session, model)}
            />
          </MenuSub>
        )}
        {targets.length > 0 && (
          <MenuSub icon={FolderInput} label={t('workspace.moveUnder')}>
            {targets.map((round) => (
              <MenuItem
                key={round.id}
                icon={UsersRound}
                label={round.coordinator.title}
                onSelect={() => tell([{ kind: 'move', session, round: round.id }])}
              />
            ))}
          </MenuSub>
        )}
        {entry.round && entry.lead && (
          <MenuItem
            icon={GitMerge}
            label={t('workspace.auto')}
            checked={entry.round.auto}
            disabled={told.isPending}
            onSelect={() =>
              tell([
                { kind: 'auto', round: entry.round!.id, text: entry.round!.auto ? 'off' : 'on' },
              ])
            }
          />
        )}
      </>
    );
  };
  return (
    <section aria-label={name} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
      <ContextMenuArea
        items={
          (project.plan || folder !== null) && (
            <>
              {project.plan && (
                <MenuItem
                  icon={ClipboardList}
                  label={t('workspace.openPlan')}
                  onSelect={() => navigate(project.plan!.path)}
                />
              )}
              {folder !== null && (
                <MenuItem
                  icon={project.aside ? ArrowUpToLine : ArrowDownToLine}
                  label={t(project.aside ? 'workspace.others.back' : 'workspace.others.put')}
                  onSelect={() => moved.mutate({ name: folder, aside: !project.aside })}
                />
              )}
            </>
          )
        }
      >
        <div {...press} className="flex min-w-0 items-start gap-1">
          <FolderKanban className="mt-1 shrink-0 text-accent" size={16} aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="ponistra-section truncate text-base">
              {closed ? (
                <Unfold
                  open={archived}
                  onToggle={() => setArchived(!archived)}
                  className="flex items-center gap-1"
                >
                  <span className="truncate">{name}</span>
                  <span className="text-xs font-normal text-muted">{formatNumber(closed)}</span>
                </Unfold>
              ) : (
                name
              )}
            </h2>
          </div>
          <div className="flex h-6 shrink-0 items-center gap-1">
            {Boolean(hasHistory) && (
              <Button
                aria-label={t('workspace.roundHistory')}
                title={t('workspace.roundHistory')}
                onClick={() => setHistory(true)}
                className="shrink-0"
                tone="mini"
              >
                <History size={16} aria-hidden />
              </Button>
            )}
            <Button
              aria-pressed={starting === 'round'}
              aria-label={t('workspace.newRound')}
              title={t('workspace.newRound')}
              onClick={() => onStart({ folder: project.path, name, round: true })}
              className="shrink-0"
              tone="mini"
            >
              <UsersRound size={16} aria-hidden />
            </Button>
            <Button
              aria-pressed={starting === 'chat'}
              aria-label={t('workspace.newChat')}
              title={t('workspace.newChat')}
              onClick={() => onStart({ folder: project.path, name, round: false })}
              className="shrink-0"
              tone="mini"
            >
              <MessageSquarePlus size={16} aria-hidden />
            </Button>
            <Button
              aria-label={t('workspace.terminal.open')}
              title={t('workspace.terminal.open')}
              disabled={away}
              onClick={() => onTerminal(project.path, name)}
              className="shrink-0"
              tone="mini"
            >
              <SquareTerminal size={16} aria-hidden />
            </Button>
            <Button
              aria-label={t('workspace.files.open')}
              title={t('workspace.files.open')}
              disabled={away}
              onClick={() => onFiles(project.path)}
              className="shrink-0"
              tone="mini"
            >
              <FolderTree size={16} aria-hidden />
            </Button>
          </div>
        </div>
      </ContextMenuArea>
      {history && <RoundHistory project={project} onClose={() => setHistory(false)} />}
      {moved.isError && <p className="px-2 text-sm text-danger">{errorMessage(moved.error, t)}</p>}
      <StatusLine project={project} />
      {asked.isError && <p className="px-2 text-sm text-danger">{errorMessage(asked.error, t)}</p>}
      {told.isError && <p className="px-2 text-sm text-danger">{errorMessage(told.error, t)}</p>}
      {failures.map((error) => (
        <p key={error} className="px-2 text-sm text-danger">
          {codeText(error, t)}
        </p>
      ))}
      {timed.map((each) => (
        <div key={each.id} className="mt-1 px-2 py-1">
          <p className="truncate text-sm">{each.text?.split('\n')[0]}</p>
          <Awaiting
            when={each.when}
            rounds={rounds}
            disabled={asked.isPending}
            onCancel={() => asked.mutate({ kind: 'cancel', text: String(each.id) })}
          />
        </div>
      ))}
      <Moving value={{ folder: project.path, rounds: project.rounds }}>
        <div className="mt-1">
          <ChoiceList
            items={entries}
            idOf={(entry) => entry.key}
            choice={choice}
            label={name}
            rowClass="rounded"
            choosable={(entry) => entry.session !== null}
            held={held}
            groupOf={(entry) => entry.round?.id ?? ''}
            groupLabel={(group) => {
              const round = byRound.get(group);
              return round ? t('workspace.round').replace('{name}', round.coordinator.title) : null;
            }}
            groupProps={(group) => {
              const round = byRound.get(group)!;
              return {
                onDragOver: (event) => {
                  if (!accepts(round)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOver(round.id);
                },
                onDragLeave: (event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                    setOver(null);
                },
                onDrop: (event) => {
                  setOver(null);
                  if (!accepts(round)) return;
                  event.preventDefault();
                  setDroppedOn(round.id);
                  dropped.mutate({ kind: 'move', session: carried!.session, round: round.id });
                  carried = null;
                },
                className: `rounded ${over === round.id ? 'outline-2 -outline-offset-2 outline-focus' : ''}`,
              };
            }}
            heading={(group) => {
              const round = byRound.get(group);
              if (!round) return null;
              const here = droppedOn === round.id;
              return (
                <RoundHead
                  round={round}
                  refused={
                    here && (
                      <>
                        {dropped.isError && (
                          <p className="mt-1 px-2 text-sm text-danger">
                            {errorMessage(dropped.error, t)}
                          </p>
                        )}
                        {refusal?.error && (
                          <p className="mt-1 px-2 text-sm text-danger">
                            {codeText(refusal.error, t)}
                          </p>
                        )}
                      </>
                    )
                  }
                />
              );
            }}
            actions={actions}
            menu={menu}
            onRemove={(on) =>
              tell(on.map((entry) => ({ kind: 'archive', session: entry.session! })))
            }
          >
            {(entry, row) => (
              <div
                className={`min-w-0 flex-1 ${entry.under ? 'ml-4 border-l border-line pl-1' : ''}`}
              >
                {entry.round ? (
                  <>
                    <MemberLine
                      member={entry.member}
                      coordinator={entry.lead}
                      chosen={entry.session !== null && entry.session === chosen}
                      opener={row.opener}
                      onChoose={onChoose}
                    />
                    {entry.lead && <RoundOffers round={entry.round} green={green} />}
                  </>
                ) : (
                  <>
                    <ChatLine
                      chat={entry.chat}
                      chosen={entry.chat.id === chosen}
                      opener={row.opener}
                      onChoose={onChoose}
                    />
                    {((entry.chat.done && entry.chat.open && entry.chat.state === 'idle') ||
                      (entry.chat.kept && !entry.chat.open)) && (
                      <Offer
                        kind="close"
                        disabled={asked.isPending}
                        onPress={() => asked.mutate({ kind: 'close', session: entry.chat.id })}
                      />
                    )}
                    {entry.chat.id === pushing && (
                      <>
                        <Offer
                          kind="push"
                          disabled={pushed.isPending}
                          onPress={() => pushed.mutate({ kind: 'push', session: entry.chat.id })}
                        />
                        {pushed.isError && (
                          <p className="px-2 text-sm text-danger">
                            {errorMessage(pushed.error, t)}
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
                {handing.some((each) => each.from === entry.session) && (
                  <p className="flex items-center gap-1 px-2 text-xs text-muted">
                    <Status state="busy" label={t('workspace.handingOver')} size={14} />
                  </p>
                )}
              </div>
            )}
          </ChoiceList>
        </div>
      </Moving>
      {renaming?.session && (
        <NameDialog
          heading={t('tree.rename')}
          submitLabel={t('tree.save')}
          held={renaming.title}
          maxLength={TITLE}
          onSubmit={(text) =>
            told.mutateAsync({ kind: 'rename', session: renaming.session!, text })
          }
          onDone={() => setRenaming(null)}
          onClose={() => setRenaming(null)}
        />
      )}
    </section>
  );
}

/** What the owner answered to a chat's questions, one answer after another. */
function answered(text: string): string {
  try {
    return Object.values(JSON.parse(text) as Record<string, string>).join(' · ');
  } catch {
    return text;
  }
}

/** The questions a waiting chat asks, each with its choices to press, or the owner's own words,
 * sent once each the engine requires has its answer. */
function Questions({ session, questions }: { session: string; questions: Question[] }) {
  const { t } = useI18n();
  const answering = useCommand();
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const answerOf = (asked: Question) =>
    own[asked.question]?.trim() || (chosen[asked.question] ?? []).join(', ');
  const ready = questions.every((asked) => asked.optional || answerOf(asked));
  const choose = (asked: Question, label: string) => {
    const was = chosen[asked.question] ?? [];
    const now = asked.multiSelect
      ? was.includes(label)
        ? was.filter((each) => each !== label)
        : [...was, label]
      : [label];
    setChosen({ ...chosen, [asked.question]: now });
    setOwn({ ...own, [asked.question]: '' });
  };
  return (
    <form
      className="flex flex-col gap-4 rounded border border-danger p-3 md:min-h-0 md:overflow-y-auto"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const answers = Object.fromEntries(
          questions
            .map((asked) => [asked.question, answerOf(asked)])
            .filter(([, answer]) => answer),
        );
        answering.mutate({ kind: 'answer', session, text: JSON.stringify(answers) });
      }}
    >
      {questions.map((asked) => (
        <fieldset key={asked.question} className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm">
            {asked.header && (
              <span className="mr-2 rounded bg-hover px-1.5 py-0.5 text-xs font-semibold">
                {asked.header}
              </span>
            )}
            <span className="font-medium">
              <MessageText text={asked.question} inline />
            </span>
          </legend>
          <div className="flex flex-col gap-1.5">
            {asked.options.map((option) => {
              const pressed = (chosen[asked.question] ?? []).includes(option.label);
              return (
                <Tile
                  key={option.label}
                  aria-pressed={pressed}
                  onClick={() => choose(asked, option.label)}
                >
                  <span className="text-sm font-semibold">{option.label}</span>
                  {option.description && (
                    <span className="text-sm text-muted">{option.description}</span>
                  )}
                </Tile>
              );
            })}
          </div>
          <Input
            type="text"
            aria-label={`${asked.question}: ${t('workspace.ownAnswer')}`}
            placeholder={t('workspace.ownAnswer')}
            value={own[asked.question] ?? ''}
            onChange={(event) => {
              setOwn({ ...own, [asked.question]: event.target.value });
              if (event.target.value.trim()) setChosen({ ...chosen, [asked.question]: [] });
            }}
          />
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!ready || answering.isPending} tone="primary">
          <Check size={16} aria-hidden />
          {t('workspace.sendAnswers')}
        </Button>
        {answering.isError && (
          <span className="text-sm text-danger">{errorMessage(answering.error, t)}</span>
        )}
      </div>
    </form>
  );
}

/** Yes or No to what a waiting chat asks, pressed in its panel as the owner would. */
function Answers({ session }: { session: string }) {
  const { t } = useI18n();
  const answered = useCommand();
  const answer = (text: 'yes' | 'no') => answered.mutate({ kind: 'answer', session, text });
  return (
    <>
      <Button disabled={answered.isPending} onClick={() => answer('yes')} tone="primary">
        <Check size={16} aria-hidden />
        {t('workspace.yes')}
      </Button>
      <Button disabled={answered.isPending} onClick={() => answer('no')}>
        <X size={16} aria-hidden />
        {t('workspace.no')}
      </Button>
      {answered.isError && (
        <span className="text-sm text-danger">{errorMessage(answered.error, t)}</span>
      )}
    </>
  );
}

type Shown = { tools: false; said: Said } | { tools: true; said: Said[] };

/** When a shown entry was said, for the line naming its day; a tool's run goes by its first. */
function dayOf(shown: Shown): Date | null {
  const at = shown.tools ? shown.said[0].at : shown.said.at;
  return at ? new Date(at) : null;
}

/** The transcript with each run of tool calls folded into one line. */
function grouped(said: Said[]): Shown[] {
  const shown: Shown[] = [];
  for (const each of said) {
    const last = shown.at(-1);
    if (each.role !== 'tool') shown.push({ tools: false, said: each });
    else if (last?.tools && Boolean(last.said[0].lost) === Boolean(each.lost)) last.said.push(each);
    else shown.push({ tools: true, said: [each] });
  }
  return shown;
}

/** Puts a text on the clipboard, saying for a moment that it did or that it could not. */
function CopyButton({ text, className = '' }: { text: () => string; className?: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!done) return;
    const shown = setTimeout(() => setDone(null), 2000);
    return () => clearTimeout(shown);
  }, [done]);
  const label = t(
    done === 'copied'
      ? 'workspace.copied'
      : done === 'failed'
        ? 'workspace.copyFailed'
        : 'workspace.copy',
  );
  return (
    <IconButton
      label={label}
      onClick={() =>
        void navigator.clipboard.writeText(text()).then(
          () => setDone('copied'),
          () => setDone('failed'),
        )
      }
      className={`${done === 'failed' ? 'text-danger!' : ''} ${className}`}
    >
      {done === 'copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </IconButton>
  );
}

function CodeBlock({ node, ...props }: ComponentProps<'pre'> & { node?: unknown }) {
  const shown = useRef<HTMLPreElement>(null);
  return (
    <div className="relative my-1">
      <Wide className="rounded bg-surface">
        <pre
          ref={shown}
          {...props}
          className="p-2 pr-8 font-mono text-xs [&_code]:bg-transparent [&_code]:p-0"
        />
      </Wide>
      <CopyButton
        text={() => shown.current?.textContent?.replace(/\n$/, '') ?? ''}
        className="absolute top-1 right-1"
      />
    </div>
  );
}

const MARKDOWN: Components = {
  a: ({ node, href = '', ...props }) => (
    <TextLink inText href={href} {...props} target="_blank" rel="noreferrer" />
  ),
  p: ({ node, ...props }) => <p {...props} className="my-1 first:mt-0 last:mb-0" />,
  ul: ({ node, ...props }) => <ul {...props} className="my-1 list-disc pl-5" />,
  ol: ({ node, ...props }) => <ol {...props} className="my-1 list-decimal pl-5" />,
  h1: ({ node, ...props }) => <p {...props} className="my-1 font-semibold" />,
  h2: ({ node, ...props }) => <p {...props} className="my-1 font-semibold" />,
  h3: ({ node, ...props }) => <p {...props} className="my-1 font-semibold" />,
  h4: ({ node, ...props }) => <p {...props} className="my-1 font-semibold" />,
  blockquote: ({ node, ...props }) => (
    <blockquote {...props} className="my-1 border-l-2 border-line pl-2 text-muted" />
  ),
  code: ({ node, ...props }) => (
    <code {...props} className="rounded bg-surface px-1 font-mono text-[0.85em]" />
  ),
  pre: CodeBlock,
  table: ({ node, ...props }) => (
    <Wide className="my-1">
      <table {...props} className="border-collapse text-xs" />
    </Wide>
  ),
  th: ({ node, ...props }) => (
    <th {...props} className="border border-line px-2 py-1 text-left font-semibold" />
  ),
  td: ({ node, ...props }) => <td {...props} className="border border-line px-2 py-1" />,
  hr: () => <hr className="my-2 border-line" />,
};

const INLINE: Components = { a: MARKDOWN.a, p: ({ node, ...props }) => <span {...props} /> };

const MessageText = memo(function MessageText({
  text,
  inline,
}: {
  text: string;
  inline?: boolean;
}) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={inline ? INLINE : MARKDOWN}>
      {text}
    </Markdown>
  );
});

function Bubble({
  said,
  pinned = false,
  anchor = false,
}: {
  said: Said;
  pinned?: boolean;
  anchor?: boolean;
}) {
  const { t, formatNumber, formatTime } = useI18n();
  const time = said.at && (
    <time dateTime={said.at} className="block text-xs">
      {formatTime(new Date(said.at))}
    </time>
  );
  const lost = said.lost && (
    <span className="block text-xs font-semibold">{t('workspace.state.lost')}</span>
  );
  const faded = said.lost ? 'opacity-60' : '';
  if (said.role === 'harness')
    return (
      <li className={`self-center text-center text-xs text-muted ${faded}`}>
        {lost}
        {t(HARNESS[said.kind]).replace('{text}', said.text)}
      </li>
    );
  if (said.role === 'user' && pinned) return <PinnedBubble said={said} />;
  if (said.role === 'user')
    return (
      <li
        className={`max-w-[85%] self-end rounded-2xl rounded-br-sm bg-accent px-4 py-3 text-sm break-words whitespace-pre-wrap text-on-accent ${faded}`}
      >
        {lost}
        {time && <span className="opacity-80">{time}</span>}
        {said.images ? (
          <span className="flex items-center gap-1 text-xs opacity-80">
            <ImagePlus size={12} aria-hidden />
            {t('workspace.imagesSent').replace('{count}', formatNumber(said.images))}
          </span>
        ) : null}
        {said.text}
      </li>
    );
  return (
    <li
      data-anchor={anchor || undefined}
      className={`max-w-[85%] min-w-0 ponistra-card self-start rounded-bl-sm px-4 py-3 text-sm break-words ${faded}`}
    >
      {lost}
      {time && <span className="text-muted">{time}</span>}
      <MessageText text={said.text} />
      <div className="-mr-1 -mb-1 flex justify-end">
        <CopyButton text={() => said.text} />
      </div>
    </li>
  );
}

/** The latest question held atop the chat as one line, opened in full by a click. */
function PinnedBubble({ said }: { said: Exclude<Said, { role: 'harness' }> }) {
  const { t, formatNumber, formatTime } = useI18n();
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const text = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shown = text.current;
    if (!shown || open) return;
    const measure = () => setLong(shown.scrollHeight > shown.clientHeight + 1);
    measure();
    const watched = new ResizeObserver(measure);
    watched.observe(shown);
    return () => watched.disconnect();
  }, [open, said.text]);
  return (
    <li
      data-pinned
      className={`sticky top-0 z-10 flex max-w-[85%] shrink-0 items-start gap-1 self-end rounded-2xl rounded-br-sm bg-accent py-1 pr-1 pl-3 text-sm text-on-accent shadow-md ${open ? 'max-h-[30%] overflow-y-auto' : ''}`}
    >
      {said.at && (
        <time dateTime={said.at} className="shrink-0 py-0.5 text-xs leading-5 opacity-80">
          {formatTime(new Date(said.at))}
        </time>
      )}
      <div
        ref={text}
        onClick={long && !open ? () => setOpen(true) : undefined}
        className={`min-w-0 flex-1 py-0.5 break-words whitespace-pre-wrap ${open ? '' : 'line-clamp-1'} ${long && !open ? 'cursor-pointer' : ''}`}
      >
        {said.images ? (
          <span className="mr-1.5 inline-flex items-center gap-1 align-middle text-xs opacity-80">
            <ImagePlus size={12} aria-hidden />
            {t('workspace.imagesSent').replace('{count}', formatNumber(said.images))}
          </span>
        ) : null}
        {said.text}
      </div>
      {long && (
        <IconButton
          label={t(open ? 'frame.collapse' : 'frame.expand')}
          place="accent"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="sticky top-0 shrink-0"
        >
          <ChevronDown size={14} aria-hidden className={open ? 'rotate-180' : undefined} />
        </IconButton>
      )}
    </li>
  );
}

const SENDING: Kind[] = [
  'say',
  'answer',
  'consolidate',
  'push',
  'rename',
  'model',
  'open',
  'close',
  'archive',
  'stop',
];

/** The clocks of the backend and the workspace may differ by this much. */
const SKEW = 60_000;

/** Whether the chat has read what the owner said: the transcript shows the same words since, or
    the words were sent before the part of it read here begins. */
const readIn = (command: Command, said: Said[]) => {
  const sent = Date.parse(command.created_at);
  // A lost turn stands among those read by its time, however long before them.
  const first = said.find((each) => each.at !== null && !each.lost)?.at;
  if (first && sent < Date.parse(first)) return true;
  const text = command.text?.trim();
  return said.some(
    (each) =>
      !each.lost &&
      each.role === 'user' &&
      each.text === text &&
      each.at !== null &&
      Date.parse(each.at) >= sent - SKEW,
  );
};

/** One chat as the owner reads it here, with a field whose words its panel sends (D52). */
function Conversation({
  chat,
  commands,
  models,
  onLink,
}: {
  chat: Viewed | null;
  commands: Command[];
  models: Model[];
  onLink: (link: Link) => void;
}) {
  const { t, formatNumber, formatDay } = useI18n();
  const [text, setText] = useState('');
  const pictures = usePictures();
  const sent = useSentOnce();
  const withdrawing = useCommand();
  const id = chat?.id;
  const [loaded, setLoaded] = useState<Older | null>(null);
  const older = loaded?.id === id ? loaded : null;
  const transcript = useQuery({
    queryKey: [...CHATS, id, older?.boundary ?? null],
    queryFn: () =>
      getJson<Transcript>(`/api/workspace/chats/${id}${older ? `?from=${older.boundary}` : ''}`),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: chat?.state === 'working' ? WATCHED : false,
    placeholderData: (previous, query) => (query?.queryKey[2] === id ? previous : undefined),
  });
  // The chat read as kept tells that the list, read before, is of a workspace gone since.
  const away = useContext(Away) !== null;
  const gone = Boolean(transcript.data?.away);
  const client = useQueryClient();
  useEffect(() => {
    if (gone !== away) void client.invalidateQueries({ queryKey: gone ? PROJECTS : CHATS });
  }, [away, client, gone]);
  const reading = useMutation({
    mutationFn: (before: number) =>
      getJson<Transcript>(`/api/workspace/chats/${id}?before=${before}`),
  });
  const list = useRef<HTMLOListElement>(null);
  // `answer` holds the latest answer to the owner in sight until the owner scrolls; `bottom`
  // follows the end; `off` leaves the list where the owner scrolled it.
  const follow = useRef<'answer' | 'bottom' | 'off'>('answer');
  const placedAt = useRef<number | null>(null);
  const ownerSaid = useRef<string | null>(null);
  const heightBefore = useRef<number | null>(null);
  const said = useMemo(
    () => [...(older?.said ?? []), ...(transcript.data?.said ?? [])],
    [older, transcript.data],
  );
  const earlier = older ? older.earlier : (transcript.data?.earlier ?? null);
  // A form opening below the list shrinks it without a scroll: the list is placed again whenever
  // its size or its entries change, or the answer above the form slides out of sight.
  const place = useCallback(() => {
    const shown = list.current;
    if (!shown || follow.current === 'off') return;
    const bottom = shown.scrollHeight - shown.clientHeight;
    const anchor = shown.querySelector<HTMLElement>(':scope > [data-anchor]');
    let target = bottom;
    if (follow.current === 'answer' && anchor) {
      const held = shown.querySelector<HTMLElement>(':scope > [data-pinned]')?.offsetHeight ?? 0;
      const top =
        shown.scrollTop +
        anchor.getBoundingClientRect().top -
        shown.getBoundingClientRect().top -
        held -
        8;
      target = Math.min(bottom, Math.max(0, top));
    }
    placedAt.current = target;
    shown.scrollTop = target;
  }, []);
  useEffect(() => {
    const shown = list.current;
    if (!shown) return;
    const sized = new ResizeObserver(place);
    sized.observe(shown);
    const entries = new MutationObserver(place);
    entries.observe(shown, { childList: true });
    return () => {
      sized.disconnect();
      entries.disconnect();
    };
  }, [id, place]);
  const readEarlier = () => {
    const boundary = older?.boundary ?? transcript.data?.earlier;
    if (earlier === null || boundary == null || !id) return;
    reading.mutate(earlier, {
      onSuccess: (page) => {
        heightBefore.current = list.current?.scrollHeight ?? null;
        setLoaded({
          id,
          said: [...page.said, ...(older?.said ?? [])],
          earlier: page.earlier,
          boundary,
        });
      },
    });
  };
  // What the owner opens scrolls into view below the question pinned atop, its start kept in sight.
  const reveal = (opened: HTMLElement) => {
    const shown = list.current;
    if (!shown) return;
    const held = shown.querySelector<HTMLElement>(':scope > [data-pinned]')?.offsetHeight ?? 0;
    const view = shown.getBoundingClientRect();
    const block = opened.getBoundingClientRect();
    const below = block.bottom - view.bottom;
    if (below <= 0) return;
    shown.scrollTop += Math.max(0, Math.min(below, block.top - view.top - held));
  };
  const { shownSaid, dayLines, pinned, anchor } = useMemo(() => {
    const shownSaid = grouped(said);
    // The day named above an entry whose day differs from the last dated one before it.
    let lastDay: string | null = null;
    const dayLines = shownSaid.map((shown) => {
      const at = dayOf(shown);
      const named = at && formatDay(at);
      if (!named || named === lastDay) return null;
      lastDay = named;
      return named;
    });
    const pinned = shownSaid.findLastIndex(
      (shown) => !shown.tools && shown.said.role === 'user' && !shown.said.lost,
    );
    // The answer to the owner's latest words: the last text of the turn they began, which a turn
    // that another chat's message or a background task began after it does not displace.
    let anchor = -1;
    for (let at = pinned + 1; at < shownSaid.length; at++) {
      const shown = shownSaid[at];
      if (shown.tools) continue;
      if (
        shown.said.role === 'harness' &&
        (shown.said.kind === 'peer' || shown.said.kind === 'task')
      ) {
        if (anchor >= 0) break;
      } else if (shown.said.role === 'assistant') anchor = at;
    }
    return { shownSaid, dayLines, pinned, anchor };
  }, [said, formatDay]);
  const ownerWords = pinned >= 0 && !shownSaid[pinned].tools ? shownSaid[pinned].said : null;
  const ownerKey = `${id} ${ownerWords?.at ?? ''} ${ownerWords?.text ?? ''}`;
  useLayoutEffect(() => {
    const shown = list.current;
    if (!shown) return;
    if (heightBefore.current !== null) {
      shown.scrollTop += shown.scrollHeight - heightBefore.current;
      heightBefore.current = null;
      return;
    }
    if (ownerSaid.current !== ownerKey) {
      ownerSaid.current = ownerKey;
      follow.current = 'answer';
    }
    place();
  }, [said, ownerKey, place]);
  if (!chat) return <p className="text-sm text-muted">{t('workspace.noChat')}</p>;
  const say = (words: string, images: string[] = []) => {
    const saying = words.trim();
    if (!saying || !pictures.ready) return;
    sent.send(
      { kind: 'say', session: chat.id, text: saying, ...(images.length && { images }) },
      {
        onSuccess: () => {
          setText((now) => (now.trim() === saying ? '' : now));
          if (images.length) pictures.clear();
        },
      },
    );
  };
  const lastWords = said.findLast((each) => each.role === 'user' && !each.lost && each.at)?.at;
  const pending = commands
    .filter(
      (command) =>
        command.session === chat.id &&
        SENDING.includes(command.kind) &&
        command.error !== 'cancelled' &&
        (command.kind === 'say'
          ? (command.state !== 'done' && command.state !== 'failed') ||
            ((!lastWords || Date.parse(command.changed_at) + SKEW >= Date.parse(lastWords)) &&
              (command.state === 'failed' || !readIn(command, said)))
          : command.state !== 'done'),
    )
    .reverse();
  const withdraw = (command: Command) =>
    withdrawing.mutate(
      { kind: 'cancel', text: String(command.id) },
      {
        onSuccess: (answer) => {
          if (answer.state === 'done')
            setText((now) => [command.text ?? '', now.trim()].filter(Boolean).join('\n\n'));
        },
      },
    );
  const refused = (command: Command) =>
    withdrawing.variables?.text === String(command.id) && withdrawing.data?.state === 'failed'
      ? withdrawing.data.error
      : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-3">
        <span className="ponistra-symbol">
          <Bot size={20} aria-hidden />
        </span>
        <h2 className="ponistra-section min-w-0 flex-1 truncate text-base">
          {chat.title || transcript.data?.title}
          <span className="ml-2 inline-flex align-middle">
            {chat.compacting ? (
              <Status state="busy" label={t('workspace.state.compacting')} size={14} />
            ) : (
              <Status
                state={STATES[chat.shown].status}
                label={t(STATES[chat.shown].label)}
                icon={STATES[chat.shown].icon}
                size={14}
              />
            )}
          </span>
        </h2>
      </div>
      {(transcript.data?.from || transcript.data?.to) && (
        <div className="flex flex-wrap items-center gap-2">
          {transcript.data.from && (
            <Button tone="mini" onClick={() => onLink(transcript.data!.from!)}>
              <ArrowLeft size={12} aria-hidden />
              {t('workspace.handedFrom').replace('{title}', transcript.data.from.title)}
            </Button>
          )}
          {transcript.data.to && (
            <Button tone="mini" onClick={() => onLink(transcript.data!.to!)}>
              {t('workspace.handedTo').replace('{title}', transcript.data.to.title)}
              <ArrowRight size={12} aria-hidden />
            </Button>
          )}
        </div>
      )}
      {chat.compacting && <Compacting compaction={chat.compacting} />}
      {transcript.isError && (
        <p className="text-sm text-danger">{errorMessage(transcript.error, t)}</p>
      )}
      {reading.isError && <p className="text-sm text-danger">{errorMessage(reading.error, t)}</p>}
      <ol
        ref={list}
        aria-label={chat.title}
        onScroll={(event) => {
          const shown = event.currentTarget;
          if (placedAt.current !== null && Math.abs(shown.scrollTop - placedAt.current) <= 2)
            return;
          placedAt.current = null;
          follow.current =
            shown.scrollTop + shown.clientHeight >= shown.scrollHeight - 8 ? 'bottom' : 'off';
        }}
        className="flex max-h-[60dvh] min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 py-2 md:max-h-none md:min-h-[35%]"
      >
        {earlier !== null && (
          <li className="self-center">
            <Button tone="mini" disabled={reading.isPending} onClick={readEarlier}>
              {t('workspace.earlier')}
            </Button>
          </li>
        )}
        {shownSaid.map((shown, index) => {
          const day = dayLines[index] && (
            <li
              key={`day-${index}`}
              className="my-2 self-center text-xs text-muted first-letter:uppercase"
            >
              {dayLines[index]}
            </li>
          );
          return [
            day,
            shown.tools ? (
              <li
                key={index}
                className={`self-start text-xs text-muted ${shown.said[0].lost ? 'opacity-60' : ''}`}
              >
                {shown.said[0].lost && (
                  <span className="block font-semibold">{t('workspace.state.lost')}</span>
                )}
                <details
                  onToggle={(event) => event.currentTarget.open && reveal(event.currentTarget)}
                >
                  <summary>
                    {t('workspace.tools').replace('{count}', formatNumber(shown.said.length))}
                  </summary>
                  <ul className="mt-1 flex flex-col gap-0.5 font-mono">
                    {shown.said.map((tool, at) => (
                      <li key={at} className="break-all">
                        {tool.text}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ) : (
              <Bubble
                key={index}
                said={shown.said}
                pinned={index === pinned}
                anchor={index === anchor}
              />
            ),
          ];
        })}
        {pending.map((command) =>
          command.kind === 'say' ? (
            <li
              key={command.id}
              className="relative max-w-[85%] self-end rounded-lg border border-dashed border-accent px-3 py-2 pr-8 text-sm break-words whitespace-pre-wrap"
            >
              {command.state !== 'failed' && (
                <IconButton
                  label={t('workspace.withdraw')}
                  className="absolute top-1 right-1"
                  disabled={withdrawing.isPending}
                  onClick={() => withdraw(command)}
                >
                  <X size={14} aria-hidden />
                </IconButton>
              )}
              {command.images > 0 && (
                <span className="flex items-center gap-1 text-xs text-muted">
                  <ImagePlus size={12} aria-hidden />
                  {t('workspace.imagesSent').replace('{count}', formatNumber(command.images))}
                </span>
              )}
              {command.text}
              <span className="mt-1 flex justify-end">
                <Status
                  state={refused(command) ? 'critical' : PROGRESS[command.state].status}
                  icon={
                    refused(command) || command.state === 'failed'
                      ? undefined
                      : command.state === 'done'
                        ? MailCheck
                        : heldBack(command)
                          ? Hourglass
                          : PROGRESS[command.state].icon
                  }
                  label={
                    command.state === 'failed' && command.error
                      ? refusedText(command.error, t)
                      : refused(command)
                        ? codeText(refused(command)!, t)
                        : t(
                            command.state === 'done'
                              ? 'workspace.unread'
                              : heldBack(command)
                                ? 'workspace.held'
                                : PROGRESS[command.state].label,
                          )
                  }
                  size={14}
                />
              </span>
            </li>
          ) : (
            <li key={command.id} className="self-end text-xs text-muted">
              {command.kind === 'answer'
                ? command.text === 'yes' || command.text === 'no'
                  ? t(command.text === 'yes' ? 'workspace.yes' : 'workspace.no')
                  : answered(command.text ?? '')
                : command.kind === 'close' || command.kind === 'archive' || command.kind === 'stop'
                  ? t(`workspace.${command.kind}`)
                  : command.kind === 'rename'
                    ? `${t('tree.rename')}: ${command.text}`
                    : command.kind === 'model'
                      ? `${t('workspace.model')}: ${models.find((model) => model.value === command.text)?.name ?? command.text}`
                      : command.kind === 'effort'
                        ? `${t('workspace.effort')}: ${command.text}`
                        : command.text}{' '}
              <span className="inline-flex align-middle">
                <Status
                  state={PROGRESS[command.state].status}
                  icon={PROGRESS[command.state].icon}
                  label={
                    command.state === 'failed' && command.error
                      ? codeText(command.error, t)
                      : t(PROGRESS[command.state].label)
                  }
                  size={14}
                />
              </span>
            </li>
          ),
        )}
      </ol>
      {chat.state === 'waiting' &&
        (chat.questions?.length ? (
          <Questions
            key={`${chat.id} ${chat.questions[0].question}`}
            session={chat.id}
            questions={chat.questions}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded border border-line p-2">
            {chat.waitingFor && <span className="min-w-0 flex-1 text-sm">{chat.waitingFor}</span>}
            <Answers session={chat.id} />
          </div>
        ))}
      <form
        className="ponistra-card flex flex-col gap-2 p-2"
        onSubmit={(event) => {
          event.preventDefault();
          say(text, pictures.given());
        }}
      >
        <fieldset disabled={chat.state === 'lost'} className="flex min-w-0 flex-col gap-2">
          <TextArea
            aria-label={t('workspace.say')}
            placeholder={t('workspace.say')}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (sends(event)) {
                event.preventDefault();
                say(text, pictures.given());
              }
            }}
            {...picturing(pictures)}
            rows={3}
            className="w-full"
          />
          <Pictures pictures={pictures} />
          <div className="flex flex-wrap items-center gap-2">
            <DictateButton
              onText={(words) =>
                setText((now) => (now.trim() ? `${now.trimEnd()} ${words}` : words))
              }
            />
            <PictureButton pictures={pictures} />
            <div className="flex items-center gap-2 max-sm:order-first max-sm:grid max-sm:w-full max-sm:grid-cols-3 max-sm:gap-1">
              {QUICK.map((quick) => (
                <Button
                  className="justify-center max-sm:px-1"
                  key={quick.text}
                  disabled={sent.isPending}
                  onClick={() => say(quick.text)}
                >
                  {t(quick.label)}
                </Button>
              ))}
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <ModelChoice chat={chat} models={models} />
              <EffortChoice chat={chat} models={models} />
              {AT_WORK.has(chat.state) && (
                <Button
                  disabled={!chat.hosted || sent.isPending}
                  onClick={() => sent.mutate({ kind: 'stop', session: chat.id })}
                >
                  <Square size={16} aria-hidden />
                  <span className="sr-only sm:not-sr-only">{t('workspace.stop')}</span>
                </Button>
              )}
              <Button
                type="submit"
                disabled={sent.isPending || !text.trim() || !pictures.ready}
                tone="primary"
                busy={sent.isPending && t('workspace.send')}
              >
                <Send size={16} aria-hidden />
                <span className="sr-only sm:not-sr-only">{t('workspace.send')}</span>
              </Button>
            </div>
          </div>
        </fieldset>
        {sent.isError && <p className="text-sm text-danger">{errorMessage(sent.error, t)}</p>}
      </form>
    </div>
  );
}

/** The model the chat runs on, which a click changes for its next answer. */
function ModelChoice({ chat, models }: { chat: Viewed; models: Model[] }) {
  const command = useCommand();
  const away = useContext(Away) !== null;
  const own = models.filter((model) => model.engine === chat.engine);
  const current = own.find((model) => model.resolved === chat.model);
  const name = current?.name ?? chat.model;
  if (!name && !own.length) return null;
  return (
    <ModelMenu
      models={own}
      engine={chat.engine}
      value={current?.value ?? ''}
      name={name}
      disabled={command.isPending || away}
      onChange={(model) => command.mutate({ kind: 'model', session: chat.id, text: model.value })}
    />
  );
}

/** The effort the chat thinks at, of those its model offers, which a click changes for its next
    answer; none is shown for a model that offers no choice. */
function RoleEffort({
  label,
  model,
  effort,
  disabled,
  onChange,
}: {
  label: string;
  model: Model;
  effort: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  if (!model.efforts?.length) return null;
  return (
    <label className="inline-flex items-center gap-1">
      <Brain size={14} aria-hidden />
      <Select
        aria-label={label}
        disabled={disabled}
        density="compact"
        value={effort}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('workspace.effort.own')}</option>
        {model.efforts.map((item) => (
          <option value={item.value} key={item.value}>
            {item.name}
          </option>
        ))}
      </Select>
    </label>
  );
}

function EffortChoice({ chat, models }: { chat: Viewed; models: Model[] }) {
  const { t } = useI18n();
  const command = useCommand();
  const away = useContext(Away) !== null;
  const own = models.filter((model) => model.engine === chat.engine);
  const current =
    own.find((model) => model.resolved === chat.model) ?? own.find((model) => model.standard);
  const efforts = current?.efforts ?? [];
  if (!efforts.length) return null;
  const value = chat.effort ?? '';
  const name = efforts.find((effort) => effort.value === value)?.name ?? t('workspace.effort.own');
  return (
    <Menu
      trigger={
        <Button
          disabled={command.isPending || away}
          aria-label={`${t('workspace.effort')}: ${name}`}
          tone="mini"
        >
          {name}
          <ChevronDown size={12} aria-hidden />
        </Button>
      }
    >
      <MenuChoices
        value={value}
        choices={efforts.map((effort) => ({ value: effort.value, label: effort.name }))}
        onChange={(next) => command.mutate({ kind: 'effort', session: chat.id, text: next })}
      />
    </Menu>
  );
}

/** The models a chat may run on, behind the name of the one it runs or starts on; a new chat's
    by engine once more than one engine is signed in. */
function ModelMenu({
  models,
  engines = [],
  engine,
  value,
  name,
  label,
  extra,
  disabled,
  onChange,
}: {
  models: Model[];
  engines?: Engine[];
  engine: string;
  value: string;
  name: string | null;
  label?: string;
  extra?: ReactNode;
  disabled: boolean;
  onChange: (model: Model) => void;
}) {
  const { t } = useI18n();
  const offered = offeredOf(engines, models);
  const choices = (of: string) => (
    <MenuChoices
      value={of === engine ? value : ''}
      choices={models
        .filter((model) => model.engine === of)
        .map((model) => ({ value: model.value, label: model.name }))}
      onChange={(next) => {
        const found = models.find((model) => model.engine === of && model.value === next);
        if (found) onChange(found);
      }}
    />
  );
  return (
    <Menu
      trigger={
        <Button
          disabled={!models.length || disabled}
          aria-label={`${label ?? t('workspace.model')}: ${name ?? '–'}`}
          tone="mini"
        >
          {label && <span className="text-muted">{label}</span>}
          {name ?? '–'}
          <ChevronDown size={12} aria-hidden />
        </Button>
      }
    >
      {extra}
      {offered.length > 1
        ? offered.map((each) => (
            <MenuSub key={each.name} icon={Bot} label={each.title}>
              {choices(each.name)}
            </MenuSub>
          ))
        : choices(offered[0]?.name ?? engine)}
    </Menu>
  );
}

/** The engines signed in that offer models, by which a chat's models are grouped. */
function offeredOf(engines: Engine[], models: Model[]): Engine[] {
  return engines.filter(
    (each) => each.signedIn && models.some((model) => model.engine === each.name),
  );
}

/** The models a chat may go on in, grouped as a new chat's menu groups them. */
function ModelItems({
  models,
  engines,
  onSelect,
}: {
  models: Model[];
  engines: Engine[];
  onSelect: (model: Model) => void;
}) {
  const offered = offeredOf(engines, models);
  const items = (of: string) =>
    models
      .filter((model) => model.engine === of)
      .map((model) => (
        <MenuItem
          key={model.value}
          icon={Bot}
          label={model.name}
          onSelect={() => onSelect(model)}
        />
      ));
  return offered.length > 1 ? (
    offered.map((each) => (
      <MenuSub key={each.name} icon={Bot} label={each.title}>
        {items(each.name)}
      </MenuSub>
    ))
  ) : (
    <>{items(offered[0]?.name ?? STANDARD)}</>
  );
}

/** The chats that wait on their owner, answered here; nothing while none waits. */
function Waiting({ known, onChoose }: { known: Map<string, Known>; onChoose: Choose }) {
  const { t, formatNumber } = useI18n();
  const waiting = [...known.values()].filter((chat) => chat.state === 'waiting');
  if (!waiting.length) return null;
  return (
    <section aria-label={t('workspace.waitingForYou')}>
      <h2 className="text-base font-semibold text-danger">{t('workspace.waitingForYou')}</h2>
      <ul className="mt-1 flex flex-col gap-2">
        {waiting.map((chat) => (
          <li key={chat.id} className="rounded border border-line p-2">
            <LinkButton
              inText
              onClick={() => onChoose(chat.id)}
              className="block w-full truncate text-sm font-medium"
            >
              {chat.title}
              <span className="ml-2 text-xs font-normal text-muted">
                {titled(chat.project) ?? t('workspace.general')}
              </span>
            </LinkButton>
            {chat.questions?.length ? (
              <LinkButton
                inText
                onClick={() => onChoose(chat.id)}
                className="mt-1 block text-sm text-danger!"
              >
                {t('workspace.questions').replace('{count}', formatNumber(chat.questions.length))}
              </LinkButton>
            ) : (
              <>
                {chat.waitingFor && <p className="mt-1 text-sm">{chat.waitingFor}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Answers session={chat.id} />
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every chat the page lists, a round's members first, each with its project and round. */
function knownOf(projects: Project[]): Map<string, Known> {
  const known = new Map<string, Known>();
  for (const project of projects) {
    for (const round of project.rounds) {
      for (const member of [round.coordinator, ...round.chats]) {
        if (!member.id || known.has(member.id)) continue;
        known.set(member.id, {
          id: member.id,
          title: member.title,
          project,
          state: member.state,
          shown: member.shown,
          cut: member.cut,
          compacting: member.compacting ?? null,
          hosted: member.hosted,
          waitingFor: member.waitingFor,
          questions: member.questions ?? null,
          model: member.model ?? null,
          effort: member.effort ?? null,
          engine: member.engine ?? STANDARD,
        });
      }
    }
    for (const chat of project.chats) {
      if (known.has(chat.id)) continue;
      known.set(chat.id, {
        id: chat.id,
        title: chat.title,
        project,
        state: chat.state,
        shown: shownOf(chat),
        cut: chat.cut,
        compacting: chat.compacting ?? null,
        hosted: chat.hosted,
        waitingFor: chat.waitingFor,
        questions: chat.questions ?? null,
        model: chat.model,
        effort: chat.effort ?? null,
        engine: chat.engine ?? STANDARD,
      });
    }
  }
  return known;
}

/** The projects their owner put under Others, folded at the bottom of the list. */
function Others({
  projects,
  chosen,
  onChoose,
  onTerminal,
  onFiles,
  starting,
  onStart,
}: {
  projects: Project[];
  chosen: string | null;
  onChoose: Choose;
  onTerminal: (folder: string, name: string) => void;
  onFiles: (folder: string) => void;
  starting: Starting | null;
  onStart: (starting: Starting) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [open, setOpen] = useState(false);
  if (!projects.length) return null;
  return (
    <section aria-label={t('workspace.others')} className="flex flex-col gap-6">
      <h2 className="text-sm font-semibold text-muted">
        <Unfold open={open} onToggle={() => setOpen(!open)} className="flex items-center gap-1">
          {t('workspace.others')}
          <span className="text-xs font-normal">{formatNumber(projects.length)}</span>
        </Unfold>
      </h2>
      {open &&
        projects.map((project) => (
          <ProjectSection
            key={project.path}
            project={project}
            chosen={chosen}
            onChoose={onChoose}
            onTerminal={onTerminal}
            onFiles={onFiles}
            starting={starting}
            onStart={onStart}
          />
        ))}
    </section>
  );
}

/** The coordinator of the latest round, the chat the page shows until the owner picks another. */
function latest(projects: Project[]): string | null {
  const rounds = projects
    .flatMap((project) => project.rounds)
    .filter((round) => round.coordinator.id)
    .sort((one, other) => (other.created ?? '').localeCompare(one.created ?? ''));
  return rounds[0]?.coordinator.id ?? null;
}

type Tab = 'overview' | 'chat' | 'memory' | 'hours' | 'spend' | 'terminal';

type View = Tab | 'start';

/** A new chat or round asked for in a project's line, written in the page's place. */
interface Starting {
  folder: string;
  name: string;
  round: boolean;
  prompt?: string;
}

const LINKED = ['memory', 'hours', 'spend'] as const;

interface Opened {
  folder: string;
  name: string;
}

interface KeptPage {
  view: View;
  picked: string | null;
  terminal: Opened | null;
}

// The page takes a new release by reloading itself while the owner is away (release.ts), so it
// keeps what was open in this tab to come back to it.
const KEPT_PAGE = 'ponistra.projects';

function keptPage(): KeptPage {
  const kept = JSON.parse(sessionStorage.getItem(KEPT_PAGE) ?? 'null') as KeptPage | null;
  if (!kept) return { view: 'overview', picked: null, terminal: null };
  const view =
    kept.view === 'start' || (kept.view === 'terminal' && !kept.terminal) ? 'overview' : kept.view;
  return { ...kept, view };
}

function keepPage(kept: KeptPage): void {
  sessionStorage.setItem(KEPT_PAGE, JSON.stringify(kept));
}

/** The views a phone keeps in a menu beside the overview and the conversation. */
const TUCKED = new Set<Tab>(['terminal', 'memory', 'hours', 'spend']);

const VIEW_ICONS: Record<Tab, LucideIcon> = {
  overview: ClipboardList,
  chat: MessageSquarePlus,
  terminal: SquareTerminal,
  memory: Brain,
  hours: Clock,
  spend: Gauge,
};

const VIEWS: Record<Tab, MessageKey> = {
  overview: 'workspace.view.overview',
  chat: 'workspace.view.chat',
  terminal: 'workspace.view.terminal',
  memory: 'workspace.view.memory',
  hours: 'workspace.view.hours',
  spend: 'workspace.view.spend',
};

function Tucked({ tab }: { tab: Tab }) {
  const { t } = useI18n();
  const Icon = VIEW_ICONS[tab];
  return (
    <>
      <Icon size={16} aria-hidden />
      <span className="sr-only">{t(VIEWS[tab])}</span>
    </>
  );
}

const TerminalPanel = lazily(() => import('./Terminal'), 'TerminalPanel');

function Pult({
  projects,
  roundWorkers = false,
  roundFavorites = false,
  restart,
  models,
  defaults,
  engines,
  hidden,
  accounts,
  host,
  away,
  beside = false,
}: {
  projects: Project[];
  roundWorkers?: boolean;
  roundFavorites?: boolean;
  restart: Restart | null;
  models: Model[];
  defaults: Defaults;
  engines: Engine[];
  hidden: string[];
  accounts: Account[];
  host: Host | null;
  away: string | null;
  beside?: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const when = useWhen();
  const wide = useWide();
  const navigate = useNavigate();
  const [folders, setFolders, foldersStyle] = useWidth(FOLDERS);
  const queryClient = useQueryClient();
  const measured = useMutation({
    mutationFn: () => read(true),
    onSuccess: (data) => queryClient.setQueryData(['workspace', 'projects'], data),
  });
  const pinned = useMutation({
    mutationFn: (asked: { key: string; off: boolean }) =>
      postJson<void>('/api/workspace/account', asked),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['workspace'] }),
  });
  const moving = useMutation({ mutationFn: toNextScreen });
  const reread = useMutation({
    mutationFn: () => read(),
    onSuccess: (data) => queryClient.setQueryData(['workspace', 'projects'], data),
  });
  const arrived = useLocation().state as { blocked?: boolean } | null;
  const [blocked, setBlocked] = useState(Boolean(arrived?.blocked));
  const names = useMemo(
    () =>
      new Map(
        projects.flatMap((project) => {
          const name = titled(project);
          return name === null ? [] : [[project.path, name] as const];
        }),
      ),
    [projects],
  );
  const named = (project: string) => {
    if (!project) return t('workspace.general');
    const found = projects.find((each) => each.name === project);
    return found ? (titled(found) ?? project) : project.charAt(0).toUpperCase() + project.slice(1);
  };
  const commands = useCommands();
  const [asked, setAsked] = useSearchParams();
  const askedView = LINKED.find((each) => each === asked.get('view')) ?? null;
  const [kept] = useState(keptPage);
  const [view, setView] = useState<View>(askedView ?? kept.view);
  const [viewSeen, setViewSeen] = useState(askedView);
  if (viewSeen !== askedView) {
    setViewSeen(askedView);
    if (askedView) setView(askedView);
  }
  const [picked, setPicked] = useState<string | null>(kept.picked);
  const [terminal, setTerminal] = useState<Opened | null>(kept.terminal);
  useEffect(() => keepPage({ view, picked, terminal }), [view, picked, terminal]);
  const [starting, setStarting] = useState<Starting | null>(null);
  // The board's agent asks for a new chat with its task written in (useStartChat); the ask is
  // taken off the address, or every reload would ask again.
  const startAsked = Boolean(asked.get(FOLDER)) && asked.get(PROMPT) !== null;
  const [askedSeen, setAskedSeen] = useState<URLSearchParams | null>(null);
  if (askedSeen !== asked) {
    setAskedSeen(asked);
    const askedChat = asked.get('chat');
    if (askedChat) {
      setPicked(askedChat);
      setView('chat');
    }
    const folder = asked.get(FOLDER);
    const prompt = asked.get(PROMPT);
    if (folder && prompt !== null) {
      const project = projects.find((each) => each.path === folder);
      setStarting({
        folder,
        name: project ? named(project.name ?? '') : (folder.split('/').findLast(Boolean) ?? folder),
        round: false,
        prompt,
      });
      setView('start');
    }
  }
  useEffect(() => {
    if (!startAsked) return;
    setAsked(
      (now) => {
        now.delete(FOLDER);
        now.delete(PROMPT);
        return now;
      },
      { replace: true },
    );
  }, [startAsked, setAsked]);
  // Wide, the list stands beside the page, which shows the chat in its place.
  const shown = wide && view === 'overview' ? 'chat' : view;
  useHeldRelease(shown === 'terminal');
  const known = knownOf(projects);
  const [past, setPast] = useState<Link | null>(null);
  const offered = useMemo(() => ({ models, engines }), [models, engines]);
  const chosen: Viewed | null =
    known.get(picked ?? latest(projects) ?? '') ??
    (past && past.id === picked ? pastOf(past) : null);
  // The terminal is the open chat's project's; a project's shell outlives the panel (Terminal.tsx).
  const chatProject = chosen ? (known.get(chosen.id)?.project ?? null) : null;
  const chatFolder = chatProject?.path ?? null;
  const chatProjectName = chatProject ? named(chatProject.name ?? '') : '';
  const [chatSeen, setChatSeen] = useState<readonly [string | null, string] | null>(null);
  if (chatSeen?.[0] !== chatFolder || chatSeen[1] !== chatProjectName) {
    setChatSeen([chatFolder, chatProjectName]);
    if (chatFolder !== null && terminal && terminal.folder !== chatFolder)
      setTerminal({ folder: chatFolder, name: chatProjectName });
  }
  const waiting = [...known.values()].filter((chat) => chat.state === 'waiting').length;
  const listed = commands.data?.commands ?? [];
  const proposals = useMemoryWaiting();
  const choose = (session: string) => {
    setPicked(session);
    setView('chat');
  };
  const openTerminal = (folder: string, name: string) => {
    setTerminal({ folder, name });
    setView('terminal');
  };
  const start = (asked: Starting) => {
    setStarting(asked);
    setView('start');
  };
  const closeStart = () => {
    setStarting(null);
    setView(wide ? 'chat' : 'overview');
  };
  const begun = shown === 'start' ? starting : null;
  const closeTerminal = () => {
    setTerminal(null);
    setView((now) => (now === 'terminal' ? (wide ? 'chat' : 'overview') : now));
  };
  const openFiles = (folder: string) => {
    const href = filesHref(`workspace:${folder}`);
    if (beside) window.open(href, '_blank', 'noopener');
    else void navigate(href);
  };
  const [choosingIn, setChoosingIn] = useState<string | null>(null);
  const choosing = useMemo(
    () => [choosingIn, setChoosingIn] as [string | null, (folder: string) => void],
    [choosingIn],
  );
  const openRounds = projects.flatMap((project) =>
    project.rounds.map((round) => ({
      id: round.id,
      title: `${named(project.name ?? '')} · ${round.coordinator.title}`,
    })),
  );
  const list = (
    <Choosing value={choosing}>
      <OpenRounds value={openRounds}>
        <Offered value={offered}>
          <div className="flex min-w-0 flex-col gap-5">
            <div className="ponistra-card flex flex-col gap-4 p-3">
              <Machine host={host} onMeasure={() => reread.mutate()} measuring={reread.isPending} />
              {shownLimits(engines, hidden).map((engine) =>
                engine.name === STANDARD && accounts.length > 0 ? (
                  <AccountLimits
                    key={engine.name}
                    accounts={accounts}
                    heading={engine.vendor}
                    onChoose={(asked) => pinned.mutate(asked)}
                    choosing={pinned.isPending}
                    onMeasure={() => measured.mutate()}
                    measuring={measured.isPending}
                  />
                ) : (
                  <Limits
                    key={engine.name}
                    usage={engine.usage}
                    heading={engine.vendor}
                    onMeasure={() => measured.mutate()}
                    measuring={measured.isPending}
                  />
                ),
              )}
              {pinned.isError && (
                <p className="text-xs text-danger">{errorMessage(pinned.error, t)}</p>
              )}
            </div>
            <Waiting known={known} onChoose={choose} />
            {projects
              .filter((project) => !project.aside)
              .map((project) => (
                <ProjectSection
                  key={project.path}
                  project={project}
                  chosen={chosen?.id ?? null}
                  onChoose={choose}
                  onTerminal={openTerminal}
                  onFiles={openFiles}
                  starting={begun}
                  onStart={start}
                />
              ))}
            <Others
              projects={projects.filter((project) => project.aside)}
              chosen={chosen?.id ?? null}
              onChoose={choose}
              onTerminal={openTerminal}
              onFiles={openFiles}
              starting={begun}
              onStart={start}
            />
          </div>
        </Offered>
      </OpenRounds>
    </Choosing>
  );
  const views = (Object.keys(VIEWS) as Tab[]).filter(
    (each) => (!wide || each !== 'overview') && (terminal || each !== 'terminal'),
  );
  const tucked = views.find((each) => TUCKED.has(each) && each === shown);
  const counted = (each: Tab) => {
    const count = each === 'overview' ? waiting : each === 'memory' ? proposals : 0;
    return count > 0 ? formatNumber(count) : undefined;
  };
  const switcher = (
    <div className={`flex min-w-0 items-center gap-1 ${wide ? 'mb-3' : ''}`}>
      <Segmented
        label={t('rail.projects')}
        value={shown}
        options={views
          .filter((each) => wide || !TUCKED.has(each))
          .map((each) => [each, t(VIEWS[each]), { icon: VIEW_ICONS[each], count: counted(each) }])}
        onChange={setView}
        iconsOnly={!wide}
        className={wide ? 'min-w-0 flex-wrap' : 'min-w-0'}
      />
      {!wide && (
        <Menu
          trigger={
            <Button aria-pressed={!!tucked} className={`ml-auto ${tucked ? 'bg-selected' : ''}`}>
              {tucked ? (
                <>
                  <Tucked tab={tucked} />
                  <ChevronDown size={14} aria-hidden />
                </>
              ) : (
                <>
                  <Ellipsis size={16} aria-hidden />
                  <span className="sr-only">{t('workspace.view.more')}</span>
                </>
              )}
              {shown !== 'memory' && proposals > 0 && (
                <span className="text-xs text-muted tabular-nums">{counted('memory')}</span>
              )}
            </Button>
          }
        >
          {views
            .filter((each) => TUCKED.has(each))
            .map((each) => (
              <MenuItem
                key={each}
                icon={VIEW_ICONS[each]}
                label={
                  each === 'memory' && proposals > 0
                    ? `${t(VIEWS[each])} (${formatNumber(proposals)})`
                    : t(VIEWS[each])
                }
                checked={shown === each}
                onSelect={() => setView(each)}
              />
            ))}
        </Menu>
      )}
    </div>
  );
  const page = (
    <div className={`flex flex-col ${wide ? 'h-full' : ''}`}>
      {wide && switcher}
      {(commands.isError || measured.isError) && (
        <p className="mb-2 text-sm text-danger">
          {errorMessage((commands.error ?? measured.error) as Error, t)}
        </p>
      )}
      {away && (
        <p role="status" className="mb-2 text-sm text-danger">
          {t('workspace.away').replace('{when}', when(away))}
        </p>
      )}
      {blocked && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {t('workspace.beside.blocked')}
        </p>
      )}
      {terminal && (
        <div className={shown === 'terminal' ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden'}>
          <Suspense fallback={<Loading />}>
            <TerminalPanel
              key={terminal.folder}
              folder={terminal.folder}
              name={terminal.name}
              onClose={closeTerminal}
            />
          </Suspense>
        </div>
      )}
      {shown === 'terminal' ? null : shown === 'memory' ? (
        <Memory names={names} />
      ) : shown === 'hours' ? (
        <Hours named={named} />
      ) : shown === 'spend' ? (
        <Spend named={named} />
      ) : begun ? (
        <NewChat
          key={`${begun.folder} ${begun.round} ${begun.prompt ?? ''}`}
          folder={begun.folder}
          name={begun.name}
          round={begun.round}
          roundWorkers={roundWorkers}
          roundFavorites={roundFavorites}
          prompt={begun.prompt}
          models={models}
          defaults={defaults}
          engines={engines}
          onStarted={(session) => {
            setStarting(null);
            choose(session);
          }}
          onClose={closeStart}
        />
      ) : shown === 'chat' ? (
        <section
          aria-label={t('workspace.view.chat')}
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <Conversation
            chat={chosen}
            commands={listed}
            models={models}
            onLink={(link) => {
              setPast(link);
              choose(link.id);
            }}
          />
        </section>
      ) : (
        list
      )}
    </div>
  );
  return (
    <Away value={away}>
      {beside ? (
        <div className="flex h-dvh flex-col bg-surface text-ink">
          <header className="flex items-center gap-2 border-b border-line px-4 py-2">
            <h1 className="flex-1 truncate text-base font-semibold">{t('rail.projects')}</h1>
            {!wide && switcher}
            {hasScreens() && (
              <Button onClick={() => moving.mutate()} title={t('meeting.nextScreen')}>
                <Monitor size={16} aria-hidden />
                <span className="sr-only sm:not-sr-only">{t('meeting.nextScreen')}</span>
              </Button>
            )}
            {restart && <RestartButton restart={restart} named={named} onChoose={choose} />}
          </header>
          {moving.error && (
            <p role="alert" className="bg-panel px-4 py-1 text-sm text-danger">
              {errorMessage(moving.error, t)}
            </p>
          )}
          <div className="flex min-h-0 flex-1 p-4">
            {wide && (
              <>
                <aside
                  style={foldersStyle}
                  className="w-(--folders) max-w-[30%] shrink-0 overflow-y-auto"
                >
                  {list}
                </aside>
                <Splitter
                  column={FOLDERS}
                  width={folders}
                  onWidth={setFolders}
                  className={`mx-1 flex ${SIDE_SEPARATOR}`}
                />
              </>
            )}
            <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{page}</main>
          </div>
        </div>
      ) : (
        <Frame
          title={t('rail.projects')}
          folders={false}
          actions={
            <>
              {!wide && switcher}
              {restart && <RestartButton restart={restart} named={named} onChoose={choose} />}
              {matchMedia('(pointer: fine)').matches && (
                <IconButton label={t('workspace.beside')} onClick={() => setBlocked(!setAside())}>
                  <PictureInPicture2 size={16} aria-hidden />
                </IconButton>
              )}
            </>
          }
          side={wide ? list : undefined}
        >
          {page}
        </Frame>
      )}
    </Away>
  );
}

/** The checks and releases running in the workspace, which no restart may cut. */
function scriptsOf(restart: Restart, t: (key: MessageKey) => string): string[] {
  return restart.scripts.map(
    (script) =>
      `${t(script.script === 'release' ? 'workspace.release' : 'workspace.check')}${
        script.project ? ` (${script.project})` : ''
      }`,
  );
}

function RestartButton({
  restart,
  named,
  onChoose,
}: {
  restart: Restart;
  named: (project: string) => string;
  onChoose: (session: string) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [asking, setAsking] = useState(false);
  const restarted = useCommand();
  const scripts = scriptsOf(restart, t);
  const failed = restarted.data?.state === 'failed' ? restarted.data.error : null;
  const going =
    restarted.data?.kind === 'restart' &&
    restarted.data.state !== 'failed' &&
    restarted.data.state !== 'waiting';
  const pending = restart.pending;
  const ask = (text?: 'finish' | 'force') =>
    restarted.mutate(text ? { kind: 'restart', text } : { kind: 'restart' }, {
      onSettled: () => setAsking(false),
    });
  const cancel = () =>
    pending &&
    restarted.mutate(
      { kind: 'cancel', text: String(pending.id) },
      { onSettled: () => setAsking(false) },
    );
  const quiet = !restart.working.length && !scripts.length && !pending;
  return (
    <>
      <Button disabled={restarted.isPending || going} onClick={() => setAsking(true)}>
        <RotateCw size={16} aria-hidden />
        <span className="sr-only sm:not-sr-only">
          {t(
            going
              ? 'workspace.restarting'
              : pending
                ? 'workspace.restartWaiting'
                : 'workspace.restart',
          )}
        </span>
      </Button>
      {restarted.isError && (
        <span className="text-sm text-danger">{errorMessage(restarted.error, t)}</span>
      )}
      {failed && <span className="text-sm text-danger">{codeText(failed, t)}</span>}
      {asking && quiet && (
        <ConfirmDialog
          heading={t('workspace.restartTitle')}
          confirmLabel={t('workspace.restart')}
          onConfirm={() => ask()}
          onClose={() => setAsking(false)}
        >
          {t('workspace.restartBody').replace('{count}', formatNumber(restart.sessions))}
        </ConfirmDialog>
      )}
      {asking && !quiet && (
        <Modal heading={t('workspace.restartTitle')} onClose={() => setAsking(false)}>
          {restart.working.length > 0 && (
            <>
              <p className="text-sm">
                {t(pending ? 'workspace.restartPending' : 'workspace.restartBusy')}
              </p>
              <ul className="flex flex-col gap-1 text-sm">
                {restart.working.map((session) => (
                  <li key={session.id}>
                    <OptionButton
                      onClick={() => {
                        setAsking(false);
                        onChoose(session.id);
                      }}
                      className="items-baseline"
                    >
                      <span className="min-w-0 truncate">
                        {session.title ?? session.name ?? session.id}
                      </span>
                      <span className="max-w-[40%] truncate text-muted">
                        {session.project === null ? session.folder : named(session.project)}
                      </span>
                      <Status
                        state={STATES[session.state].status}
                        label={t(STATES[session.state].label)}
                        icon={STATES[session.state].icon}
                        size={14}
                      />
                    </OptionButton>
                  </li>
                ))}
              </ul>
            </>
          )}
          {scripts.length > 0 && (
            <>
              <p className="text-sm">{t('workspace.restartScripts')}</p>
              <ul className="flex flex-col gap-1 px-1 text-sm">
                {scripts.map((script) => (
                  <li key={script}>{script}</li>
                ))}
              </ul>
            </>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Cancel />
            {pending ? (
              <Button onClick={cancel}>{t('workspace.restartCancel')}</Button>
            ) : (
              <Button disabled={scripts.length > 0} onClick={() => ask('finish')} tone="primary">
                {t('workspace.restartFinish')}
              </Button>
            )}
            <Button disabled={scripts.length > 0} onClick={() => ask('force')} tone="danger">
              {t('workspace.restartForce')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** A chat of a round as an older workspace image lists it, which knows no reports. */
function reported(member: Member): Member {
  return { ...member, report: member.report ?? null, shown: member.shown ?? shownOf(member) };
}

/** The workspace's answer with what an older workspace image leaves out made empty. */
function listed(given: Listed): Listed {
  return {
    restart: given.restart ?? null,
    roundWorkers: given.roundWorkers === true,
    roundFavorites: given.roundFavorites === true,
    models: given.models ?? [],
    defaults: given.defaults ?? { chat: null, coordinator: null },
    engines: given.engines ?? [],
    hidden: given.hidden ?? [],
    accounts: given.accounts ?? [],
    host: given.host ?? null,
    away: given.away ?? null,
    projects: given.projects.map((project) => ({
      ...project,
      gate: project.gate ?? null,
      plan: project.plan ?? null,
      rounds: (project.rounds ?? []).map((round) => ({
        ...round,
        auto: round.auto ?? true,
        finished: round.finished ?? false,
        coordinator: reported(round.coordinator),
        chats: round.chats.map(reported),
      })),
      chats: (project.chats ?? []).map((chat) => ({
        ...chat,
        state: chat.state ?? (chat.open ? 'idle' : 'closed'),
        waitingFor: chat.waitingFor ?? null,
        context: chat.context ?? null,
        model: chat.model ?? null,
        effort: chat.effort ?? null,
        changes: chat.changes ?? null,
      })),
    })),
  };
}

/** The projects as the workspace lists them; measured, after it measures the plan's limits. */
function read(measured = false): Promise<Listed> {
  return getJson<Listed>(`/api/workspace/projects${measured ? '?measured' : ''}`).then(listed);
}

function useProjects() {
  return useQuery({
    queryKey: PROJECTS,
    queryFn: () => read(),
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => (query.state.data?.away ? WATCHED : false),
    staleTime: 0,
  });
}

/** The Projects page alone in a window beside the app, without the app's shell. */
export function WorkspaceBeside() {
  useFollowed();
  useTitle(useI18n().t('rail.projects'));
  const query = useProjects();
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} />;
  return <Pult {...query.data} beside />;
}

export function WorkspacePage() {
  const query = useProjects();
  return <Loaded query={query}>{(listed) => <Pult {...listed} />}</Loaded>;
}
