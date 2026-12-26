import type { Node } from 'prosemirror-model';
import { useMemo } from 'react';
import { yXmlFragmentToProseMirrorRootNode } from 'y-prosemirror';
import * as Y from 'yjs';
import type { DocumentLocale, Tab } from '../tree';
import type { GridSource } from './grids';
import { useWrittenDate } from './formats';
import { formatsOf, savedLists, type ListStore } from './forms';
import { schema } from './schema';
import { firstsOf, runOf, type Shown } from './show';
import { templateOf, type Template } from './slides';
import { stylingOf, useStylesheet, type Styling } from './styling';
import { bodyOf } from './tab';

/** The document as a show reads it: saved, every tab's slides in reading order. */
export interface Shows {
  own: Y.Doc;
  grids: GridSource;
  ids: string[];
  tabs: { id: string; saved: Y.Doc; doc: Node }[];
  run: Shown[];
  firsts: Record<string, number>;
  styling: Styling;
  lists: ListStore;
  template: Template;
  locale: DocumentLocale;
  date: string;
  scope: string;
  sheet: string;
}

export function useShows(
  own: Uint8Array,
  tabs: readonly Pick<Tab, 'id'>[],
  states: readonly Uint8Array[],
  grids: GridSource,
  locale: DocumentLocale,
): Shows {
  const read = useMemo(() => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, own);
    const shown = tabs.map(({ id }, at) => {
      const saved = new Y.Doc();
      Y.applyUpdate(saved, states[at]);
      return { id, saved, doc: yXmlFragmentToProseMirrorRootNode(bodyOf(saved), schema) };
    });
    const run = runOf(shown);
    return {
      own: doc,
      grids,
      ids: tabs.map(({ id }) => id),
      tabs: shown,
      run,
      firsts: firstsOf(run),
      styling: stylingOf(doc),
      lists: savedLists(formatsOf(doc)),
      template: templateOf(doc),
    };
  }, [own, tabs, states, grids]);
  const { scope, sheet } = useStylesheet(read.styling);
  const date = useWrittenDate(locale);
  return useMemo(
    () => ({ ...read, locale, date, scope, sheet }),
    [read, locale, date, scope, sheet],
  );
}
