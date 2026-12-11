import { useState, type FormEvent } from 'react';
import { Button, Input } from '../controls';
import { Cancel, Labelled, Modal } from '../dialogs';
import { useI18n } from '../i18n';
import { unsupported } from './api';
import { titled } from './names';

/** The name people read of one thing, whoever keeps it: empty gives back its own, which the field
 * shows meanwhile. */
export function Rename({
  title,
  name,
  renamed,
  said,
  onClose,
}: {
  title: string;
  name: string;
  renamed: {
    mutate: (title: string, options: { onSuccess: () => void }) => void;
    isPending: boolean;
    error: Error | null;
  };
  /** What a failure says, where the one who keeps the name is not a machine. */
  said?: (error: Error) => string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(title);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    renamed.mutate(draft.trim(), { onSuccess: onClose });
  };
  return (
    <Modal heading={t('computers.rename')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('tree.name')}>
          {(id) => (
            <Input
              id={id}
              value={draft}
              placeholder={titled(name)}
              maxLength={100}
              autoFocus
              autoComplete="off"
              onChange={(event) => setDraft(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </Labelled>
        {renamed.error && (
          <p role="alert" className="text-sm whitespace-pre-wrap text-danger">
            {said
              ? said(renamed.error)
              : unsupported(renamed.error)
                ? t('machine.unsupported')
                : renamed.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button
            type="submit"
            tone="primary"
            disabled={renamed.isPending || draft.trim() === title}
          >
            {t('computers.rename')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
