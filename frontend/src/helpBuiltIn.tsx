import { EmbeddedHelp, type HelpFiles, type HelpPlace, type Written } from './helpEmbedded';

// The section's articles at the commit the page is built from, so the help is there while
// Ponistra is not; the backend's library (apps/help/library.py) renders the same files. Only the
// pages' builds read them: the help folder is outside the frontend's own tree.
const COMPUTERS: HelpFiles = {
  section: 'computers',
  records: import.meta.glob<Written>('../../help/computers/*.json', {
    eager: true,
    import: 'default',
  }),
  texts: import.meta.glob<string>('../../help/computers/*.md', {
    eager: true,
    query: '?raw',
    import: 'default',
  }),
};

export function BuiltInHelp({ place }: { place: HelpPlace }) {
  return <EmbeddedHelp place={place} files={COMPUTERS} />;
}
