import { Headphones, Speaker, Mic, MicOff, Monitor, Volume2, VolumeX } from 'lucide-react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Audio, AudioDevice } from '../machines/contract';
import { Page, Unread } from './rows';
import { useAction, useSetting, useSlider } from './seatData';
import { Problem } from '../machines/parts';
import { IconButton, Radio, Slider } from '../controls';

const AUDIO = ['seat', 'audio'] as const;

const fullName = (device: AudioDevice) => device.description || device.name;

/** Each device by its port alone where all are of one card, which PipeWire names in front of
 * every port: `… Audio Controller Speaker` is `Speaker`. With more cards the names stay whole. */
function portNames(devices: AudioDevice[]): Map<number, string> {
  const words = devices.map((device) => fullName(device).split(/\s+/));
  let shared = 0;
  if (words.length > 1)
    while (words.every((each) => each.length > shared + 1 && each[shared] === words[0][shared]))
      shared += 1;
  return new Map(
    devices.map((device, at) => [
      device.id,
      shared > 1
        ? words[at]
            .slice(shared)
            .join(' ')
            .replace(/ (Output|Input)$/, '')
        : fullName(device),
    ]),
  );
}

export function SoundPage() {
  const { t } = useI18n();
  const audio = useSetting<Audio>('audio');
  const outputs = audio.data?.outputs ?? [];
  const inputs = audio.data?.inputs ?? [];
  const names = portNames([...outputs, ...inputs]);
  return (
    <Page title={t('seat.page.sound')}>
      {audio.data ? (
        <>
          <Devices heading="seat.sound.outputs" devices={outputs} names={names} />
          <Devices heading="seat.sound.inputs" devices={inputs} names={names} />
        </>
      ) : (
        <Unread error={audio.error} />
      )}
    </Page>
  );
}

function Devices({
  heading,
  devices,
  names,
}: {
  heading: MessageKey;
  devices: AudioDevice[];
  names: Map<number, string>;
}) {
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
              name={names.get(device.id) ?? fullName(device)}
              group={heading}
              choose={() => change.mutate({ path: 'audio/default', body: { id: device.id } })}
              mute={() =>
                change.mutate({
                  path: 'audio/volume',
                  body: { id: device.id, muted: !device.muted },
                })
              }
              set={(body) =>
                change.mutateAsync({ path: 'audio/volume', body: { id: device.id, ...body } })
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
  name,
  group,
  choose,
  mute,
  set,
}: {
  device: AudioDevice;
  name: string;
  group: string;
  choose: () => void;
  mute: () => void;
  set: (body: { volume: number }) => Promise<void>;
}) {
  const { t, formatNumber } = useI18n();
  const slider = useSlider(Math.round(device.volume * 100), (value) =>
    set({ volume: value / 100 }),
  );
  const mic = group === 'seat.sound.inputs';
  const DeviceIcon = mic
    ? Mic
    : /hdmi|displayport/i.test(fullName(device))
      ? Monitor
      : /head|bluez/i.test(device.name + ' ' + fullName(device))
        ? Headphones
        : Speaker;
  const Mute = mic ? (device.muted ? MicOff : Mic) : device.muted ? VolumeX : Volume2;
  return (
    <li className="seat-audio flex flex-col gap-2 p-3">
      <div className="flex items-center gap-3">
        <DeviceIcon className="seat-port" aria-hidden />
        <Radio
          name={group}
          checked={device.default}
          onChange={choose}
          className="min-w-0 flex-1 cursor-pointer"
          label={<span className="block break-words font-medium">{name}</span>}
        />
      </div>
      <div className="flex items-center gap-2">
        <IconButton
          label={t(mic ? 'seat.sound.micMute' : 'seat.sound.mute')}
          aria-pressed={device.muted}
          onClick={mute}
        >
          <Mute size={16} aria-hidden />
        </IconButton>
        <Slider
          min={0}
          max={100}
          {...slider}
          aria-label={`${t('seat.sound.volume')}: ${name}`}
          className="min-w-0 flex-1"
        />
        <span className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">
          {formatNumber(slider.value)} %
        </span>
      </div>
    </li>
  );
}
