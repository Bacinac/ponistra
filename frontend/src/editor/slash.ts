import { Plugin, PluginKey } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { Choice } from '../palette';

interface Slash {
  from: number;
  query: string;
  index: number;
}

type Meta = { open: number } | { index: number } | 'close';
export type ChoicesFor = (view: EditorView, query: string) => Choice[];

export const slashKey = new PluginKey<Slash | null>('slash');

function close(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(slashKey, 'close'));
}

export function choose(view: EditorView, choice: Choice): void {
  const slash = slashKey.getState(view.state);
  if (!slash || choice.disabled) return;
  view.dispatch(
    view.state.tr.delete(slash.from, view.state.selection.head).setMeta(slashKey, 'close'),
  );
  choice.run();
}

/** "/" at the start of a line or after a space lists what Insert offers, filtered by what
 * follows it. */
export function slashMenu(choicesFor: ChoicesFor): Plugin {
  return new Plugin<Slash | null>({
    key: slashKey,
    choicesFor,
    state: {
      init: () => null,
      apply(tr, value, _old, state) {
        const meta: Meta | undefined = tr.getMeta(slashKey);
        if (meta === 'close') return null;
        if (meta && 'open' in meta) return { from: meta.open, query: '', index: 0 };
        if (!value) return null;
        const from = tr.mapping.map(value.from);
        const { empty, $head } = state.selection;
        if (!empty || $head.pos <= from || !state.doc.resolve(from).sameParent($head)) return null;
        if (state.doc.textBetween(from, from + 1) !== '/') return null;
        const query = state.doc.textBetween(from + 1, $head.pos);
        if (/\s/.test(query)) return null;
        if (meta && 'index' in meta) return { from, query, index: meta.index };
        return { from, query, index: query === value.query ? value.index : 0 };
      },
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== '/' || slashKey.getState(view.state)) return false;
        const $from = view.state.doc.resolve(from);
        if (!$from.parent.isTextblock) return false;
        const before = $from.parent.textBetween(
          Math.max(0, $from.parentOffset - 1),
          $from.parentOffset,
        );
        if (before && !/\s/.test(before)) return false;
        view.dispatch(view.state.tr.insertText(text, from, to).setMeta(slashKey, { open: from }));
        return true;
      },
      handleKeyDown(view, event) {
        const slash = slashKey.getState(view.state);
        if (!slash) return false;
        const list = choicesFor(view, slash.query);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (list.length) {
            const step = event.key === 'ArrowDown' ? 1 : list.length - 1;
            const index = (slash.index + step) % list.length;
            view.dispatch(view.state.tr.setMeta(slashKey, { index }));
          }
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          const choice = list[slash.index];
          if (!choice) {
            close(view);
            return false;
          }
          choose(view, choice);
          return true;
        }
        if (event.key === 'Escape') {
          close(view);
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        blur(view) {
          if (slashKey.getState(view.state)) close(view);
          return false;
        },
      },
    },
  });
}
