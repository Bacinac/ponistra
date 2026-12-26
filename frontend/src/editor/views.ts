import { baseKeymap } from 'prosemirror-commands';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { InputRule, inputRules } from 'prosemirror-inputrules';
import { keydownHandler, keymap } from 'prosemirror-keymap';
import type { Node } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import type { RefObject } from 'react';
import {
  defaultDeleteFilter,
  defaultProtectedNodes,
  ySyncPlugin,
  ySyncPluginKey,
  yUndoPlugin,
  yXmlFragmentToProseMirrorRootNode,
} from 'y-prosemirror';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import type { Desk } from '../commentsData';
import type { MessageKey } from '../i18n/hr';
import type { DocumentLocale } from '../tree';
import { blockIds } from './blocks';
import { clipboardSerializer, clipboardText, pastedHTML } from './clipboard';
import { GridClient, placesOf, type GridSource } from './grids';
import { History, historyIn, historyPlugin, ownUndo, type Undo } from './history';
import { commentsPlugin } from './comments';
import { ContentsView, type ContentsStore } from './contents';
import { writtenAtEnd } from './ends';
import { pressedOn, selectOnFocus } from './focus';
import type { ListStore } from './forms';
import { findingPlugin } from './finding';
import { foundPlugin } from './found';
import type { Context, Dialog, Place, Slides } from './command';
import { bindings, choices, inGroup } from './commands';
import { deckPlugin } from './deck';
import { imagePasting, ImageView } from './images';
import { pdfPasting, PdfBlockView } from './pdfs';
import { proposalsPlugin } from './proposals';
import { suggesting, type Proposer } from './suggesting';
import { ChartView } from './charts';
import { autolink, followLinks } from './links';
import { checkBoxes, listKeys, listMarkers, listRules } from './lists';
import { speakerKeys, speakerLabels } from './slides';
import { NO_NOTES, NoteList, notesPlugin, NoteView, type Counts, type TabNotes } from './notes';
import { numberIn, numberingPlugin, type Counters } from './numbering';
import { pagesPlugin } from './pages';
import { fieldView, partPlugin, type Parts } from './parts';
import { presence } from './presence';
import type { Run } from './runs';
import { decimalOf, tabStops } from './stops';
import { schema } from './schema';
import { slashMenu } from './slash';
import type { Styling } from './styling';
import { bodyOf } from './tab';
import { linesOf } from './tables';
import { cellOf, type Write } from './tableBase';
import { cellKeys, tablesPlugin } from './tablesPlugin';

const { heading } = schema.nodes;

const headingRule = new InputRule(/^(#{1,4})\s$/, (state, match, start, end) => {
  const $start = state.doc.resolve(start);
  const index = $start.index(-1);
  if (!$start.node(-1).canReplaceWith(index, index + 1, heading)) return null;
  return state.tr.delete(start, end).setBlockType(start, start, heading, (node) => ({
    id: node.attrs.id,
    level: match[1].length,
  }));
});

export interface Actions {
  /** The document's grids, which its tables' rows and cells are in. */
  grids: GridClient;
  open: (dialog: Dialog) => void;
  /** Opens the user's filter of the table's column. */
  filter: (table: string, col: string) => void;
  fail: (error: unknown) => void;
  ran: (run: Run) => void;
  consent: Context['consent'];
  follow: (href: string) => void;
  visitTab: Context['visitTab'];
  label: RefObject<(key: MessageKey) => string>;
  styling: RefObject<Styling>;
  place: Place;
  notes: RefObject<TabNotes | null>;
  numbers: RefObject<Counters>;
  desk: RefObject<Desk | null>;
  parts: RefObject<Parts | null>;
  slides: RefObject<Slides | null>;
  present: RefObject<Context['present']>;
  contents: ContentsStore;
  lists: ListStore;
  locale: RefObject<DocumentLocale>;
  /** Who proposes what the user writes, while the Suggesting mode is on. */
  proposer: RefObject<Proposer | null>;
  suggest: (on: boolean) => void;
}

