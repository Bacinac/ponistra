import type { LocalVideoTrack } from 'livekit-client';
import {
  Server,
  AudioLines,
  ImagePlus,
  Lightbulb,
  Mic,
  ScanFace,
  Trash2,
  Wallpaper,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { BACKDROPS, type Background, shapeable, type ShapingState } from './camera';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { MenuChoices, MenuItem, MenuSeparator, MenuSub } from './menu';
import { errorMessage } from './tree';
import { Button } from './controls';
import { Look } from './callLook';

const BACKGROUNDS: { value: Background; label: MessageKey }[] = [
  { value: 'none', label: 'meeting.background.none' },
  { value: 'soft', label: 'meeting.background.soft' },
  { value: 'strong', label: 'meeting.background.strong' },
  ...(Object.keys(BACKDROPS) as (keyof typeof BACKDROPS)[]).map((value) => ({
    value,
    label: `meeting.background.${value}` as MessageKey,
  })),
];

/** The camera's and the microphone's processing, in the menu of the devices. Choosing a picture
    of one's own opens the file picker the caller holds. */
export function LookItems({
  look,
  onPick,
  timing,
  video,
}: {
  timing?: ShapingState['timing'];
  video?: LocalVideoTrack;
  look: Look;
  onPick: () => void;
}) {
  const { t } = useI18n();
  const { choices, choose } = look;
  const [encoding, setEncoding] = useState<string>();
  useEffect(() => {
    let live = true;
    void video
      ?.getRTCStatsReport()
      .then((stats) => {
        const encoders = new Set<string>();
        stats?.forEach((item) => {
          if (item.type !== 'outbound-rtp' || !item.framesEncoded) return;
          const codec = stats.get(item.codecId)?.mimeType?.split('/')[1];
          const engine =
            item.encoderImplementation ??
            (item.powerEfficientEncoder === true ? t('meeting.efficient') : '');
          if (codec) encoders.add([codec, engine].filter(Boolean).join(' · '));
        });
        if (live) setEncoding([...encoders].join(', '));
      })
      .catch(() => {
        if (live) setEncoding(undefined);
      });
    return () => {
      live = false;
    };
  }, [video, t]);
  const [able, setAble] = useState<boolean>();
  useEffect(() => {
    let open = true;
    void shapeable().then((can) => open && setAble(can));
    return () => {
      open = false;
    };
  }, []);
  const unshapeable = able === false ? t('meeting.unshapeable') : undefined;
  const backgrounds = look.own
    ? [...BACKGROUNDS, { value: 'own' as const, label: 'meeting.background.own' as const }]
    : BACKGROUNDS;
  return (
    <>
      <MenuSeparator />
      <MenuSub icon={Wallpaper} label={t('meeting.background')} disabled={!able} hint={unshapeable}>
        <MenuChoices
          value={choices.background}
          choices={backgrounds.map(({ value, label }) => ({ value, label: t(label) }))}
          onChange={(background) => choose({ background })}
        />
        {look.gpu && (
          <MenuItem
            icon={Server}
            checked={!!look.server}
            label={t('meeting.serverCamera')}
            onSelect={() => look.processOn?.(look.server ? undefined : look.gpu)}
          />
        )}
        {look.ownable && (
          <>
            <MenuSeparator />
            <MenuItem icon={ImagePlus} label={t('meeting.backdropUpload')} onSelect={onPick} />
            {look.own && (
              <MenuItem
                icon={Trash2}
                label={t('meeting.backdropRemove')}
                onSelect={() => void look.keepOwn(null)}
              />
            )}
          </>
        )}
      </MenuSub>
      <MenuItem
        icon={ScanFace}
        label={t('meeting.framing')}
        checked={choices.framing}
        disabled={!able}
        hint={unshapeable}
        onSelect={() => choose({ framing: !choices.framing })}
      />
      <MenuItem
        icon={Lightbulb}
        label={t('meeting.light')}
        checked={choices.light}
        disabled={!able}
        hint={unshapeable}
        onSelect={() => choose({ light: !choices.light })}
      />
      {(encoding || timing) && (
        <div className="max-w-80 px-2 py-1 text-xs text-muted">
          {encoding && <div>{encoding}</div>}
          {timing && (
            <div>
              {timing.engine} · {timing.ms} ms{' '}
              {timing.compute != null && ' · GPU ' + timing.compute + ' ms'}
              {timing.load != null && ' · Ponistra ' + timing.load + '%'}
            </div>
          )}
        </div>
      )}
      <MenuSub icon={Mic} label={t('meeting.sound')}>
        {(['noise', 'echo', 'gain'] as const).map((key) => (
          <MenuItem
            key={key}
            icon={AudioLines}
            label={t(`meeting.${key}`)}
            checked={choices[key]}
            onSelect={() => choose({ [key]: !choices[key] })}
          />
        ))}
      </MenuSub>
    </>
  );
}

export function ShapingNotice({ state, onRetry }: { state: ShapingState; onRetry: () => void }) {
  const { t } = useI18n();
  if (!state.timing?.slow && !state.error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 bg-panel px-4 py-1 text-sm">
      <p className="flex-1 text-danger">
        {state.error
          ? `${t('meeting.shapingFailed')}: ${errorMessage(state.error, t)}`
          : t('meeting.strained')}
      </p>
      {state.error && <Button onClick={onRetry}>{t('meeting.retry')}</Button>}
    </div>
  );
}
