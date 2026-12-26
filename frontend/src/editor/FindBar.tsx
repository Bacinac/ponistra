import { CaseSensitive, ChevronDown, ChevronUp, Replace, Search, WholeWord, X } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { getJson } from '../api';
import { useI18n } from '../i18n';
import type { Context } from './command';
import { firstFrom, goToHit, hitPlace, markHits, type Found } from './finding';
import { outerOf } from './tableBase';
import { tablesOf } from './tablesPlugin';
import { Button, IconButton, Input } from '../controls';

const NONE: Found = { hits: [], more: false };
const WAIT_MS = 250;

/** Find and replace over the tab: its text, notes and every row of its tables, as the server
 * reads them, the hits marked in the text and the current one brought into view. */
export function FindBar({
  context,
  replacing,
  onClose,
}: {
  context: Context;
  replacing: boolean;
  onClose: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const view = outerOf(context.view);
  const { doc } = context;
  const fail = useEffectEvent((error: unknown) => context.fail(error));
  const { write, grids } = tablesOf(view.state);
  const tab = context.place.tab;
  const input = useRef<HTMLInputElement>(null);
  const shownFor = useRef('');
  const [text, setText] = useState(() => {
    const { from, to } = view.state.selection;
    const chosen = view.state.doc.textBetween(from, to);
    return chosen.includes('\n') ? '' : chosen;
  });
  const [by, setBy] = useState('');
  const [replace, setReplace] = useState(replacing && write !== null);
  const [cased, setCased] = useState(false);
  const [words, setWords] = useState(false);
  const [answer, setAnswer] = useState<Found & { sought: string }>({ ...NONE, sought: '' });
  const [current, setCurrent] = useState(0);
  const [changes, setChanges] = useState(0);
  const sought = `${text}\n${cased}\n${words}`;
  const searching = Boolean(text && tab);
  const [wasSearching, setWasSearching] = useState(searching);
  if (searching !== wasSearching) {
    setWasSearching(searching);
    if (!searching) setAnswer({ ...NONE, sought });
  }
  const found = useMemo(
    () => (searching ? answer : { ...NONE, sought }),
    [searching, answer, sought],
  );
  const total = found.hits.length;
  const at = Math.min(current, total - 1);
  const hit = at >= 0 ? found.hits[at] : undefined;

  const [offered, setOffered] = useState({ replacing, write });
  if (offered.replacing !== replacing || offered.write !== write) {
    setOffered({ replacing, write });
    setReplace(replacing && write !== null);
  }

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [replacing]);

  useEffect(() => {
    const changed = () => setChanges((count) => count + 1);
    doc.on('update', changed);
    const unsubscribe = grids.subscribe(null, changed);
    return () => {
      doc.off('update', changed);
      unsubscribe();
    };
  }, [doc, grids]);

  useEffect(() => {
    if (!text || !tab) {
      shownFor.current = '';
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ text });
      if (cased) query.set('case', '1');
      if (words) query.set('words', '1');
      getJson<Found>(`/api/tabs/${tab}/found?${query}`).then((next) => {
        if (!live) return;
        if (shownFor.current !== sought) {
          shownFor.current = sought;
          const first = firstFrom(view.state.doc, next.hits, view.state.selection.from);
          setCurrent(first);
          if (next.hits[first]) goToHit(view, next.hits[first]);
        }
        setAnswer({ ...next, sought });
      }, fail);
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, cased, words, changes, tab, sought, view]);

  useEffect(() => {
    if (!view.isDestroyed) markHits(view, found.hits, at);
  }, [view, found, at]);

  useEffect(
    () => () => {
      if (!view.isDestroyed) markHits(view, [], -1);
    },
    [view],
  );

  function go(step: number) {
    if (!total) return;
    const next = (at + step + total) % total;
    setCurrent(next);
    goToHit(view, found.hits[next]);
  }

  function substitute(place: object) {
    if (!write || !text) return;
    write([{ op: 'substitute', find: text, by, case: cased, words, ...place }]);
    // The button pressed is disabled once no hit is left, which would drop the focus out of the bar.
    if (document.activeElement instanceof HTMLButtonElement) input.current?.focus();
  }

  function close() {
    onClose();
    view.focus();
  }

  function escaped(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  const count = !text
    ? ''
    : total
      ? `${formatNumber(at + 1)} / ${formatNumber(total)}${found.more ? '+' : ''}`
      : found.sought === sought
        ? t('find.none')
        : '';

  return (
    <div
      role="search"
      onKeyDown={escaped}
      className="mt-2 flex flex-wrap items-center gap-1 rounded-2xl bg-panel px-3 py-1"
    >
      {write && (
        <IconButton
          label={t('find.showReplace')}
          aria-expanded={replace}
          onClick={() => setReplace(!replace)}
        >
          <Replace size={16} />
        </IconButton>
      )}
      <Search size={16} aria-hidden className="text-muted" />
      <Input
        ref={input}
        type="search"
        aria-label={t('find.label')}
        placeholder={t('find.label')}
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            go(event.shiftKey ? -1 : 1);
          }
        }}
        density="small"
        className="w-48"
      />
      <span aria-live="polite" className="min-w-16 text-center text-sm text-muted">
        {count}
      </span>
      <IconButton label={t('find.previous')} disabled={!total} onClick={() => go(-1)}>
        <ChevronUp size={16} />
      </IconButton>
      <IconButton label={t('find.next')} disabled={!total} onClick={() => go(1)}>
        <ChevronDown size={16} />
      </IconButton>
      <IconButton label={t('find.case')} aria-pressed={cased} onClick={() => setCased(!cased)}>
        <CaseSensitive size={16} />
      </IconButton>
      <IconButton label={t('find.words')} aria-pressed={words} onClick={() => setWords(!words)}>
        <WholeWord size={16} />
      </IconButton>
      {replace && (
        <>
          <span aria-hidden className="mx-1 h-5 w-px bg-line" />
          <Input
            aria-label={t('find.by')}
            placeholder={t('find.by')}
            autoComplete="off"
            spellCheck={false}
            value={by}
            onChange={(event) => setBy(event.target.value.replace(/\n/g, ''))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && hit && !hit.formula) {
                event.preventDefault();
                substitute(hitPlace(hit));
              }
            }}
            density="small"
            className="w-48"
          />
          <Button disabled={!hit || hit.formula} onClick={() => hit && substitute(hitPlace(hit))}>
            {t('find.replace')}
          </Button>
          <Button disabled={!total} onClick={() => substitute({})} tone="primary">
            {t('find.replaceAll')}
          </Button>
        </>
      )}
      <IconButton label={t('find.close')} onClick={close} className="ml-auto">
        <X size={16} />
      </IconButton>
    </div>
  );
}