function emptyHint(): Plugin {
  return new Plugin({
    props: {
      decorations({ doc }) {
        const only = doc.firstChild!;
        if (doc.childCount > 1 || !only.isTextblock || only.content.size) return null;
        return DecorationSet.create(doc, [
          Decoration.node(0, only.nodeSize, { class: 'ponistra-empty' }),
        ]);
      },
    },
  });
}

function writeBelow(): Plugin {
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousedown(view, event) {
          const { doc } = view.state;
          const last = doc.lastChild!;
          if (event.target !== view.dom || last.isTextblock || !view.editable) return false;
          const shown = view.nodeDOM(doc.content.size - last.nodeSize);
          if (
            !(shown instanceof HTMLElement) ||
            event.clientY < shown.getBoundingClientRect().bottom
          )
            return false;
          const end = doc.content.size;
          const tr = view.state.tr.insert(end, schema.nodes.paragraph.create());
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
          view.focus();
          event.preventDefault();
          return true;
        },
      },
    },
  });
}

/** On Windows Ctrl+Alt is AltGr, and with a letter the key names the character the layout puts
 * there (Ctrl+Alt+M is § on a Croatian keyboard), so those chords are matched by the key itself. */
function chords(bound: ReturnType<typeof bindings>): Plugin {
  const handle = keydownHandler(bound);
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
        if (!letter || !event.ctrlKey || !event.altKey) return false;
        const key = event.shiftKey ? letter : letter.toLowerCase();
        const { shiftKey, metaKey } = event;
        const named = new KeyboardEvent('keydown', {
          key,
          ctrlKey: true,
          altKey: true,
          shiftKey,
          metaKey,
        });
        return handle(view, named);
      },
    },
  });
}

function commandKeys(
  where: 'text' | 'note' | 'table' | 'part',
  context: (view: EditorView) => Context,
): Plugin[] {
  const bound = bindings(where, context);
  return [keymap(bound), chords(bound)];
}

/** A note's own editor: the document's keys that apply in a note, and no paragraphs. */
function notePlugins(
  context: (view: EditorView) => Context,
  follow: (href: string) => void,
  lists: ListStore,
  proposer: () => Proposer | null,
) {
  return [
    new Plugin({ props: { clipboardSerializer: clipboardSerializer(lists) } }),
    ...commandKeys('note', context),
    keymap({ Enter: () => true, 'Shift-Enter': () => true }),
    keymap(baseKeymap),
    followLinks(follow),
    writtenAtEnd(),
    proposalsPlugin(),
    suggesting(proposer),
  ];
}

/** What the undo commands take back in an editor: a light cell's own typing while it has any,
 * else the history of the editor the view writes into. */
export function undoOf(view: EditorView, main: Undo): Undo {
  const cell = cellOf(view);
  if (cell?.light) {
    const own = ownUndo(view);
    if (own.canUndo() || own.canRedo()) return own;
  }
  return historyIn((cell?.table.outer ?? view).state) ?? main;
}

/** A history over the Yjs text of `doc` the editor writes, and the edits of the grids it sends
 * with `write`, as the tab `tab` names them, or the headers and footers with null. */
function historyOver(
  type: Y.XmlFragment,
  grids: GridClient,
  tab: () => string | null,
  fail: (error: unknown) => void,
): { manager: Y.UndoManager; history: History; write: Write } {
  const doc = type.doc!;
  const manager = new Y.UndoManager([type], {
    trackedOrigins: new Set([ySyncPluginKey]),
    deleteFilter: (item) => defaultDeleteFilter(item, defaultProtectedNodes),
    captureTransaction: (transaction) => transaction.meta.get('addToHistory') !== false,
  });
  const history = new History(manager, () => ({ client: grids, doc }), fail);
  const write: Write = (operations, written) => {
    const { token, answer } = grids.do(tab(), operations, { doc, written });
    history.wrote(token);
    answer.catch(fail);
  };
  return { manager, history, write };
}

