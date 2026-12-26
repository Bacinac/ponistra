import { useDesktop } from './desktop';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { postJson } from './api';
import { useI18n } from './i18n';
import { errorMessage, nodeHref, type TreeNode } from './tree';
import { loose, useUploads } from './upload';
import { Button, TabLinks } from './controls';
import {
  CHANNEL,
  forgetOpener,
  forTheServer,
  handing,
  isLeaving,
  LEAD,
  LEADING,
  led,
  ledTo,
  OPENED,
  openedSignedOut,
  opener,
  sendClosed,
  told,
  useLaunches,
  windowFor,
  type Launch,
  type Handing,
} from './launchData';

/** Opens each file a launch brings in a window of its own, where it is read alone. A browser
 * that refuses a window the user did not click for keeps the file here, with a button that
 * opens it. */
function useOpening(): [(files: File[]) => void, ReactNode] {
  const { t } = useI18n();
  const [held, setHeld] = useState<{ key: string; name: string }[]>([]);
  useEffect(() => {
    const channel = new BroadcastChannel(OPENED);
    channel.onmessage = ({ data }: MessageEvent<Handing>) => {
      if ('want' in data) {
        const file = handing.get(data.want);
        if (file) channel.postMessage({ key: data.want, file } satisfies Handing);
      } else if ('took' in data) handing.delete(data.took);
    };
    return () => channel.close();
  }, []);
  const open = (files: File[]) => {
    for (const file of files) {
      const key = crypto.randomUUID();
      handing.set(key, file);
      if (!windowFor(key)) setHeld((now) => [...now, { key, name: file.name }]);
    }
  };
  const rows = held.length > 0 && (
    <div role="group" aria-label={t('launch.held')} className="flex flex-col gap-2">
      {held.map(({ key, name }) => (
        <div key={key} className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate">{name}</p>
          <Button
            onClick={() => {
              if (windowFor(key)) setHeld((now) => now.filter((each) => each.key !== key));
            }}
          >
            {t('launch.window')}
          </Button>
        </div>
      ))}
    </div>
  );
  return [open, rows];
}

function LaunchBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="fixed right-4 bottom-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink shadow-lg empty:hidden"
    >
      {children}
    </div>
  );
}

/** The window a file opened from the computer is read in: it takes the file from the window
 * that opened it and places it in no folder, then shows it. */
export function OpenedPage() {
  const { t } = useI18n();
  const { key } = useParams();
  const navigate = useNavigate();
  const uploads = useUploads();
  const [name, setName] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const take = useEffectEvent((file: File) => {
    setName(file.name);
    uploads.start(
      loose([file]),
      null,
      (placed) => {
        if (placed[0]) void navigate(nodeHref(placed[0]), { replace: true });
      },
      true,
    );
  });
  useEffect(() => {
    if (!key) return;
    const channel = new BroadcastChannel(OPENED);
    // The window that opened this one answers at once while it is open; one closed meanwhile,
    // or reloaded, no longer holds the file.
    const gone = setTimeout(() => setLost(true), 10_000);
    channel.onmessage = ({ data }: MessageEvent<Handing>) => {
      if (!('key' in data) || data.key !== key) return;
      clearTimeout(gone);
      channel.postMessage({ took: key } satisfies Handing);
      channel.close();
      take(data.file);
    };
    channel.postMessage({ want: key } satisfies Handing);
    return () => {
      clearTimeout(gone);
      channel.close();
    };
  }, [key]);
  const failed = uploads.failed[0]?.error ?? uploads.error;
  if (failed) return <p className="text-sm text-danger">{errorMessage(failed, t)}</p>;
  if (lost && !name) return <p className="text-sm text-muted">{t('launch.lost')}</p>;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {name && <p className="font-medium">{name}</p>}
      <p className="text-muted">{t('launch.receiving')}</p>
    </div>
  );
}

/** Any other place of the app a window reading a file alone is led to, from its menus or a link,
 * opens in the main window, or in a new one while none is open; the file stays in sight. */
export function ToMain() {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current) return;
    handed.current = true;
    const to = pathname + search + hash;
    void led().then((leading) => {
      if (!leading) return void window.open(to, '_blank');
      told({ target: window.location.origin + to, files: [] });
      window.opener?.focus();
    });
    if ((window.history.state as { idx?: number } | null)?.idx) void navigate(-1);
    else window.close();
  }, [navigate, pathname, search, hash]);
  return null;
}

/** The main window's part: it opens what a launch asks, each file opened from the computer in a
 * window of its own, and takes what a launch into another window of the app hands it. */
