import { useEffect, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from './i18n';
import { ContextMenuArea } from './menu';
import { plainClick, useMenuPress } from './press';
import {
  dropPlace,
  listedHeadings,
  tabDepths,
  tabLabel,
  type Drop,
  type OutlineStore,
  type Place,
} from './tabs';
import type { Tab } from './tree';

function dropOf(event: DragEvent<HTMLElement>): Drop {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  const y = (event.clientY - top) / height;
  return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside';
}

function lineAt(place: Place, depth: Map<string, number>): number {
  return place.parent ? depth.get(place.parent)! + 1 : 0;
}

const TAB = 'application/x-ponistra-tab';

let dragged: string | null = null;

const ROW = 24;

function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

export function Headings({
  store,
  href,
  indent,
}: {
  store: OutlineStore;
  href: (block: string) => string;
  indent: number;
}) {
  const { t } = useI18n();
  const outline = useSyncExternalStore(store.subscribe, store.get);
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [room, setRoom] = useState(Infinity);
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const current = outline?.current ?? null;

  useEffect(() => {
    const scroller = list && scrollerOf(list);
    if (!scroller) return;
    const measure = () => setRoom(scroller.clientHeight);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(scroller);
    return () => watcher.disconnect();
  }, [list]);

  useEffect(() => {
    list?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: 'nearest' });
  }, [list, current]);

  if (!outline?.headings.length) return null;
  const whole = outline.headings.length * ROW <= room;
  const listed = listedHeadings(outline.headings, current, chosen, whole);
  const top = Math.min(...outline.headings.map(({ level }) => level));
  return (
    <ul ref={setList} aria-label={t('tab.headings')} style={{ paddingLeft: `${indent}rem` }}>
      {listed.map(({ heading, branch, open }) => (
        <li
          key={heading.id}
          style={{ paddingLeft: `${(heading.level - top) * 0.75}rem` }}
          className="flex items-center"
        >
          <Link
            to={href(heading.id)}
            aria-expanded={branch && !whole ? open : undefined}
            onClick={(event) => {
              if (!branch || whole || !plainClick(event)) return;
              const here = heading.id === current;
              if (here) event.preventDefault();
              setChosen((now) => {
                const next = new Map(now);
                if (here) next.set(heading.id, !open);
                else next.delete(heading.id);
                return next;
              });
            }}
            aria-current={heading.id === current ? 'location' : undefined}
            className="block min-w-0 flex-1 truncate rounded px-2 py-0.5 text-sm leading-5 text-muted hover:bg-hover hover:text-ink aria-[current=location]:font-medium aria-[current=location]:text-ink"
          >
            {heading.number && <span className="tabular-nums">{heading.number} </span>}
            {heading.text}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TabList<T extends Tab>({
  tabs,
  current,
  href,
  menu,
  outline,
  onMove,
}: {
  tabs: T[];
  current?: T;
  href: (tab: T) => string;
  /** The tab's menu, opened by a right click or a long press on it. */
  menu?: (tab: T) => ReactNode;
  /** The open tab's headings, listed under it, each leading to its block. */
  outline?: { store: OutlineStore; href: (block: string) => string };
  /** Given, the tabs are dragged into a new order or under one another. */
  onMove?: (tab: T, place: Place) => void;
}) {
  const { t } = useI18n();
  const depth = tabDepths(tabs);
  const press = useMenuPress();
  const [target, setTarget] = useState<{
    id: string;
    drop: Drop;
    place: Place;
  } | null>(null);

  const dragging = (event: DragEvent<HTMLElement>, tab: T) => {
    if (!dragged || !event.dataTransfer.types.includes(TAB)) return null;
    const drop = dropOf(event);
    const place = dropPlace(tabs, dragged, tab, drop);
    return place && { drop, place };
  };

  return (
    <nav aria-label={t('tab.list')} className="flex flex-col gap-0.5">
      {tabs.map((tab) => {
        const indent = depth.get(tab.id)!;
        const shown = target?.id === tab.id ? target : null;
        const drop = shown?.drop;
        const link = (
          <Link
            {...(menu ? press : {})}
            to={href(tab)}
            draggable={onMove ? false : undefined}
            aria-current={tab.id === current?.id ? 'page' : undefined}
            className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-hover aria-[current=page]:bg-selected aria-[current=page]:font-semibold ${menu ? 'select-none [-webkit-touch-callout:none]' : ''}`}
          >
            <span className="truncate">{tabLabel(tab, t)}</span>
          </Link>
        );
        return (
          <div key={tab.id} className="flex flex-col gap-0.5">
            <div
              draggable={Boolean(onMove)}
              onDragStart={
                onMove &&
                ((event) => {
                  dragged = tab.id;
                  event.dataTransfer.clearData();
                  event.dataTransfer.setData(TAB, tab.id);
                  event.dataTransfer.effectAllowed = 'move';
                })
              }
              onDragEnd={() => {
                dragged = null;
                setTarget(null);
              }}
              onDragOver={(event) => {
                const over = dragging(event, tab);
                setTarget((now) =>
                  now?.id === tab.id && now.drop === over?.drop
                    ? now
                    : over && { id: tab.id, ...over },
                );
                if (!over) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setTarget(null);
                }
              }}
              onDrop={(event) => {
                const over = dragging(event, tab);
                setTarget(null);
                if (!over) return;
                event.preventDefault();
                const moving = tabs.find(({ id }) => id === dragged)!;
                onMove?.(moving, over.place);
              }}
              style={{ paddingLeft: `${indent}rem` }}
              className={`relative flex items-center gap-1 rounded ${drop === 'inside' ? 'outline-2 -outline-offset-2 outline-focus' : ''}`}
            >
              {menu ? <ContextMenuArea items={menu(tab)}>{link}</ContextMenuArea> : link}
              {(drop === 'before' || drop === 'after') && (
                <span
                  aria-hidden
                  style={{ marginLeft: `${lineAt(shown!.place, depth)}rem` }}
                  className={`pointer-events-none absolute inset-x-0 h-0.5 rounded bg-focus ${drop === 'before' ? '-top-px' : '-bottom-px'}`}
                />
              )}
            </div>
            {outline && tab.id === current?.id && (
              <Headings store={outline.store} href={outline.href} indent={indent + 1} />
            )}
          </div>
        );
      })}
    </nav>
  );
}
