import { Button } from './controls';
import { Cancel, Modal } from './dialogs';
import { useI18n } from './i18n';

export function TranslationConsentDialog({
  onChoose,
  onClose,
}: {
  onChoose: (always: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal heading={t('ai.consent.heading')} onClose={onClose}>
      <p className="text-sm">{t('translation.consent.body')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Cancel />
        <Button onClick={() => onChoose(true)}>{t('translation.consent.always')}</Button>
        <Button tone="primary" onClick={() => onChoose(false)}>
          {t('ai.consent.once')}
        </Button>
      </div>
    </Modal>
  );
}
