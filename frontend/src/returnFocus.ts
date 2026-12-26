import { useState } from 'react';

let settled: Element | null = null;
document.addEventListener('focusin', ({ target }) => {
  if (target instanceof Element && !target.closest('[role="menu"], [role="dialog"]')) {
    settled = target;
  }
});

// Radix returns focus only to a Dialog.Trigger, and these dialogs open without one. A dialog
// opened from a menu item goes back where focus was before the menu, as the item is gone.
export function useReturnFocus(): (event: Event) => void {
  const [openers] = useState(() => [document.activeElement, settled]);
  return (event) => {
    event.preventDefault();
    const back = openers.find((each) => each instanceof HTMLElement && each.isConnected);
    (back as HTMLElement | undefined)?.focus();
  };
}
