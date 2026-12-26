import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import { useMachine } from './api';
import { Loaded } from './parts';

export function OnBase({ children }: { children: (base: boolean) => ReactNode }) {
  const machine = useMachine();
  return <Loaded query={machine}>{(data) => children(data.os.variant === 'base')}</Loaded>;
}

export function BaseOnly({ children }: { children: ReactNode }) {
  return <OnBase>{(base) => (base ? children : <Missing />)}</OnBase>;
}

function Missing() {
  const { t } = useI18n();
  return <p className="text-sm text-muted">{t('machine.desktop.none')}</p>;
}
