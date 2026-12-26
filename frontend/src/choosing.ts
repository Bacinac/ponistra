import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { between } from './explorer';
import { steady, useLongPress } from './press';

/** What the element that opens a row takes: a long press or a Ctrl-click starts the choice, a click
    or Space then adds to it, Shift a range. */
let toggled: EventTarget | null = null;
let opening = false;

export function rowOpener(
  press: ReturnType<typeof useLongPress>[0],
  pressed: () => boolean,
  many: number,
  toggle: (range: boolean) => void,
) {
  return {
    ...press(() => toggle(false)),
    draggable: false,
    onClick: (event: MouseEvent) => {
      if (opening) return;
      if (event.detail > 1 || pressed()) {
        event.preventDefault();
        return;
      }
      const choosing = many > 0 || event.ctrlKey || event.metaKey;
      toggled = choosing ? event.currentTarget : null;
      if (!choosing) return;
      event.preventDefault();
      steady(event.currentTarget, () => toggle(event.shiftKey));
    },
    onDoubleClick: (event: MouseEvent<HTMLElement>) => {
      if (toggled !== event.currentTarget) return;
      toggled = null;
      opening = true;
      event.currentTarget.click();
      opening = false;
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      toggle(event.shiftKey);
    },
  };
}

/** The keys of a list being chosen from. A menu or dialog opened from the list sends its keys here
    through its portal, and a field keeps its own. */
export function choiceKeys(
  event: KeyboardEvent,
  many: number,
  { clear, all, remove }: { clear: () => void; all: () => void; remove?: () => void },
) {
  const target = event.target as HTMLElement;
  if (!event.currentTarget.contains(target)) return;
  if (target.closest('input:not([type=checkbox]), textarea, select, [contenteditable]')) return;
  if (event.key === 'Escape' && many > 0) clear();
  if (event.key === 'Delete' && many > 0) remove?.();
  if (event.key === 'a' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    all();
  }
}

/** The rows chosen in a list: a long press or a Ctrl-click starts the choice, a click then adds to
    it, Shift a range; while nothing is chosen a click opens the row as before. */
export function useChoice<Id extends string | number>(ids: readonly Id[]) {
  const [picked, setPicked] = useState<ReadonlySet<Id>>(() => new Set());
  const [anchor, setAnchor] = useState<Id | null>(null);
  const [press, pressed] = useLongPress();
  const chosen = ids.filter((id) => picked.has(id));
  const many = chosen.length;
  const choose = (next: Iterable<Id>, from: Id | null = null) => {
    setPicked(new Set(next));
    setAnchor(from);
  };
  const toggle = (id: Id, range = false) => {
    const next = new Set(chosen);
    const on = !next.has(id);
    const reached = range && anchor !== null && ids.includes(anchor);
    for (const each of reached ? between([...ids], anchor, id) : [id]) {
      if (on) next.add(each);
      else next.delete(each);
    }
    choose(next, id);
  };
  return {
    chosen,
    many,
    anchor,
    has: (id: Id) => picked.has(id),
    choose,
    toggle,
    press,
    pressed,
    /** What the element that opens a row takes. */
    opener: (id: Id) => rowOpener(press, pressed, many, (range) => toggle(id, range)),
    onKeyDown: (event: KeyboardEvent, remove?: () => void) =>
      choiceKeys(event, many, { clear: () => choose([]), all: () => choose(ids), remove }),
    all: {
      every: many > 0 && many === ids.length,
      many,
      total: ids.length,
      onChange: () => choose(many > 0 && many === ids.length ? [] : ids),
      onAll: () => choose(ids),
      onInvert: () => choose(ids.filter((id) => !picked.has(id))),
      onClear: () => choose([]),
    } satisfies All,
  };
}

export type Choice<Id extends string | number> = ReturnType<typeof useChoice<Id>>;

export interface All {
  every: boolean;
  many: number;
  /** How many the whole list holds, which may be more than it has loaded. */
  total: number;
  onChange: () => void;
  onAll: () => void;
  onInvert: () => void;
  onClear: () => void;
}
