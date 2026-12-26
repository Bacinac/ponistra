import { Check, Keyboard, Layers, LayoutGrid } from 'lucide-react';
import { Radio } from '../controls';
import { Picker } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { Problem } from '../machines/parts';
import type { WindowSettings } from '../machines/contract';
import { Page, Unread } from './rows';
import { useAction, useSetting } from './seatData';

const WINDOWS = ['seat', 'windows'] as const;

const ARROWS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→' };

const key = 'rounded border border-line px-1.5 font-sans text-xs';

export function WindowsPage() {
  const { t } = useI18n();
  const windows = useSetting<WindowSettings>('windows');
  return (
    <Page title={t('seat.page.windows')}>
      {windows.data ? <WindowParts windows={windows.data} /> : <Unread error={windows.error} />}
    </Page>
  );
}

function WindowParts({ windows }: { windows: WindowSettings }) {
  const { t, formatNumber } = useI18n();
  const change = useAction(WINDOWS);
  const save = (body: Partial<Pick<WindowSettings, 'layout' | 'desktops'>>) =>
    change.mutate({ path: 'windows', method: 'PUT', body });
  return (
    <>
      <Headed icon={LayoutGrid} heading={t('seat.windows.layout')}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {windows.layouts.map(({ name, regions }) => (
            <Radio
              key={name}
              className="seat-paper"
              name="layout"
              aria-disabled={change.isPending}
              checked={windows.layout === name}
              onChange={(checked) => {
                if (checked && !change.isPending) save({ layout: name });
              }}
              label={
                <>
                  <span className="relative block aspect-video overflow-hidden rounded-lg border border-line bg-raised">
                    {regions.map((region, i) => (
                      <span
                        key={i}
                        aria-hidden
                        className="absolute flex items-center justify-center rounded border border-line bg-panel text-xs text-muted"
                        style={{
                          left: `calc(${region.x}% + 3px)`,
                          top: `calc(${region.y}% + 3px)`,
                          width: `calc(${region.width}% - 6px)`,
                          height: `calc(${region.height}% - 6px)`,
                        }}
                      >
                        {formatNumber(i + 1)}
                      </span>
                    ))}
                    {windows.layout === name && (
                      <Check
                        size={20}
                        aria-hidden
                        className="absolute top-2 right-2 rounded-full border-2 border-on-accent bg-accent p-0.5 text-on-accent"
                      />
                    )}
                  </span>
                  {t(`seat.windows.layout.${name}`)}
                </>
              }
            />
          ))}
        </div>
      </Headed>
      <Headed icon={Layers} heading={t('seat.windows.desktops')}>
        <Picker
          label={t('seat.windows.desktopCount')}
          value={windows.desktops}
          options={[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, formatNumber(n)] as const)}
          disabled={change.isPending}
          onChange={(desktops) => save({ desktops })}
        />
      </Headed>
      <Headed icon={Keyboard} heading={t('seat.windows.shortcuts')}>
        <dl className="flex flex-col gap-2 text-sm">
          {windows.shortcuts.map(({ action, keys, through }) => {
            const shown = keys.map((each) => ARROWS[each] ?? each);
            if (through) shown[shown.length - 1] += `–${through}`;
            return (
              <div key={action} className="flex items-center justify-between gap-4">
                <dt>{t(`seat.windows.action.${action}`)}</dt>
                <dd>
                  <kbd className={key}>{shown.join('+')}</kbd>
                </dd>
              </div>
            );
          })}
        </dl>
      </Headed>
      <Problem message={change.message} />
    </>
  );
}