export function Launches() {
  const desktop = useDesktop();
  const navigate = useNavigate();
  const [open, held] = useOpening();
  function opened({ target, files }: Launch) {
    if (files.length > 0) return open(files);
    const to = ledTo(target, location.pathname + location.search + location.hash, desktop);
    if (!to) return;
    if (forTheServer(to)) location.assign(to);
    else void navigate(to);
  }
  useLaunches(opened);
  const forwarded = useEffectEvent(opened);
  useEffect(() => {
    if (desktop && desktop !== 'main') return;
    const leading = new AbortController();
    navigator.locks
      .request(
        LEAD,
        { signal: leading.signal },
        () =>
          new Promise<void>((released) => {
            const channel = new BroadcastChannel(CHANNEL);
            channel.onmessage = ({ data }: MessageEvent<Launch | typeof LEADING>) => {
              if (data !== LEADING) forwarded(data);
            };
            told(LEADING);
            leading.signal.addEventListener('abort', () => {
              channel.close();
              released();
            });
          }),
      )
      .catch((error: unknown) => {
        if (!leading.signal.aborted) throw error;
      });
    return () => leading.abort();
  }, [desktop]);
  return <LaunchBar>{held}</LaunchBar>;
}

/** A window a launch never leads away, a meeting's, a presenter's or a file's read alone: it
 * opens the files a launch brings each in a window of its own, hands any other launch to the
 * main window, and while none is open says so and opens one. */
export function LaunchesElsewhere() {
  const { t } = useI18n();
  const [held, setHeld] = useState<Launch[]>([]);
  const [open, opening] = useOpening();
  useLaunches((launch) => {
    if (launch.files.length > 0) return open(launch.files);
    void led().then((leading) => {
      if (!leading) return setHeld((now) => [...now, launch]);
      told(launch);
      window.opener?.focus();
    });
  });
  useEffect(() => {
    if (held.length === 0) return;
    let handed = false;
    const hand = () => {
      if (handed) return;
      handed = true;
      held.forEach(told);
      setHeld([]);
    };
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = ({ data }) => {
      if (data === LEADING) hand();
    };
    // A main window that began to lead before this listened has told it already.
    void led().then((leading) => leading && hand());
    return () => {
      handed = true;
      channel.close();
    };
  }, [held]);
  return (
    <LaunchBar>
      {opening}
      {held.length > 0 && (
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1">{t('launch.elsewhere')}</p>
          <Button onClick={() => window.open('/', '_blank')}>{t('launch.open')}</Button>
        </div>
      )}
    </LaunchBar>
  );
}

/** The part of a window reading files opened while nobody was signed in: another launch's files
 * join them, the others are a click away, and the window that goes removes them. */
export function OpenerLaunches() {
  const { t } = useI18n();
  const [failed, setFailed] = useState<Error | null>(null);
  useLaunches(({ files }) => {
    if (files.length === 0) return false;
    openedSignedOut(files).catch((error: unknown) =>
      setFailed(error instanceof Error ? error : new Error(String(error))),
    );
  });
  useEffect(() => {
    const gone = (event: PageTransitionEvent) => {
      if (event.persisted || isLeaving()) return;
      forgetOpener();
      void sendClosed();
    };
    window.addEventListener('pagehide', gone);
    return () => window.removeEventListener('pagehide', gone);
  }, []);
  const files = opener()?.files ?? [];
  return (
    <LaunchBar>
      {failed && <p className="text-danger">{errorMessage(failed, t)}</p>}
      {files.length > 1 && (
        <TabLinks
          label={t('device.files')}
          links={files.map((file) => ({ to: nodeHref(file), label: file.title, end: true }))}
          className="min-w-0"
        />
      )}
    </LaunchBar>
  );
}

/** Gives whoever just signed in the files their browser opened before, then reads the first
 * alone, where they save it. */
export function Claim() {
  const { t } = useI18n();
  const [failed, setFailed] = useState<Error | null>(null);
  const claimed = useRef(false);
  useEffect(() => {
    const kept = opener();
    if (claimed.current || !kept) return;
    claimed.current = true;
    postJson<{ nodes: TreeNode[] }>('/api/opened/taken', { key: kept.key })
      .then(({ nodes }) => {
        forgetOpener();
        if (nodes[0]) location.assign(nodeHref(nodes[0]));
        else location.assign('/');
      })
      .catch((error: unknown) => {
        forgetOpener();
        window.name = '';
        setFailed(error instanceof Error ? error : new Error(String(error)));
      });
  }, []);
  if (!failed) return <p className="text-sm text-muted">{t('launch.receiving')}</p>;
  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      <p className="text-danger">{errorMessage(failed, t)}</p>
      <Button onClick={() => location.assign('/')}>{t('launch.open')}</Button>
    </div>
  );
}
