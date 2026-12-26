import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import remarkGfm from 'remark-gfm';
import { Brand } from './Brand';
import { HelpContents, HelpOverview } from './helpParts';
import { screenArticle, type HelpScreen } from './helpScreens';
import { useI18n, type Language } from './i18n';
import type { MessageKey } from './i18n/hr';
import { shortcutLabel } from './keys';
import { IconLink } from './controls';

/** Where the help is built into a page a machine serves itself: its own page (https://<machine>),
    shown in Computers at /computers/:id, and the desktop's seat screen. */
export type HelpPlace = 'machine' | 'seat';

export interface Written {
  order: number;
  audience: 'everyone' | 'admin';
  covers?: string[];
}

/** One section's articles as its folder holds them, by path: `<slug>.json` and `<slug>.<lang>.md`. */
export interface HelpFiles {
  section: string;
  records: Record<string, Written>;
  texts: Record<string, string>;
}

const MACHINE = '/computers/:id';
const LABEL = /\{t:([^}\s]+)\}/g;
const KEYS = /\{k:([^}\s]+)\}/g;
const SHOT = /!\[[^\]]*\]\(shot:[\w-]+\)\n*/g;

interface Embedded {
  id: string;
  order: number;
  screens: string[];
  texts: Record<Language, string>;
}

function screensOf(place: HelpPlace, covers: string[]): string[] {
  return covers.flatMap((cover) => {
    if (place === 'seat') return cover.startsWith('seat:') ? [cover.slice(5)] : [];
    const route = cover.slice('route:'.length);
    if (!cover.startsWith('route:') || (route !== MACHINE && !route.startsWith(`${MACHINE}/`))) {
      return [];
    }
    return [route.slice(MACHINE.length) || '/'];
  });
}

function articlesOf(place: HelpPlace, files: HelpFiles): Embedded[] {
  return Object.entries(files.records)
    .filter(([, record]) => place === 'machine' || record.audience === 'everyone')
    .map(([path, record]) => {
      const stem = path.slice(0, -'.json'.length);
      return {
        id: `${files.section}/${stem.slice(stem.lastIndexOf('/') + 1)}`,
        order: record.order,
        screens: screensOf(place, record.covers ?? []),
        texts: { hr: files.texts[`${stem}.hr.md`], en: files.texts[`${stem}.en.md`] },
      };
    })
    .sort((one, other) => one.order - other.order || one.id.localeCompare(other.id));
}

/** An article's title, the paragraph under it and the rest, as the library splits them. */
function parts(text: string): [title: string, summary: string, body: string] {
  const [title = '', summary = '', ...rest] = text.split('\n\n');
  return [title.replace(/^# /, ''), summary.split(/\s+/).join(' '), rest.join('\n\n')];
}

export function EmbeddedHelp({ place, files }: { place: HelpPlace; files: HelpFiles }) {
  const { t, language } = useI18n();
  const { section, article } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  // Where the help was opened from, for its close to go back to; the page's root after a reload.
  const [back, setBack] = useState(from ?? '/');
  if (from !== null && from !== back) setBack(from);
  const articles = useMemo(() => articlesOf(place, files), [place, files]);
  const plain = (text: string) => text.replace(LABEL, (_, key) => t(key as MessageKey));
  if (!article && from !== null) {
    const screens: HelpScreen[] = articles.flatMap((each) =>
      each.screens.map((path) => ({ path, article: each.id })),
    );
    const found = screenArticle(screens, from);
    return <Navigate to={found ? `/help/${found}` : '/help'} replace />;
  }
  const listed = articles.map((each) => {
    const [title, summary] = parts(each.texts[language]);
    return { id: each.id, title: plain(title), summary: plain(summary) };
  });
  const sections = [
    {
      id: files.section,
      title: t(`help.section.${files.section}` as MessageKey),
      articles: listed,
    },
  ];
  const id = section && article ? `${section}/${article}` : null;
  const shown = articles.find((each) => each.id === id);
  if (id && !shown) return <Navigate to="/help" replace />;
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex flex-col gap-4 border-b border-line bg-panel px-3 py-4 md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="px-2">
          <Brand compact />
        </div>
        <HelpContents sections={sections} />
      </aside>
      <main className="w-full min-w-0 px-6 py-8">
        <header className="mb-2 flex items-start justify-between gap-4">
          <h1 className="text-lg font-semibold">
            {shown ? plain(parts(shown.texts[language])[0]) : t('help.title')}
          </h1>
          <IconLink label={t('frame.close')} to={back} className="shrink-0">
            <X size={16} aria-hidden />
          </IconLink>
        </header>
        {shown ? (
          <Article
            text={shown.texts[language]}
            known={new Set(articles.map((each) => each.id))}
            plain={plain}
          />
        ) : (
          <HelpOverview sections={sections} />
        )}
      </main>
    </div>
  );
}

function Article({
  text,
  known,
  plain,
}: {
  text: string;
  known: Set<string>;
  plain: (text: string) => string;
}) {
  const { t } = useI18n();
  const [, summary, body] = parts(text);
  const marked = body
    .replace(SHOT, '')
    .replace(LABEL, (_, key) => `**${t(key as MessageKey)}**`)
    .replace(KEYS, (_, keys) => `[${shortcutLabel(keys)}](kbd:)`);
  // A link leads only where this page can go: an article built into it, or out of it on the web.
  // Ponistra's own pages and its other sections' articles are not here, so their text stays.
  const components: Components = {
    a: ({ href = '', children }) => {
      if (href === 'kbd:') return <kbd>{children}</kbd>;
      if (href.startsWith('help:') && known.has(href.slice(5))) {
        return <Link to={`/help/${href.slice(5)}`}>{children}</Link>;
      }
      if (/^https?:\/\//.test(href)) {
        return (
          <a href={href} target="_blank" rel="noreferrer">
            {children}
          </a>
        );
      }
      return <>{children}</>;
    },
  };
  return (
    <>
      <p className="ponistra-help-summary">{plain(summary)}</p>
      <div className="ponistra-help">
        <Markdown remarkPlugins={[remarkGfm]} components={components} urlTransform={(url) => url}>
          {marked}
        </Markdown>
      </div>
    </>
  );
}