/** A header's or a footer's own editor over its part of the document's own state: the document's
 * keys that apply there, and an undo of its own. */
export function partView(
  host: HTMLElement,
  fragment: Y.XmlFragment,
  options: {
    context: (view: EditorView) => Context;
    value: (kind: string) => string;
    decimal: () => string;
    onState: (view: EditorView) => void;
    actions: Actions;
  },
): EditorView {
  const { actions } = options;
  const { manager, history, write } = historyOver(
    fragment,
    actions.grids,
    () => null,
    actions.fail,
  );
  const context = (view: EditorView): Context => ({
    ...options.context(view),
    history: undoOf(view, history),
  });
  return new EditorView(host, {
    state: EditorState.create({
      schema,
      plugins: [
        ySyncPlugin(fragment),
        yUndoPlugin({ undoManager: manager }),
        historyPlugin(history),
        tablesPlugin({
          doc: fragment.doc!,
          grids: actions.grids,
          write,
          history,
          tab: () => null,
          inner: cellPlugins(context, actions),
          nodeViews: { field: fieldView(options.value) },
          onCell: options.onState,
          filtering: actions.filter,
          label: () => actions.label.current,
          locale: () => actions.locale.current,
          fail: actions.fail,
        }),
        partPlugin(),
        ...commandKeys('part', context),
        keymap(baseKeymap),
        tabStops(options.decimal),
        proposalsPlugin(),
      ],
    }),
    nodeViews: { field: fieldView(options.value) },
    dispatchTransaction(this: EditorView, tr: Transaction) {
      this.updateState(this.state.apply(tr));
      options.onState(this);
    },
    handleDOMEvents: {
      pointerdown: (view) => {
        pressedOn(view);
        return false;
      },
      focus: (view) => {
        selectOnFocus(view);
        options.onState(view);
        return false;
      },
    },
  });
}

/** A cell's own editor: the document's keys that apply in a cell, and the cell's way out. */
function cellPlugins(context: (view: EditorView) => Context, actions: Actions): Plugin[] {
  return [
    new Plugin({
      props: {
        clipboardSerializer: clipboardSerializer(actions.lists),
        clipboardTextSerializer: clipboardText(actions.lists),
        transformPastedHTML: pastedHTML,
      },
    }),
    inputRules({ rules: [...listRules, autolink] }),
    cellKeys(),
    keymap(listKeys),
    ...commandKeys('table', context),
    keymap(baseKeymap),
    imagePasting(() => ({
      document: actions.place.document,
      fail: actions.fail,
      label: actions.label.current,
    })),
    listMarkers(actions.lists),
    checkBoxes(),
    followLinks(actions.follow),
    gapCursor(),
    writtenAtEnd(),
    tabStops(() => decimalOf(actions.locale.current)),
    proposalsPlugin(),
    suggesting(() => actions.proposer.current),
  ];
}

