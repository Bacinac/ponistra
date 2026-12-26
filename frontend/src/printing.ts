import { useCallback, useEffect, useRef, useState } from 'react';
import { compact } from './address';
import { ApiError } from './api';

/** What the print page tells the page it is framed in: its pages are ready, or why they are not. */
export interface Printed {
  printed: string;
  error?: { path: string; status: number; code?: string } | { message: string };
}

export function sent(error: Error): NonNullable<Printed['error']> {
  return error instanceof ApiError
    ? { path: error.path, status: error.status, code: error.code }
    : { message: error.message };
}

function received(error: NonNullable<Printed['error']>): Error {
  return 'status' in error
    ? new ApiError(error.path, error.status, error.code)
    : new Error(error.message);
}

function printHref(nodeId: string): string {
  return `/print/${compact(nodeId)}`;
}

/** Tells a headless browser waiting on the print page that its pages will not come. */
export function unprinted(): void {
  document.body.dataset.printed = 'failed';
}

/** Prints the document through the browser's own dialog, from its print page in a frame laid over
 * the page, unseen, until its pages are ready. */
export function usePrint(nodeId: string): {
  print: () => void;
  pending: boolean;
  error: Error | null;
} {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const print = useCallback(() => {
    stop.current?.();
    const frame = document.createElement('iframe');
    frame.className = 'ponistra-printing';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.src = printHref(nodeId);
    const heard = ({ source, data }: MessageEvent<Printed>) => {
      if (source !== frame.contentWindow || data?.printed !== nodeId) return;
      window.removeEventListener('message', heard);
      setPending(false);
      if (data.error) {
        setError(received(data.error));
        frame.remove();
        return;
      }
      frame.contentWindow!.addEventListener('afterprint', () => frame.remove(), { once: true });
      frame.contentWindow!.print();
    };
    stop.current = () => {
      window.removeEventListener('message', heard);
      frame.remove();
    };
    window.addEventListener('message', heard);
    setError(null);
    setPending(true);
    document.body.append(frame);
  }, [nodeId]);
  return { print, pending, error };
}
