import { FileSignature, Lock } from 'lucide-react';
import { useI18n } from './i18n';
import { VaultLocked } from './mailSealed';
import { Button } from './controls';
import { Choice, useSealing } from './mailSealing';

export function SealingToggles({
  sealing,
  disabled,
}: {
  sealing: ReturnType<typeof useSealing>;
  disabled: boolean;
}) {
  const { t } = useI18n();
  if (!sealing.offered) return null;
  const toggle = (name: keyof Choice, label: 'mail.sealing.sign' | 'mail.sealing.encrypt') => {
    const Icon = name === 'sign' ? FileSignature : Lock;
    return (
      <Button
        aria-pressed={sealing.choice[name]}
        disabled={disabled}
        onClick={() => sealing.setChoice({ ...sealing.choice, [name]: !sealing.choice[name] })}
        className="aria-pressed:bg-selected aria-pressed:font-semibold"
      >
        <Icon size={16} aria-hidden />
        {t(label)}
      </Button>
    );
  };
  return (
    <>
      {toggle('sign', 'mail.sealing.sign')}
      {toggle('encrypt', 'mail.sealing.encrypt')}
    </>
  );
}

/** The vault's unlocking where the user chose to seal the message and it is locked. */
export function SealingLocked({ sealing }: { sealing: ReturnType<typeof useSealing> }) {
  return sealing.chosen && !sealing.unlocked ? <VaultLocked text="mail.sealing.locked" /> : null;
}
