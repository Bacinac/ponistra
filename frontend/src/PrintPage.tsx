import { lazy, Suspense, useCallback, useEffect } from 'react';
import { useParams } from 'react-router';
import { idIn } from './address';
import type { MeasuredSlide } from './editor/deck';
import { sent, unprinted, type Printed } from './printing';
import { useSaved } from './saved';
import { nodeHref } from './tree';
import { Failure } from './treeParts';

const PrintedDocument = lazy(() => import('./editor/Printed'));
const LaidSlides = lazy(() => import('./editor/Laid'));

const READY = 'ready';

/** The document's pages for the browser to print, without the app's frame: the page it is framed
 * in hears when they are laid out, and so does a headless browser saving or counting them, from the
 * body's `data-printed`, with each tab's count of pages in its `data-pages`; one saving a long
 * document a run of pages at a time names the run in its `data-range`. */
export function PrintPage() {
  const nodeId = idIn(useParams().node) ?? '';
  const { placement, own, states, grids, error } = useSaved(nodeId, 'print');
  const tell = useCallback((message: Printed) => {
    if (window.parent !== window) window.parent.postMessage(message, location.origin);
  }, []);
  const title = placement?.node.title;

  useEffect(() => {
    if (title !== undefined) document.title = title;
  }, [title]);

  useEffect(() => {
    if (!error) return;
    unprinted();
    tell({ printed: nodeId, error: sent(error) });
  }, [error, nodeId, tell]);

  const ready = useCallback(
    (pages: Record<string, number>) => {
      if (document.body.dataset.printed === READY) return;
      document.body.dataset.pages = JSON.stringify(pages);
      document.body.dataset.printed = READY;
      tell({ printed: nodeId });
    },
    [nodeId, tell],
  );

  if (error) return <Failure error={error} />;
  if (!placement || !own || !states || !grids) return null;
  const { node, tabs } = placement;
  return (
    <Suspense fallback={null}>
      <PrintedDocument
        own={own}
        tabs={tabs}
        states={states}
        grids={grids}
        home={nodeHref(node)}
        title={node.title}
        locale={node.locale}
        onReady={ready}
      />
    </Suspense>
  );
}

/** The document's slides laid out for the printer to read where each box and block shows, for a
 * PowerPoint file: the body's `data-printed` tells when, and `data-slides` each tab's slides
 * measured, by the tab's id. */
export function SlidesPrintPage() {
  const nodeId = idIn(useParams().node) ?? '';
  const { placement, own, states, grids, error } = useSaved(nodeId, 'slides');

  useEffect(() => {
    if (error) unprinted();
  }, [error]);

  const ready = useCallback((slides: Record<string, MeasuredSlide[]>) => {
    if (document.body.dataset.printed === READY) return;
    document.body.dataset.slides = JSON.stringify(slides);
    document.body.dataset.printed = READY;
  }, []);

  if (error) return <Failure error={error} />;
  if (!placement || !own || !states || !grids) return null;
  return (
    <Suspense fallback={null}>
      <LaidSlides
        own={own}
        tabs={placement.tabs}
        states={states}
        grids={grids}
        locale={placement.node.locale}
        onReady={ready}
      />
    </Suspense>
  );
}
