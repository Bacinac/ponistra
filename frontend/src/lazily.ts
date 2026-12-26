import { lazy, type ComponentType } from 'react';

/** A component in a chunk of its own, which the browser loads when it is first drawn. */
// oxlint-disable-next-line typescript/no-explicit-any -- React's lazy() bounds its component by ComponentType<any>; ComponentType<never>, the only other bound every component meets, it refuses
export function lazily<K extends string, M extends Record<K, ComponentType<any>>>(
  load: () => Promise<M>,
  name: K,
) {
  return lazy(async () => ({ default: (await load())[name] }));
}
