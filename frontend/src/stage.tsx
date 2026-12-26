import { useCallback, useEffect, useRef } from 'react';
import { postJson } from './api';
import { useChanges } from './live';
import { Staged } from './staging';

/** The board on the stage, drawn in this browser from the board itself: a new page draws it
 * again, and what it keeps changing tells the page to read it again. */
export function StagedBoard({
  meeting,
  guestKey,
  board,
}: {
  meeting: string;
  guestKey?: string | null;
  board: Staged;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ ponistra: 'changed' }, window.location.origin);
  }, [board.data]);
  const base = guestKey
    ? `/api/meetings/${meeting}/guests/${guestKey}/stage`
    : `/api/meetings/${meeting}/stage`;
  return (
    <iframe
      ref={frame}
      key={`${board.id}:${board.page}`}
      src={base}
      title={board.title}
      className="h-full w-full border-0 bg-surface"
    />
  );
}

export function BoardChanges({ meeting }: { meeting: string }) {
  const told = useCallback(
    (areas: string[]) => {
      if (areas.some((area) => area === 'boards' || area === 'nodes' || area === '*'))
        postJson(`/api/meetings/${meeting}/board/changed`).catch((error: unknown) =>
          console.error('telling the board changed failed', error),
        );
    },
    [meeting],
  );
  useChanges(told);
  return null;
}
