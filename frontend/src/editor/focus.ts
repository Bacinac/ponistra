import type { EditorView } from 'prosemirror-view';

const pressed = new WeakSet<EditorView>();

/** A view pressed with a pointer takes the focus with the caret where it was pressed. */
export function pressedOn(view: EditorView): void {
  pressed.add(view);
  addEventListener('pointerup', () => pressed.delete(view), { once: true, capture: true });
}

/** A view given the focus, as a closed menu or dialog gives it back, puts its own selection
 * there at once: the browser places the caret at the start of the text, or nowhere, and
 * ProseMirror puts its selection back only 20 ms later, after taking the browser's when that
 * comes first; keys typed in between write nothing or land at the start. A press of a pointer
 * places the caret itself, and putting the old selection back would undo it. */
export function selectOnFocus(view: EditorView): void {
  if (!pressed.has(view)) view.focus();
}
