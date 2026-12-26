import { RoomEvent, Room } from 'livekit-client';
import { useEffect, useState } from 'react';
import type { Recorded } from './recording';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Circle, Square } from 'lucide-react';
import { deleteJson, getJson, postJson } from './api';
import { useI18n } from './i18n';
import { useReachable } from './live';
import { errorMessage } from './tree';
import { Button } from './controls';

interface Asked {
  recording: boolean | Recorded | null;
  asks: boolean;
}

function useRecorded(room: Room): boolean {
  const [recorded, setRecorded] = useState(() => recordedIn(room));
  useEffect(() => {
    const changed = () => setRecorded(recordedIn(room));
    room.on(RoomEvent.RoomMetadataChanged, changed);
    changed();
    return () => void room.off(RoomEvent.RoomMetadataChanged, changed);
  }, [room]);
  return recorded;
}

/** Whether the room is being recorded, as the server told everyone in it. */
function recordedIn(room: Room): boolean {
  try {
    return JSON.parse(room.metadata || '{}').recording === true;
  } catch {
    return false;
  }
}

/** The recording's mark in the call, the question whether one's speech goes into the minutes'
    transcript, and for a member the button that starts and stops it. A guest's answers go
    through their own key. */
export function useRecording(room: Room, meeting: string, guestKey: string | null | undefined) {
  const { t } = useI18n();
  const reachable = useReachable();
  const recorded = useRecorded(room);
  const queryClient = useQueryClient();
  const path =
    guestKey === undefined
      ? `/api/meetings/${meeting}/recording`
      : `/api/meetings/${meeting}/guests/${guestKey}/recording`;
  const key = ['meeting-recordings', meeting, 'running', guestKey ?? ''];
  const asked = useQuery({
    queryKey: [...key, recorded],
    queryFn: () => getJson<Asked>(path),
    enabled: recorded && guestKey !== null,
  });
  const answer = useMutation({
    mutationFn: (agreed: boolean) =>
      postJson(guestKey === undefined ? `${path}/consent` : path, { agreed }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const switching = useMutation({
    mutationFn: () =>
      recorded
        ? deleteJson(`/api/meetings/${meeting}/recording`)
        : postJson(`/api/meetings/${meeting}/recording`),
  });
  const error = switching.error ?? answer.error;

  const mark = recorded && (
    <span role="status" className="flex items-center gap-1 text-sm text-danger">
      <Circle size={12} fill="currentColor" aria-hidden />
      {t('recording.on')}
    </span>
  );
  const question = (
    <>
      {recorded && asked.data?.asks && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2"
        >
          <p className="min-w-0 flex-1 text-sm">{t('recording.ask')}</p>
          <Button onClick={() => answer.mutate(true)} disabled={answer.isPending} tone="primary">
            {t('recording.agree')}
          </Button>
          <Button onClick={() => answer.mutate(false)} disabled={answer.isPending}>
            {t('recording.refuse')}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="bg-panel px-4 py-1 text-sm text-danger">
          {errorMessage(error, t)}
        </p>
      )}
    </>
  );
  const control = guestKey === undefined && (
    <Button
      onClick={() => switching.mutate()}
      disabled={switching.isPending || !reachable}
      title={reachable ? undefined : t('offline.needed')}
      aria-pressed={recorded}
      tone={recorded ? 'danger' : 'plain'}
    >
      {recorded ? <Square size={16} aria-hidden /> : <Circle size={16} aria-hidden />}
      <span className="sr-only sm:not-sr-only">
        {t(recorded ? 'recording.stop' : 'recording.start')}
      </span>
    </Button>
  );
  return { mark, question, control };
}