export function editingPlugins(
  doc: Y.Doc,
  actions: Actions,
  list: NoteList | null = null,
  onInner: (view: EditorView) => void = () => {},
): Plugin[] {
  const { grids } = actions;
  const { manager, history, write } = historyOver(
    bodyOf(doc),
    grids,
    () => actions.place.tab,
    actions.fail,
  );
  const context = (view: EditorView): Context => ({
    view,
    doc,
    history: undoOf(view, history),
    styling: actions.styling.current,
    place: actions.place,
    notes: actions.notes.current,
    desk: actions.desk.current,
    parts: actions.parts.current,
    slides: actions.slides.current,
    present: actions.present.current,
    lists: actions.lists,
    open: actions.open,
    written: () => actions.grids.answeredAll(),
    ran: actions.ran,
    consent: actions.consent,
    fail: actions.fail,
    label: actions.label.current,
    suggesting: actions.proposer.current !== null,
    suggest: actions.suggest,
    visitTab: actions.visitTab,
  });
  return [
    yUndoPlugin({ undoManager: manager }),
    historyPlugin(history),
    tablesPlugin({
      doc,
      grids,
      write,
      history,
      tab: () => actions.place.tab,
      inner: cellPlugins(context, actions),
      nodeViews: {
        image: (node, view, getPos) =>
          new ImageView(node, view, getPos, actions.label.current('image.waiting')),
        contents: (node, view) =>
          new ContentsView(node, view, actions.contents, () => actions.label.current),
      },
      onCell: onInner,
      filtering: actions.filter,
      label: () => actions.label.current,
      locale: () => actions.locale.current,
      fail: actions.fail,
    }),
    slashMenu((view, query) =>
      choices(inGroup('insert'), context(view), actions.label.current, query),
    ),
    inputRules({ rules: [headingRule, ...listRules, autolink] }),
    keymap(listKeys),
    keymap(speakerKeys),
    ...commandKeys('text', context),
    keymap(baseKeymap),
    speakerLabels(() => actions.label.current('command.speakerNotes')),
    pdfPasting(() => ({
      document: actions.place.document,
      fail: actions.fail,
      label: actions.label.current,
    })),
    imagePasting(() => ({
      document: actions.place.document,
      fail: actions.fail,
      label: actions.label.current,
    })),
    blockIds(),
    notesPlugin({
      list,
      inner: notePlugins(context, actions.follow, actions.lists, () => actions.proposer.current),
      offset: actions.notes.current?.offset ?? NO_NOTES,
    }),
    listMarkers(actions.lists),
    tabStops(() => decimalOf(actions.locale.current)),
    numberingPlugin(actions.styling.current, actions.numbers.current, grids),
    checkBoxes(),
    followLinks(actions.follow),
    emptyHint(),
    writeBelow(),
    dropCursor({ color: 'var(--focus)' }),
    gapCursor(),
    writtenAtEnd(),
    proposalsPlugin(),
    suggesting(
      () => actions.proposer.current,
      linesOf(grids),
      (table) => {
        const grid = grids.grid(table.attrs.id);
        if (grid) void grids.rowIds(grid.table, placesOf(0, grid.rowCount - 1));
        actions.fail(new Error(actions.label.current('table.loading')));
      },
    ),
  ];
}

export function liveView(
  host: HTMLElement,
  doc: Y.Doc,
  awareness: Awareness,
  options: {
    /** Where the tab's notes are listed, under its text. */
    notes: HTMLElement | null;
    editable: () => boolean;
    onState: (state: EditorState) => void;
    onFocus: (focused: boolean) => void;
    /** A note's or a cell's own editor took the focus or changed its state. */
    onInner: (view: EditorView) => void;
    actions: Actions;
  },
): EditorView {
  const list =
    options.notes &&
    new NoteList(options.notes, {
      label: () => options.actions.label.current,
      onNote: options.onInner,
    });
  const numberOf = (block: Node) => numberIn(view.state, block);
  const view: EditorView = new EditorView(host, {
    state: EditorState.create({
      schema,
      plugins: [
        ySyncPlugin(bodyOf(doc)),
        ...presence(awareness, () => options.actions.label.current),
        foundPlugin(),
        findingPlugin(),
        pagesPlugin(),
        deckPlugin(),
        commentsPlugin((thread) => options.actions.desk.current?.show(thread)),
        ...editingPlugins(doc, options.actions, list, options.onInner),
      ],
    }),
    editable: options.editable,
    nodeViews: {
      image: (node, view, getPos) =>
        new ImageView(node, view, getPos, options.actions.label.current('image.waiting')),
      pdf: (node, view, getPos, decorations) =>
        new PdfBlockView(node, view, getPos, decorations, {
          waiting: options.actions.label.current('pdf.waiting'),
          unshown: options.actions.label.current('pdf.unshown'),
          printing: false,
        }),
      footnote: (node, view, getPos) => new NoteView(node, view, getPos),
      contents: (node, view) =>
        new ContentsView(node, view, options.actions.contents, () => options.actions.label.current),
      chart: (node, view) =>
        new ChartView(node, doc, {
          label: () => options.actions.label.current,
          locale: () => options.actions.locale.current,
          edit: () => view.editable && options.actions.open('chart'),
        }),
    },
    clipboardSerializer: clipboardSerializer(options.actions.lists, numberOf),
    clipboardTextSerializer: clipboardText(options.actions.lists, numberOf),
    transformPastedHTML: pastedHTML,
    handleDOMEvents: {
      pointerdown: (view) => {
        pressedOn(view);
        return false;
      },
      focus: (view) => {
        selectOnFocus(view);
        options.onFocus(true);
        return false;
      },
      blur: () => {
        options.onFocus(false);
        return false;
      },
    },
    // The sync plugin dispatches while the view is still being constructed, and the cursor
    // plugin from a timer that can fire after it is destroyed.
    dispatchTransaction(this: EditorView, transaction: Transaction) {
      if (this.isDestroyed) return;
      const next = this.state.apply(transaction);
      this.updateState(next);
      options.onState(next);
    },
  });
  return view;
}

