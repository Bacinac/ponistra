import { useState, type FormEvent } from 'react';
import { Cancel, Modal } from './dialogs';
import { startOnNodes } from './editor/runs';
import { useI18n } from './i18n';
import { errorMessage, useTreeChange, type ListedNode, type TreeNode } from './tree';
import { Button, Input, TextArea } from './controls';
import { Gathering } from './followedRun';

const ACTION = 'nodes.extract';
const TRANSLATE = 'file.translate';
const COLUMNS = 30;
const COLUMN = 100;

/** Asks the name of the document the data of the documents chosen goes into, and the columns
 * of its table, which Claude chooses where none are given. */
export function GatherDialog({
  nodes,
  name,
  onStarted,
  onClose,
}: {
  nodes: readonly ListedNode[];
  /** What the document is named after: the one node chosen, or the folder. */
  name: string | null;
  onStarted: (started: Gathering) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(name ? `${name} – ${t('gather.name')}` : t('gather.name'));
  const [written, setWritten] = useState('');
  const start = useTreeChange((parameters: object) =>
    startOnNodes(
      ACTION,
      nodes.map((node) => node.id),
      parameters,
    ),
  );
  const columns = [
    ...new Set(
      written
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  const invalid = columns.length > COLUMNS || columns.some((column) => column.length > COLUMN);
  const named = title.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (invalid || !named) return;
    start.mutate(columns.length > 0 ? { title: named, columns } : { title: named }, {
      onSuccess: (started) => {
        onStarted(started);
        onClose();
      },
    });
  }

  return (
    <Modal heading={t('action.nodesExtract')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          {t('tree.name')}
          <Input
            required
            autoFocus
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('gather.columns')}
          <TextArea
            rows={4}
            value={written}
            onChange={(event) => setWritten(event.target.value)}
            aria-invalid={invalid}
          />
          <span className={invalid ? 'text-danger' : 'text-muted'}>
            {t(invalid ? 'gather.columnsInvalid' : 'gather.columnsNote')}
          </span>
        </label>
        <p className="text-sm text-muted">{t('ai.consent.body')}</p>
        {start.isError && <p className="text-sm text-danger">{errorMessage(start.error, t)}</p>}
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" disabled={invalid || !named || start.isPending} tone="primary">
            {t('gather.run')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Asks before a PDF file goes to Claude to be translated into the interface's language, page by
 * page into a new document beside it. */
export function TranslateDialog({
  file,
  onStarted,
  onClose,
}: {
  file: TreeNode;
  onStarted: (started: Gathering) => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const start = useTreeChange(() => startOnNodes(TRANSLATE, [file.id], { language }));

  function submit(event: FormEvent) {
    event.preventDefault();
    start.mutate(undefined, {
      onSuccess: (started) => {
        onStarted(started);
        onClose();
      },
    });
  }

  return (
    <Modal heading={t('translation.file')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-muted">{t('ai.consent.body')}</p>
        {start.isError && <p className="text-sm text-danger">{errorMessage(start.error, t)}</p>}
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" autoFocus disabled={start.isPending} tone="primary">
            {t('translation.translate')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
