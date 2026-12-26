import type { EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { RefObject } from 'react';
import { useI18n } from '../i18n';
import { shortcutLabel } from '../keys';
import { choose, slashKey, type ChoicesFor } from './slash';

export function SlashMenu({
  view,
  state,
  around,
}: {
  view: EditorView;
  state: EditorState;
  around: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const slash = slashKey.getState(state);
  if (!slash || !around.current) return null;
  const choicesFor: ChoicesFor = slashKey.get(state)!.spec.choicesFor;
  const list = choicesFor(view, slash.query);
  const at = view.coordsAtPos(slash.from);
  const box = around.current.getBoundingClientRect();
  return (
    <div
      onMouseDown={(event) => event.preventDefault()}
      style={{ left: at.left - box.left, top: at.bottom - box.top + 4 }}
      className="absolute z-30 flex w-64 flex-col rounded border border-line bg-raised p-1 text-ink shadow-lg"
    >
      {list.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted">
          {t('slash.none')} „{slash.query}”.
        </p>
      ) : (
        <ul role="listbox" aria-label={t('editor.insert')}>
          {list.map((choice, index) => (
            <li
              key={choice.id}
              role="option"
              aria-selected={index === slash.index}
              aria-disabled={choice.disabled}
              onClick={() => choose(view, choice)}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-hover aria-disabled:cursor-default aria-disabled:opacity-40 aria-selected:bg-selected"
            >
              <choice.icon size={16} aria-hidden className="text-muted" />
              <span className="grow">{choice.label}</span>
              {choice.keys && (
                <kbd className="font-sans text-xs text-muted">{shortcutLabel(choice.keys)}</kbd>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
