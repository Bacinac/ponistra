import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Cancel, Modal } from '../dialogs';
import { useI18n } from '../i18n';
import type { Context } from './command';
import { refocus } from './commands';
import { goingTo, holdNameBox, NAME_BOX, PROBLEMS, shownOf, type Problem } from './nameBoxData';
import { targetOf, type Target } from './tablesPlugin';
import { Button, Input } from '../controls';

/** Leads to what the name box was given, or tells why it cannot. */
function useGoing(context: Context) {
  const [problem, setProblem] = useState<Problem | null>(null);
  async function go(target: Target | null, written: string): Promise<boolean> {
    const going = target ? await goingTo(target, context.place.tab, written) : null;
    const done = going !== null && 'tab' in going && context.visitTab(going.tab, going.query);
    setProblem(done ? null : going && 'problem' in going ? going.problem : 'unknown');
    return done;
  }
  return { problem, setProblem, go };
}

export function NameBox({ context, narrow }: { context: Context; narrow?: boolean }) {
  const { t } = useI18n();
  const shown = shownOf(context);
  const [text, setText] = useState<string | null>(null);
  const target = useRef<Target | null>(null);
  const { problem, setProblem, go } = useGoing(context);

  function reset() {
    setText(null);
    setProblem(null);
  }

  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      reset();
      refocus(context);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(target.current, event.currentTarget.value).then(
        (done) => done && setText(null),
        context.fail,
      );
    }
  }

  return (
    <div className="relative">
      <Input
        ref={holdNameBox}
        aria-label={t('nameBox.label')}
        autoComplete="off"
        spellCheck={false}
        value={text ?? shown}
        onFocus={(event) => {
          target.current = targetOf(context.view);
          setText(shown);
          event.currentTarget.select();
        }}
        onBlur={reset}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(null);
        }}
        onKeyDown={key}
        aria-invalid={problem !== null}
        aria-describedby={problem ? 'name-box-problem' : undefined}
        style={{ width: narrow ? NAME_BOX.least : NAME_BOX.full }}
        density="small"
      />
      {problem && (
        <p
          id="name-box-problem"
          role="alert"
          className="absolute top-full left-0 z-50 mt-1 w-max max-w-72 rounded border border-line bg-raised px-2 py-1 text-sm text-danger shadow-lg"
        >
          {t(PROBLEMS[problem])}
        </p>
      )}
    </div>
  );
}

export function GoToDialog({ context, onClose }: { context: Context; onClose: () => void }) {
  const { t } = useI18n();
  const [target] = useState(() => targetOf(context.view));
  const [text, setText] = useState(() => shownOf(context));
  const { problem, setProblem, go } = useGoing(context);

  function submit(event: FormEvent) {
    event.preventDefault();
    go(target, text).then((done) => done && onClose(), context.fail);
  }

  return (
    <Modal heading={t('nameBox.title')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          {t('nameBox.label')}
          <Input
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={text}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
            }}
            aria-invalid={problem !== null}
            aria-describedby={problem ? 'go-to-problem' : undefined}
          />
        </label>
        {problem && (
          <p id="go-to-problem" role="alert" className="text-sm text-danger">
            {t(PROBLEMS[problem])}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" disabled={!text.trim()} tone="primary">
            {t('nameBox.go')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
