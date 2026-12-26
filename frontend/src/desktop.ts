import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
import type { Tabs } from './filesPage';

export const desktopPaths = {
  main: '/',
  files: '/files',
  mail: '/mail',
  calendar: '/calendar',
  chat: '/chat',
  projects: '/workspace',
  computers: '/computers',
  links: '/links',
} as const;

export type Role = keyof typeof desktopPaths;
export interface WindowState {
  role: Role | null;
  pins: Role[];
}
export const Desktop = createContext<WindowState>({ role: null, pins: [] });
export const useDesktop = () => useContext(Desktop).role;
export const useDesktopPins = () => useContext(Desktop).pins;

export const WindowTabs = createContext<[Tabs, Dispatch<SetStateAction<Tabs>>] | null>(null);