/** A tab's text as saved, for reading only, `plugins` before the rest. */
export function savedView(
  host: HTMLElement,
  saved: Y.Doc,
  options: {
    /** The tab the text is, and where its tables' grids are. */
    tab: string;
    grids: GridSource;
    /** Its tables laid out whole for paper. */
    paper?: boolean;
    notes: HTMLElement;
    styling: Styling;
    lists: ListStore;
    start: Counters;
    offset: Counts;
    follow: (href: string) => void;
    contents: ContentsStore;
    label: RefObject<(key: MessageKey) => string>;
    locale: RefObject<DocumentLocale>;
    plugins: readonly Plugin[];
    /** Leaves each PDF page's place for the server to put the page in. */
    printing?: boolean;
    onState?: (state: EditorState) => void;
  },
): EditorView {
  const { lists, follow, contents, label, locale } = options;
  const list = new NoteList(options.notes, { label: () => label.current, onNote: () => {} });
  const numberOf = (block: Node) => numberIn(view.state, block);
  const view: EditorView = new EditorView(host, {
    state: EditorState.create({
      doc: yXmlFragmentToProseMirrorRootNode(bodyOf(saved), schema),
      plugins: [
        ...options.plugins,
        listMarkers(lists),
        tabStops(() => decimalOf(locale.current)),
        numberingPlugin(options.styling, options.start, options.grids),
        followLinks(follow),
        notesPlugin({
          list,
          inner: [followLinks(follow), proposalsPlugin()],
          offset: options.offset,
        }),
        proposalsPlugin(),
        tablesPlugin({
          doc: saved,
          grids: options.grids,
          write: null,
          history: null,
          tab: () => options.tab,
          paper: options.paper,
          inner: [
            listMarkers(lists),
            followLinks(follow),
            tabStops(() => decimalOf(locale.current)),
            proposalsPlugin(),
          ],
          nodeViews: {
            contents: (node, view) => new ContentsView(node, view, contents, () => label.current),
          },
          onCell: () => {},
          label: () => label.current,
          locale: () => locale.current,
          fail: (error) => {
            throw error;
          },
        }),
      ],
    }),
    editable: () => false,
    nodeViews: {
      pdf: (node, view, getPos, decorations) =>
        new PdfBlockView(node, view, getPos, decorations, {
          waiting: label.current('pdf.waiting'),
          unshown: label.current('pdf.unshown'),
          printing: Boolean(options.printing),
        }),
      footnote: (node, view, getPos) => new NoteView(node, view, getPos),
      contents: (node, view) => new ContentsView(node, view, contents, () => label.current),
      chart: (node) =>
        new ChartView(node, saved, { label: () => label.current, locale: () => locale.current }),
    },
    clipboardSerializer: clipboardSerializer(lists, numberOf),
    clipboardTextSerializer: clipboardText(lists, numberOf),
    dispatchTransaction(this: EditorView, transaction: Transaction) {
      if (this.isDestroyed) return;
      const next = this.state.apply(transaction);
      this.updateState(next);
      options.onState?.(next);
    },
  });
  return view;
}
