import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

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
interface WindowState {
  role: Role | null;
  pins: Role[];
}
const Desktop = createContext<WindowState>({ role: null, pins: [] });
export const useDesktop = () => useContext(Desktop).role;
export const useDesktopPins = () => useContext(Desktop).pins;

function launch(search: string): WindowState {
  const params = new URLSearchParams(search);
  const name = params.get('ponistraDesktop');
  const value: unknown = name ?? history.state?.ponistraDesktop;
  const role =
    typeof value === 'string' && Object.hasOwn(desktopPaths, value) ? (value as Role) : null;
  const pins: Role[] = [];
  if (role === 'main') {
    const list: unknown = name === null ? history.state?.ponistraPins : params.get('ponistraPins');
    if (typeof list !== 'string' || !list.split(',').includes('no-files')) pins.push('files');
    if (typeof list === 'string')
      for (const id of list.split(',')) {
        if (id !== 'main' && id !== 'files' && Object.hasOwn(desktopPaths, id))
          pins.push(id as Role);
      }
  }
  return { role, pins };
}

/** The launch belongs to this window. A copied folder link must not change another window's role. */
export function DesktopWindow({ children }: { children: ReactNode }) {
  const { search, key } = useLocation();
  const [windowState] = useState(() => launch(search));
  useLayoutEffect(() => {
    const { role, pins } = windowState;
    const encoded = (
      role === 'main' && !pins.includes('files') ? ['no-files', ...pins] : pins
    ).join(',');
    if (
      role &&
      history.state?.idx != null &&
      (history.state.ponistraDesktop !== role || history.state.ponistraPins !== encoded)
    )
      history.replaceState(
        {
          ...history.state,
          ponistraDesktop: role,
          ponistraPins: encoded,
        },
        '',
      );
  }, [windowState, key]);
  return <Desktop value={windowState}>{children}</Desktop>;
}
