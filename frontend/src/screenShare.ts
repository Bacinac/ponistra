import type { ScreenShareCaptureOptions } from 'livekit-client';
import { useCallback, useEffect, useState } from 'react';
import { SCREEN } from './videoQuality';

function pictured(): Pictured | undefined {
  return (window as Window & { documentPictureInPicture?: Pictured }).documentPictureInPicture;
}

interface Pictured {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}

export type Surface = 'browser' | 'window' | 'monitor';

/** The kind chosen first in the browser's picker, which still offers the others; a tab shared is
    swapped for another from that tab's own bar, and the meeting's own tab is never offered. */
export const sharedAs = (surface: Surface): ScreenShareCaptureOptions => ({
  ...SCREEN,
  video: { displaySurface: surface },
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'include',
});

/** A window above every other, opened while the screen is shared, which closes with the sharing. */
export function useFloating(sharing: boolean) {
  const [floating, setFloating] = useState<Window | null>(null);
  const open = useCallback(async () => {
    const picture = pictured();
    if (!picture) return;
    let opened: Window;
    try {
      opened = await picture.requestWindow({ width: 340, height: 230 });
    } catch (error) {
      // Opened only on a press of the user's: the sharing's own press may have run out.
      if ((error as Error).name === 'NotAllowedError') return;
      throw error;
    }
    for (const style of document.querySelectorAll('link[rel="stylesheet"], style'))
      opened.document.head.append(style.cloneNode(true));
    for (const { name, value } of document.documentElement.attributes)
      opened.document.documentElement.setAttribute(name, value);
    opened.document.body.className = 'm-0 bg-surface text-ink';
    opened.addEventListener('pagehide', () => setFloating(null), { once: true });
    setFloating(opened);
  }, []);
  useEffect(() => {
    if (!sharing) floating?.close();
  }, [sharing, floating]);
  useEffect(() => () => pictured()?.window?.close(), []);
  return { floating, open, can: !!pictured() && !floating };
}
