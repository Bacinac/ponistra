import { isMessageKey, languageName, useI18n } from '../i18n';
import type { Locale } from '../machines/contract';
import { Page, Unread } from './rows';
import { useAction, useSetting, usePerson } from './seatData';
import { Problem } from '../machines/parts';
import { Headed } from '../headed';
import { RepeatSettings } from './input';
import { Picker } from '../dialogs';

const LOCALE = ['seat', 'locale'] as const;

export function LanguagePage() {
  const { t } = useI18n();
  const locale = useSetting<Locale>('locale');
  return (
    <Page title={t('seat.page.keyboard')}>
      {locale.data ? <LocaleParts locale={locale.data} /> : <Unread error={locale.error} />}
    </Page>
  );
}

function LocaleParts({ locale }: { locale: Locale }) {
  const { t, language } = useI18n();
  const person = usePerson().data;
  const change = useAction(LOCALE);
  const save = (body: Partial<Locale>) => change.mutate({ path: 'locale', method: 'PUT', body });
  const layout = (keyboard: string) => {
    const key = `seat.keyboard.${keyboard}`;
    return isMessageKey(key) ? t(key) : keyboard.toUpperCase();
  };
  const offered = (current: string, all: string[] | null) => [
    ...new Set([...(all ?? []), current]),
  ];
  return (
    <>
      <Headed heading={t('seat.locale.keyboard')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Picker
            label={t('seat.locale.language')}
            value={locale.language}
            options={offered(locale.language, locale.languages).map(
              (tag) => [tag, languageName(tag, language)] as const,
            )}
            disabled={change.isPending}
            onChange={(chosen) => save({ language: chosen })}
          />
          <Picker
            label={t('seat.locale.layout')}
            value={locale.keyboard}
            options={offered(locale.keyboard, locale.keyboards).map(
              (keyboard) => [keyboard, layout(keyboard)] as const,
            )}
            disabled={change.isPending}
            onChange={(keyboard) => save({ keyboard })}
          />
          <Picker
            label={t('seat.locale.onScreen')}
            value={locale.on_screen_keyboard}
            options={[
              ['auto', t('seat.locale.onScreen.auto')],
              ['off', t('seat.locale.onScreen.off')],
            ]}
            disabled={change.isPending}
            onChange={(on_screen_keyboard) => save({ on_screen_keyboard })}
          />
        </div>
      </Headed>
      <Problem message={change.message} />
      {person && (person.mode !== 'ponistra' || person.person) && <RepeatSettings />}
    </>
  );
}
