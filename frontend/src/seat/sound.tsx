import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { iconButton } from '../styles';
import type { Audio, AudioDevice } from './api';
import { Page, Problem, Unread, useAction, useSetting } from './rows';

const AUDIO = ['seat', 'audio'] as const;

// A slider moves through many values; the agent hears the one it rests on.
const SETTLE = 150;

export function SoundPage() {
  const { t } = useI18n();
  const audio = useSetting<Audio>('audio');
  return (
    <Page title={t('seat.page.sound')}>
      {audio.data ? (
        <>
          <Devices heading="seat.sound.outputs" devices={audio.data.outputs ?? []} />
          <Devices heading="seat.sound.inputs" devices={audio.data.inputs ?? []} />
        </>
      ) : (
        <Unread error={audio.error} />
      )}
    </Page>
  );
}

function Devices({ heading, devices }: { heading: MessageKey; devices: AudioDevice[] }) {
  const { t } = useI18n();
  const change = useAction(AUDIO);
  return (
    <Headed heading={t(heading)}>
      {devices.length === 0 ? (
        <p className="text-sm text-muted">{t('seat.sound.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {devices.map((device) => (
            <Device
              key={device.id}
              device={device}
              group={heading}
              choose={() => change.mutate({ path: 'audio/default', body: { id: device.id } })}
              set={(body) =>
                change.mutate({ path: 'audio/volume', body: { id: device.id, ...body } })
              }
            />
          ))}
        </ul>
      )}
      <Problem message={change.message} />
    </Headed>
  );
}

function Device({
  device,
  group,
  choose,
  set,
}: {
  device: AudioDevice;
  group: string;
  choose: () => void;
  set: (body: { volume?: number; muted?: boolean }) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [moving, setMoving] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [heard, setHeard] = useState(device.volume);
  if (device.volume !== heard) {
    setHeard(device.volume);
    setMoving(null);
  }
  const volume = Math.round((moving ?? device.volume) * 100);
  const name = device.description || device.name;
  const Mute = device.muted ? VolumeX : Volume2;
  const move = (value: number) => {
    setMoving(value / 100);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      set({ volume: value / 100 });
    }, SETTLE);
  };
  return (
    <li className="flex flex-col gap-2 rounded border border-line bg-raised px-3 py-2.5">
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <input type="radio" name={group} checked={device.default} onChange={choose} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={iconButton}
          aria-label={t('seat.sound.mute')}
          aria-pressed={device.muted}
          onClick={() => set({ muted: !device.muted })}
        >
          <Mute size={16} aria-hidden />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={volume}
          aria-label={`${t('seat.sound.volume')}: ${name}`}
          onChange={(event) => move(event.target.valueAsNumber)}
          className="min-w-0 flex-1 accent-accent"
        />
        <span className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">
          {formatNumber(volume)} %
        </span>
      </div>
    </li>
  );
}
