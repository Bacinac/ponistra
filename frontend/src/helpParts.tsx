import { Link, matchRoutes, NavLink } from 'react-router';
import { SectionLabel } from './headed';
import { useI18n } from './i18n';
import type { HelpResult } from './search';
import { sideRow, TOUCH } from './styles';

export interface HelpSection {
  id: string;
  title: string;
  articles: HelpResult[];
}

/** A screen F1 opens an article from, by the route it is drawn at. */
export interface HelpScreen {
  path: string;
  article: string;
}

/** The article about the screen at `pathname`: of the screens it falls under, the most particular,
    so `/computers/:id/guests` before `/computers/:id` and `/computers/alarms` before both. */
export function screenArticle(screens: HelpScreen[], pathname: string): string | null {
  const found = matchRoutes(screens, pathname);
  return found ? found[found.length - 1].route.article : null;
}

export function HelpContents({ sections }: { sections: HelpSection[] }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('help.title')} className="flex flex-col gap-4">
      {sections.map((section) => (
        <section key={section.id} className="flex flex-col gap-0.5">
          <div className="px-2">
            <SectionLabel>{section.title}</SectionLabel>
          </div>
          {section.articles.map((article) => (
            <NavLink key={article.id} to={`/help/${article.id}`} className={sideRow}>
              <span className="truncate">{article.title}</span>
            </NavLink>
          ))}
        </section>
      ))}
    </nav>
  );
}

export function HelpOverview({ sections }: { sections: HelpSection[] }) {
  return (
    <div className="ponistra-help">
      {sections.map((section) => (
        <section key={section.id}>
          <h2>{section.title}</h2>
          <ul className="ponistra-help-articles">
            {section.articles.map((article) => (
              <li key={article.id}>
                <Link to={`/help/${article.id}`} className={`${TOUCH} inline-flex items-center`}>
                  {article.title}
                </Link>
                <p>{article.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
