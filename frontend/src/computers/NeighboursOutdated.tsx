import { useI18n } from '../i18n';
import type { SiteMap } from './data';

/** In place of the neighbours of the machines whose agent is older than their route. */
export function NeighboursOutdated({ map }: { map: SiteMap | undefined }) {
  const { t } = useI18n();
  if (!map?.outdated.length) return null;
  const names = map.outdated.map(
    (id) => map.nodes.find((each) => each.id === `machine:${id}`)?.name ?? id,
  );
  return (
    <p role="alert" className="text-sm text-danger">
      {t('sites.neighbours.outdated')}: {names.join(', ')}
    </p>
  );
}
