import { useInsertionEffect, useRef, type RefObject } from 'react';

/** A ref holding the value of the last committed render, for callbacks and views made once that
 * read it later. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  // Before any layout effect, children's included, as React updates an effect event's function.
  useInsertionEffect(() => {
    ref.current = value;
  });
  return ref;
}
