import { MoveHorizontal, RectangleVertical, type LucideIcon } from 'lucide-react';
import { useI18n } from './i18n';
import { ZOOMS, type Zoom } from './views';
import { IconButton } from './controls';

/** One of a few ways to show what is open, as toggles on its bar; `narrow` on a bar of many. */
export function Choices<T extends string>({
  label,
  choices,
  chosen,
  icons,
  labelOf,
  onChoose,
  narrow,
}: {
  label: string;
  choices: readonly T[];
  chosen: T;
  icons: Record<T, LucideIcon>;
  labelOf: (choice: T) => string;
  onChoose: (choice: T) => void;
  narrow?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5">
      {choices.map((each) => {
        const Icon: LucideIcon = icons[each];
        return (
          <IconButton
            narrow={narrow}
            label={labelOf(each)}
            key={each}
            aria-pressed={chosen === each}
            onClick={() => onChoose(each)}
            className="aria-pressed:bg-selected aria-pressed:text-accent"
          >
            <Icon size={16} aria-hidden />
          </IconButton>
        );
      })}
    </div>
  );
}

const ZOOM_ICONS: Record<Zoom, LucideIcon> = { page: RectangleVertical, width: MoveHorizontal };

/** How large pages show, the same for a document's pages and slides and a PDF file's. */
export function ZoomChoices({
  zoom,
  onChoose,
  narrow,
}: {
  zoom: Zoom;
  onChoose: (zoom: Zoom) => void;
  narrow?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Choices
      narrow={narrow}
      label={t('zoom.label')}
      choices={ZOOMS}
      chosen={zoom}
      icons={ZOOM_ICONS}
      labelOf={(each) => t(`zoom.${each}`)}
      onChoose={onChoose}
    />
  );
}
