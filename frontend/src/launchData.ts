import { desktopPaths, type Role } from './desktop';
import { useEffect, useEffectEvent, useState } from 'react';
import { csrfToken, postBytes, postJson } from './api';
import { answerOf } from './jobs';
import { nodeHref, type TreeNode } from './tree';

// The Launch Handler and File Handling APIs, which TypeScript's DOM library does not describe yet.
interface LaunchParams {
  readonly targetURL?: string;
  readonly files: readonly FileSystemFileHandle[];
}
declare global {
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
  }
}

/** What a launch of the installed app asks for: the address it leads to and the files it opens. */
export interface Launch {
  target?: string;
  files: File[];
}

export const CHANNEL = 'ponistra-launch';
/** Held by the main window that takes what a launch into another window of the app asks. */
export const LEAD = 'ponistra-main';
export const LEADING = 'leading';

/** The name of a window a file opened from the computer is read in, before its key, and the
 * channel that window asks the one holding the file for it. */
export const OPENED = 'ponistra-opened:';

/** Whether this window is one a file opened from the computer is read in, alone across it. */
export function isAlone(): boolean {
  return window.name.startsWith(OPENED);
}

/** The files this window holds for the windows it opened to read them in, by their keys. */
export const handing = new Map<string, File>();
export type Handing = { want: string } | { took: string } | { key: string; file: File };

const waiting: Launch[] = [];
/** Takes a launch, or declines it to leave it waiting. */
let taker: ((launch: Launch) => boolean) | null = null;

// Set once for the page: the browser hands a consumer each launch only once, and one that comes
// while no window takes it, signed out or before the app has drawn, waits for the next that does.
window.launchQueue?.setConsumer(async ({ targetURL, files }) => {
  const launch = {
    target: targetURL,
    files: await Promise.all(files.map((each) => each.getFile())),
  };
  if (!taker?.(launch)) waiting.push(launch);
});

/** `take` returns false for a launch it leaves to wait for the next taker. */
export function useLaunches(take: (launch: Launch) => boolean | void) {
  const taken = useEffectEvent(take);
  useEffect(() => {
    const mine = (launch: Launch) => taken(launch) !== false;
    taker = mine;
    waiting.push(...waiting.splice(0).filter((launch) => !mine(launch)));
    return () => {
      if (taker === mine) taker = null;
    };
  }, []);
}

export function told(message: Launch | typeof LEADING) {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(message);
  channel.close();
}

export async function led(): Promise<boolean> {
  return Boolean((await navigator.locks.query()).held?.some((lock) => lock.name === LEAD));
}

/** Whether a launch opens only PDF files, which the browser shows without the server. */
export function onlyPdfs({ files }: Launch): boolean {
  return (
    files.length > 0 &&
    files.every((file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name))
  );
}

/** What a browser that opened files while nobody was signed in keeps of them: the key that gives
 * them to whoever signs in from it, and the files. */
const OPENER = 'ponistra-opener';
export type Opened = Pick<TreeNode, 'id' | 'kind' | 'title'>;
export interface Opener {
  key: string;
  files: Opened[];
}

export function opener(): Opener | null {
  const kept = sessionStorage.getItem(OPENER);
  return kept ? (JSON.parse(kept) as Opener) : null;
}

export function forgetOpener() {
  sessionStorage.removeItem(OPENER);
}

/** Places each file on the server for a visitor this browser becomes, then reads the first in
 * this window, alone. */
export async function openedSignedOut(files: File[]): Promise<void> {
  const kept = opener();
  let key = kept?.key ?? '';
  const placed: Opened[] = [...(kept?.files ?? [])];
  for (const file of files) {
    const sent = await postBytes<{ job: string; key?: string }>(
      `/api/opened?${new URLSearchParams({ name: file.name })}`,
      file,
    );
    key = sent.key ?? key;
    const { id, kind, title } = await answerOf<TreeNode>(sent.job, file.name);
    placed.push({ id, kind, title });
  }
  sessionStorage.setItem(OPENER, JSON.stringify({ key, files: placed } satisfies Opener));
  window.name = `${OPENED}signed-out`;
  location.assign(nodeHref(placed[kept?.files.length ?? 0]));
}

export interface SignedOutLaunch {
  pdfs: File[];
  closePdfs: () => void;
  /** The files placed on the server meanwhile, and what refused them. */
  opening: { files: File[]; error: Error | null } | null;
  closeOpening: () => void;
}

/** What a launch opens while nobody is signed in: PDF files the browser shows itself, without
 * the server; any other file is placed for a visitor of its own, who only reads it. */
export function useSignedOutLaunch(): SignedOutLaunch {
  const [pdfs, setPdfs] = useState<File[]>([]);
  const [opening, setOpening] = useState<SignedOutLaunch['opening']>(null);
  useLaunches(({ files }) => {
    if (files.length === 0) return false;
    if (onlyPdfs({ files })) return setPdfs(files);
    setOpening({ files, error: null });
    openedSignedOut(files).catch((error: unknown) =>
      setOpening({ files, error: error instanceof Error ? error : new Error(String(error)) }),
    );
  });
  return {
    pdfs,
    closePdfs: () => setPdfs([]),
    opening,
    closeOpening: () => setOpening(null),
  };
}

/** Where a launch leads the window at `here`: nowhere when the window is there already, or when
 * it is the app's own start, which only brings the open window to the front. */
export function ledTo(
  target: string | undefined,
  here: string,
  desktop: Role | null = null,
): string | null {
  if (!target) return null;
  const url = new URL(target);
  const { pathname, search, hash } = url;
  if (desktop && url.searchParams.get('ponistraDesktop') === desktop) {
    url.searchParams.delete('ponistraDesktop');
    url.searchParams.delete('ponistraPins');
    if (pathname === desktopPaths[desktop] && !url.search && !hash) return null;
  }
  const to = pathname + search + hash;
  return to === here || to === '/' ? null : to;
}

/** Whether the server answers an address itself, as the app has no page for it. */
export function forTheServer(path: string): boolean {
  return /^\/(api|dav|android|\.well-known)(\/|$)/.test(path);
}

export function windowFor(key: string): boolean {
  return window.open(`/opened/${key}`, OPENED + key) !== null;
}

/** Whether this window's page has been told where it goes: to a sign-in, which keeps the files
 * for whoever signs in, or closed, which removed them already. */
let leaving = false;

export function isLeaving(): boolean {
  return leaving;
}

export function sendClosed(): Promise<Response> {
  return fetch('/api/opened/closed', {
    method: 'POST',
    headers: { 'X-CSRFToken': csrfToken() },
    keepalive: true,
  });
}

/** Closes the window of files opened while nobody was signed in, once they are removed. */
export async function closeOpened() {
  leaving = true;
  forgetOpener();
  window.name = '';
  await sendClosed();
  window.close();
  location.assign('/');
}

/** Leads to the sign-in, after which whoever signed in takes the files and saves them. */
export async function signInToSave() {
  leaving = true;
  await postJson('/api/auth/logout');
  location.assign('/');
}
