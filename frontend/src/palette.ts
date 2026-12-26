import type { LucideIcon } from 'lucide-react';
import { createContext, useContext, useEffect } from 'react';

export interface Choice {
  id: string;
  label: string;
  icon: LucideIcon;
  keys?: string;
  disabled: boolean;
  run: () => void;
}

export type Palette = (query: string) => Choice[];

export const CurrentPalette = createContext<Palette | null>(null);
export const ProvidePalette = createContext<((palette: Palette | null) => void) | null>(null);

export function usePalette(): Palette | null {
  return useContext(CurrentPalette);
}

export function useProvidePalette(palette: Palette): void {
  const provide = useContext(ProvidePalette);
  useEffect(() => {
    if (!provide) return;
    provide(palette);
    return () => provide(null);
  }, [provide, palette]);
}
