import { Check, FilterChip, Select } from './controls';
import { Headed } from './headed';
import { languageName, useI18n } from './i18n';
import { errorMessage } from './tree';
import { useReading, useReadingChange } from './translation';

/** The languages the user reads: what is written in another is offered to be translated into
 * the interface's. */
export function ReadingLanguages() {
  const { t, language } = useI18n();
  const reading = useReading();
  const change = useReadingChange();
  const found = reading.data;
  if (!found) {
    return reading.error ? (
      <p className="text-sm text-danger">{errorMessage(reading.error, t)}</p>
    ) : null;
  }
  const reads = found.languages ?? [language];
  const name = (code: string) => languageName(code, language);
  const others = found.known
    .filter((code) => !reads.includes(code))
    .sort((a, b) => name(a).localeCompare(name(b), language));
  const changed = (languages: string[]) => change.mutate({ languages, automatic: found.automatic });
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <Headed
        heading={t('translation.reads')}
        action={
          <Select
            value=""
            aria-label={t('translation.add')}
            disabled={change.isPending}
            onChange={(event) => changed([...reads, event.target.value])}
            density="compact"
          >
            <option value="" disabled>
              {t('translation.add')}
            </option>
            {others.map((code) => (
              <option key={code} value={code}>
                {name(code)}
              </option>
            ))}
          </Select>
        }
      >
        {change.error && <p className="text-sm text-danger">{errorMessage(change.error, t)}</p>}
        <ul aria-label={t('translation.reads')} className="flex flex-wrap gap-2 text-sm">
          {reads.map((code) => (
            <FilterChip
              key={code}
              removeLabel={`${t('translation.remove')}: ${name(code)}`}
              fixed={reads.length === 1 || change.isPending}
              onRemove={() => changed(reads.filter((each) => each !== code))}
            >
              {name(code)}
            </FilterChip>
          ))}
        </ul>
      </Headed>
    </div>
  );
}

/** Whether mail in a language the user does not read goes to Claude as it opens. */
export function TranslationConsent({ ai }: { ai: boolean }) {
  const { t } = useI18n();
  const reading = useReading();
  const change = useReadingChange();
  const found = reading.data;
  if (!found) {
    return reading.error ? (
      <p className="text-sm text-danger">{errorMessage(reading.error, t)}</p>
    ) : null;
  }
  return (
    <>
      {change.error && <p className="text-sm text-danger">{errorMessage(change.error, t)}</p>}
      <Check
        checked={found.automatic}
        disabled={!ai || change.isPending}
        onChange={(checked) => change.mutate({ languages: found.languages, automatic: checked })}
        label={t('consents.mail.automatic')}
      />
    </>
  );
}
