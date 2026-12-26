import type { Answer } from './sentence';
import { Cancel, Modal } from './dialogs';
import { useI18n } from './i18n';
import { Button } from './controls';

export function SearchConsentDialog({
  onChoose,
  onClose,
}: {
  onChoose: (answer: Answer) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal heading={t('ai.consent.heading')} onClose={onClose}>
      <p className="text-sm">{t('search.consent.body')}</p>
      <p className="text-sm text-muted">{t('search.consent.note')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Cancel />
        <Button onClick={() => onChoose('words')}>{t('search.consent.words')}</Button>
        <Button onClick={() => onChoose('always')}>{t('search.consent.always')}</Button>
        <Button tone="primary" onClick={() => onChoose('once')}>
          {t('ai.consent.once')}
        </Button>
      </div>
    </Modal>
  );
}
