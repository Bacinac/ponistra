import { Star, StarOff } from 'lucide-react';
import { IconButton } from './controls';
import { useI18n } from './i18n';
import { MenuItem } from './menu';
import { errorMessage, useFavouriteChange, useFavouriteIds, useFavouriteMarks } from './tree';

/** Adds the nodes to the user's favourites; removes them once all of them are. */
export function FavouriteItem({
  nodes,
  marks,
}: {
  nodes: { id: string }[];
  marks: ReturnType<typeof useFavouriteMarks>;
}) {
  const { t } = useI18n();
  const on = nodes.every((node) => marks.ids.has(node.id));
  return (
    <MenuItem
      icon={on ? StarOff : Star}
      label={t(on ? 'favourites.remove' : 'favourites.add')}
      disabled={marks.change.isPending}
      onSelect={() => marks.change.mutate({ nodes: nodes.map((node) => node.id), favourite: !on })}
    />
  );
}

export function FavouriteButton({ id }: { id: string }) {
  const { t } = useI18n();
  const on = useFavouriteIds().has(id);
  const change = useFavouriteChange();
  const label = t(on ? 'favourites.remove' : 'favourites.add');
  return (
    <IconButton
      label={label}
      aria-pressed={on}
      title={change.error ? errorMessage(change.error, t) : label}
      disabled={change.isPending}
      onClick={() => change.mutate({ nodes: [id], favourite: !on })}
    >
      <Star
        size={16}
        aria-hidden
        className={change.error ? 'text-danger' : on ? 'fill-current' : ''}
      />
    </IconButton>
  );
}
