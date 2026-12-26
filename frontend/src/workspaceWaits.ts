import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import type { Every, OtherRound, When } from './workspaceWhen';

const REPEATED: Record<Every, MessageKey> = {
  day: 'workspace.waits.daily',
  week: 'workspace.waits.weekly',
};

/** What a waiting round or chat waits on, in words. */
export function useWhenText() {
  const { t, formatDate, formatNumber } = useI18n();
  return (when: When, rounds: OtherRound[] = []) => {
    const percent = (value: number) => formatNumber(value);
    const said =
      when.on === 'time'
        ? t(when.every ? REPEATED[when.every] : 'workspace.waits.time').replace(
            '{at}',
            formatDate(when.at!),
          )
        : when.on === 'below'
          ? t('workspace.waits.below').replace('{percent}', percent(when.percent!))
          : when.on === 'round'
            ? t('workspace.waits.round').replace(
                '{round}',
                rounds.find((each) => each.id === when.round)?.title ?? when.round!,
              )
            : t(when.on === 'reset' ? 'workspace.waits.reset' : 'workspace.waits.red');
    return when.pause
      ? `${said} · ${t('workspace.waits.pause').replace('{percent}', percent(when.pause))}`
      : said;
  };
}
