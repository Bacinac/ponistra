import { useMutation } from '@tanstack/react-query';
import { MonitorUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError, deleteJson, getFreshJson, postJson } from '../api';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { MeetingLink } from '../meeting';
import { useMeetingWindow, type MeetingWindow } from '../meetingWindow';
import { button, primaryButton } from '../styles';
import { refusalText, type Detail } from './data';

type HelpStage = 'asking' | 'allowed' | 'sharing' | 'declined' | 'expired' | 'ended';

/** The machine's request to show its screen (ponistra-os `agent/API.md`, Seat → Remote help). */
interface HelpRequest {
  id: string;
  account: string;
  name: string;
  meeting: string;
  state: HelpStage;
  asked_at: string;
  until?: string | null;
  ended_by?: 'person' | 'ponistra' | 'meeting' | 'screen' | null;
  reason?: string | null;
}

interface HelpState {
  version: number;
  request: HelpRequest | null;
}

interface Asked {
  request: HelpRequest;
  meeting: string;
}

const OPEN: HelpStage[] = ['asking', 'allowed', 'sharing'];

function isOpen(request: HelpRequest | null | undefined): request is HelpRequest {
  return !!request && OPEN.includes(request.state);
}

/** The machine's refusals in the page's words where it gives one Ponistra knows. */
const REFUSALS: [RegExp, MessageKey][] = [
  [/^nobody is signed in/, 'computers.help.refused.nobody'],
  [/^no session on the screen/, 'computers.help.refused.noSession'],
  [/^another remote help/, 'computers.help.refused.another'],
];

function refused(error: Error, t: (key: MessageKey) => string): string {
  if (error instanceof ApiError && error.status === 409 && error.code) {
    const known = REFUSALS.find(([pattern]) => pattern.test(error.code ?? ''));
    return known ? t(known[1]) : error.code;
  }
  return refusalText(error, t);
}

/** The machine's help as it changes: read once, then followed while a request is open, each
    answer waiting on the machine for the next change. */
function useHelp(
  computer: string,
  connected: boolean,
): {
  state: HelpState | null;
  error: Error | null;
  follow: () => void;
} {
  const [state, setState] = useState<HelpState | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!connected) return;
    let live = true;
    const base = `/api/computers/${computer}/agent/v1/seat/help`;
    void (async () => {
      let version: number | null = null;
      while (live) {
        try {
          const next: HelpState = await getFreshJson<HelpState>(
            version === null ? base : `${base}?after=${version}`,
          );
          if (!live) return;
          setState(next);
          setError(null);
          if (!isOpen(next.request)) return;
          version = next.version;
        } catch (failed) {
          if (!live) return;
          setError(failed as Error);
          return;
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [computer, connected, round]);
  return { state, error, follow: () => setRound((each) => each + 1) };
}

function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

function left(until: string | null | undefined, now: number): string {
  const seconds = until ? Math.max(0, Math.round((Date.parse(until) - now) / 1000)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A workstation's manager asks to see its screen: the person at it allows it there and then,
    and the screen comes into a meeting made for it, which opens beside the app. */
export function RemoteHelp({ detail }: { detail: Detail }) {
  const { t } = useI18n();
  const help = useHelp(detail.id, detail.connected);
  const meetingWindow = useMeetingWindow();
  const opened = useRef<MeetingWindow | null>(null);
  const ask = useMutation({
    mutationFn: () => postJson<Asked>(`/api/computers/${detail.id}/help`),
  });
  const cancel = useMutation({
    mutationFn: () => deleteJson(`/api/computers/${detail.id}/agent/v1/seat/help`),
    onSettled: () => help.follow(),
  });
  const request = help.state?.request;
  const open = isOpen(request);
  const now = useNow(request?.state === 'asking');

  useEffect(() => {
    if (request && !open) {
      opened.current?.close();
      opened.current = null;
    }
  }, [request, open]);

  const asked = () => {
    // The meeting's window is readied while the click still lets one open.
    const beside = meetingWindow.ready();
    ask.mutate(undefined, {
      onSuccess: (made) => {
        opened.current = beside;
        beside.go(`/meet/${made.meeting}`);
        help.follow();
      },
      onError: () => beside.close(),
    });
  };

  // A machine that cannot say its help before anyone asked is told only once someone does.
  const failed = ask.error ?? cancel.error ?? (ask.isSuccess ? help.error : null);
  return (
    <Headed
      heading={t('computers.help')}
      action={
        <button
          type="button"
          className={button}
          disabled={!detail.connected || open || ask.isPending}
          onClick={asked}
        >
          <MonitorUp size={16} aria-hidden />
          {t('computers.help.ask')}
        </button>
      }
    >
      {request && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="flex-1">
            {request.state === 'asking'
              ? `${t('computers.help.asking')} · ${left(request.until, now)}`
              : t(`computers.help.${request.state}` as MessageKey)}
            {request.state === 'ended' && request.ended_by && (
              <span className="text-muted">
                {' · '}
                {t(`computers.help.by.${request.ended_by}` as MessageKey)}
                {request.reason ? ` (${request.reason})` : ''}
              </span>
            )}
          </span>
          {(request.state === 'allowed' || request.state === 'sharing') && (
            <MeetingLink path={request.meeting} className={primaryButton}>
              {t('meeting.join')}
            </MeetingLink>
          )}
          {open && (
            <button
              type="button"
              className={button}
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {t(request.state === 'asking' ? 'computers.help.cancel' : 'computers.help.end')}
            </button>
          )}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {refused(failed, t)}
        </p>
      )}
    </Headed>
  );
}
