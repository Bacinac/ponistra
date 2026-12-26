import { matchRoutes } from 'react-router';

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
