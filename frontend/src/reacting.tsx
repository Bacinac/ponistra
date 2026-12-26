import { EmojiDialog, ReactionItems } from './reactions';
import { useState, type ReactNode } from 'react';

/** The items of a menu that reacts with an emoji, and the dialog of the whole set they open. */
export function useReacting(onPick: (emoji: string) => void) {
  const [choosing, setChoosing] = useState(false);
  return {
    items: <ReactionItems onPick={onPick} onMore={() => setChoosing(true)} />,
    dialog: choosing ? <EmojiDialog onPick={onPick} onClose={() => setChoosing(false)} /> : null,
  } satisfies Record<string, ReactNode>;
}
