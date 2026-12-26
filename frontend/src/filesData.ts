import { createContext } from 'react';
import type { Desk, FileEntry, FileSource } from './files';

/** A path as one segment of an address, base64url without padding. */
export const segment = (path: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(path)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

export const listKey = (source: FileSource, path: string) => ['files', source.key, 'list', path];

/** The name an entry is shown by. */
export const shownName = (entry: FileEntry) => entry.label ?? entry.name;

export const hiddenName = (entry: FileEntry) => entry.hidden || shownName(entry).startsWith('.');

export const DeskContext = createContext<Desk | null>(null);
