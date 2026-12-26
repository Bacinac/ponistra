import { useI18n } from './i18n';

export function useClock() {
  const { formatNumber } = useI18n();
  return (seconds: number) => {
    const minutes = Math.round(seconds / 60);
    return `${formatNumber(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`;
  };
}
