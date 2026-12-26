import { useLatest } from './latest';
import { csrfToken, deleteJson, postJson } from './api';
import { useCallback, useEffect, useState } from 'react';
import { RoomEvent, type Room } from 'livekit-client';

/** A board a member shows everyone in the meeting, as the server told the room. */
export interface Staged {
  id: string;
  title: string;
  by: string | null;
  user: number | null;
  page: string;
  data: string;
}

export function useStaged(room: Room): Staged | null {
  const read = useCallback((): Staged | null => {
    try {
      return (JSON.parse(room.metadata || '{}') as { board?: Staged | null }).board ?? null;
    } catch {
      return null;
    }
  }, [room]);
  const [staged, setStaged] = useState(read);
  useEffect(() => {
    const changed = () => setStaged(read());
    room.on(RoomEvent.RoomMetadataChanged, changed);
    changed();
    return () => void room.off(RoomEvent.RoomMetadataChanged, changed);
  }, [room, read]);
  return staged;
}

export function showBoard(meeting: string, board: string): Promise<unknown> {
  return postJson(`/api/meetings/${meeting}/board`, { board });
}

export function hideBoard(meeting: string): Promise<void> {
  return deleteJson(`/api/meetings/${meeting}/board`);
}

/** For the member who shows a board: everyone draws it again as it changes, and it leaves the
 * stage when they leave the call, closing the page included. */
export function useShowing(meeting: string, mine: boolean) {
  const held = useLatest(mine);
  useEffect(() => {
    const leave = () => {
      if (held.current) void takenDown(meeting, true);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [meeting, held]);
}

function takenDown(meeting: string, keepalive = false): Promise<Response> {
  return fetch(`/api/meetings/${meeting}/board`, {
    method: 'DELETE',
    keepalive,
    headers: { 'X-CSRFToken': csrfToken() },
  });
}
