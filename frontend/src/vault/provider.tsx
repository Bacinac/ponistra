import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { idleMinutes, OPENED, VaultContext, type Unlocked } from './state';

/** Holds the opened vault while the user works in the app; it locks after the minutes they
    chose without a key or a click. Signing out unmounts it, and the keys go with it. */
export function VaultProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null);
  const lock = useCallback(() => {
    setUnlocked(null);
    queryClient.removeQueries({ queryKey: OPENED });
  }, [queryClient]);
  const unlock = useCallback(
    (next: Unlocked) => {
      queryClient.removeQueries({ queryKey: OPENED });
      setUnlocked(next);
    },
    [queryClient],
  );

  useEffect(() => {
    if (!unlocked) return;
    let timer = setTimeout(lock, idleMinutes() * 60_000);
    const touched = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, idleMinutes() * 60_000);
    };
    window.addEventListener('pointerdown', touched, true);
    window.addEventListener('keydown', touched, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', touched, true);
      window.removeEventListener('keydown', touched, true);
    };
  }, [unlocked, lock]);

  const value = useMemo(() => ({ unlocked, unlock, lock }), [unlocked, unlock, lock]);
  return <VaultContext value={value}>{children}</VaultContext>;
}
