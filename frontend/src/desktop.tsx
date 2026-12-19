import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

export type Role = 'main' | 'files';
const Desktop = createContext<Role | null>(null);
export const useDesktop = () => useContext(Desktop);

/** The launch belongs to this window. A copied folder link must not change another window's role. */
export function DesktopWindow({ children }: { children: ReactNode }) {
  const { search, key } = useLocation();
  const [role] = useState<Role | null>(() => {
    const value: unknown =
      new URLSearchParams(search).get('ponistraDesktop') ?? history.state?.ponistraDesktop;
    return value === 'main' || value === 'files' ? value : null;
  });
  useLayoutEffect(() => {
    if (role && history.state?.idx != null && history.state.ponistraDesktop !== role)
      history.replaceState({ ...history.state, ponistraDesktop: role }, '');
  }, [role, key]);
  return <Desktop value={role}>{children}</Desktop>;
}
