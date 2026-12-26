import { useQuery } from '@tanstack/react-query';
import {
  Bluetooth,
  BluetoothSearching,
  Gamepad2,
  Headphones,
  Keyboard,
  Laptop,
  Mouse,
  Power,
  Printer,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Smartphone,
  Speaker,
  Trash2,
  Watch,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { BluetoothAdapter, BluetoothDevice, BluetoothState } from '../machines/contract';
import { EVERY, read } from './api';
import { failure } from './failure';
import { Page, Row } from './rows';
import { useAction } from './seatData';
import { Problem } from '../machines/parts';
import { Button, IconButton, Select, Status, Tip } from '../controls';

const BLUETOOTH = ['seat', 'bluetooth'] as const;

// BlueZ names a device's kind by the freedesktop icon names.
const ICONS: [string, LucideIcon][] = [
  ['audio-headset', Headphones],
  ['audio-headphones', Headphones],
  ['audio-card', Speaker],
  ['input-mouse', Mouse],
  ['input-tablet', Mouse],
  ['input-keyboard', Keyboard],
  ['input-gaming', Gamepad2],
  ['phone', Smartphone],
  ['computer', Laptop],
  ['printer', Printer],
  ['watch', Watch],
];

function iconOf(icon: string | undefined): LucideIcon {
  return ICONS.find(([name]) => icon?.startsWith(name))?.[1] ?? Bluetooth;
}

function Strength({ rssi }: { rssi: number }) {
  if (rssi >= -60) return <SignalHigh size={14} aria-hidden />;
  if (rssi >= -75) return <SignalMedium size={14} aria-hidden />;
  return <SignalLow size={14} aria-hidden />;
}

function Device({
  device,
  open,
  onToggle,
}: {
  device: BluetoothDevice;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const action = useAction(BLUETOOTH);
  const busy = action.isPending;
  const doing = action.variables?.path;
  const run = (path: string, own?: Parameters<typeof action.mutate>[0]['own']) =>
    action.mutate({ path: `bluetooth/${path}`, body: { device: device.id }, own });
  const remove = (
    <IconButton disabled={busy} onClick={() => run('remove')} label={t('seat.bluetooth.remove')}>
      <Trash2 size={16} aria-hidden />
    </IconButton>
  );
  return (
    <Row
      icon={iconOf(device.icon)}
      name={device.name || device.address}
      state={
        device.connected
          ? { state: 'ok', label: t('seat.bluetooth.connected') }
          : device.paired
            ? { state: 'off', label: t('seat.bluetooth.paired') }
            : undefined
      }
      marks={
        device.rssi ? (
          <Tip text={t('seat.bluetooth.signal')} className="text-muted">
            <Strength rssi={device.rssi} />
          </Tip>
        ) : null
      }
      open={open || Boolean(device.passkey)}
      onToggle={onToggle}
    >
      {device.passkey && (
        <output
          className="flex flex-wrap items-center gap-3 rounded-xl bg-selected p-3"
          aria-live="polite"
        >
          {t('seat.bluetooth.passkey')}
          <strong className="text-2xl tracking-widest tabular-nums">{device.passkey}</strong>
          <kbd>{t('seat.bluetooth.enter')}</kbd>
        </output>
      )}
      <div className="flex flex-wrap gap-2">
        {!device.paired ? (
          <Button
            tone="primary"
            busy={busy && t('seat.bluetooth.pairing')}
            disabled={busy}
            onClick={() => run('pair', { 400: 'seat.bluetooth.pairRefused' })}
          >
            {t('seat.bluetooth.pair')}
          </Button>
        ) : device.connected ? (
          <>
            <Button
              busy={busy && doing === 'bluetooth/disconnect' && t('seat.bluetooth.disconnecting')}
              disabled={busy}
              onClick={() => run('disconnect')}
            >
              {t('seat.bluetooth.disconnect')}
            </Button>
            {remove}
          </>
        ) : (
          <>
            <Button
              tone="primary"
              busy={busy && doing === 'bluetooth/connect' && t('seat.bluetooth.connecting')}
              disabled={busy}
              onClick={() => run('connect')}
            >
              {t('seat.bluetooth.connect')}
            </Button>
            {remove}
          </>
        )}
      </div>
      <Problem message={action.message} />
    </Row>
  );
}

function Adapter({ adapter, devices }: { adapter: BluetoothAdapter; devices: BluetoothDevice[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  if (!adapter.powered) return null;
  const nearby = devices.findIndex((d) => !d.paired);
  return (
    <ul className="seat-bluetooth flex flex-col gap-2">
      {devices.map((device, i) => (
        <Fragment key={device.id}>
          {(i === 0 || i === nearby) && (
            <li>
              <h3 className="mt-2 text-sm font-medium text-muted">
                {t(device.paired ? 'seat.bluetooth.saved' : 'seat.bluetooth.nearby')}
              </h3>
            </li>
          )}
          <Device
            device={device}
            open={open === device.id}
            onToggle={() => setOpen((shown) => (shown === device.id ? null : device.id))}
          />
        </Fragment>
      ))}
      {devices.length === 0 && (
        <li className="text-sm text-muted">
          {adapter.discovering ? t('seat.bluetooth.searching') : t('seat.bluetooth.none')}
        </li>
      )}
    </ul>
  );
}

/** The machine's Bluetooth: turned on, searched for devices, which are paired and connected. */
export function BluetoothPage() {
  const { t } = useI18n();
  return (
    <Page title={t('seat.page.bluetooth')}>
      <BluetoothSection />
    </Page>
  );
}

function BluetoothSection() {
  const { t } = useI18n();
  const state = useQuery({
    queryKey: BLUETOOTH,
    queryFn: () => read<BluetoothState>('bluetooth'),
    refetchInterval: EVERY,
    retry: false,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const control = useAction(BLUETOOTH);
  const adapters = state.data?.adapters ?? [];
  const adapter = adapters.find((each) => each.id === chosen) ?? adapters[0];

  if (state.error && !state.data) {
    return (
      <Headed heading={t('seat.bluetooth.devices')}>
        <Problem message={failure(state.error, t, { 503: 'seat.bluetooth.down' })} />
      </Headed>
    );
  }
  if (!adapter) {
    return (
      <p className="text-sm text-muted">
        {t(state.data ? 'seat.bluetooth.missing' : 'seat.loading')}
      </p>
    );
  }
  const devices = (state.data?.devices ?? []).filter((device) => device.adapter === adapter.id);
  return (
    <Headed heading={t('seat.bluetooth.devices')}>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel p-4">
        <span className="flex min-w-0 grow items-center gap-3">
          <Bluetooth className="rounded-xl bg-selected p-2.5 text-accent" size={20} aria-hidden />
          <Status
            state={adapter.powered ? 'ok' : 'off'}
            label={t(adapter.powered ? 'seat.bluetooth.on' : 'seat.bluetooth.isOff')}
          />
        </span>
        {adapters.length > 1 && (
          <Select
            density="compact"
            aria-label={t('seat.bluetooth.adapter')}
            value={adapter.id}
            onChange={(event) => setChosen(event.target.value)}
          >
            {adapters.map((each) => (
              <option key={each.id} value={each.id}>
                {each.address}
              </option>
            ))}
          </Select>
        )}
        {adapter.powered && (
          <Button
            aria-pressed={adapter.discovering}
            tone={adapter.discovering ? 'plain' : 'primary'}
            disabled={control.isPending}
            onClick={() =>
              control.mutate({
                path: 'bluetooth/scan',
                body: { adapter: adapter.id, on: !adapter.discovering },
              })
            }
          >
            <BluetoothSearching
              size={16}
              aria-hidden
              className={adapter.discovering ? 'animate-pulse' : ''}
            />
            {t(adapter.discovering ? 'seat.bluetooth.stop' : 'seat.bluetooth.search')}
          </Button>
        )}
        <Button
          tone={adapter.powered ? 'plain' : 'primary'}
          disabled={control.isPending}
          onClick={() =>
            control.mutate({
              path: 'bluetooth/power',
              body: { adapter: adapter.id, on: !adapter.powered },
            })
          }
        >
          <Power size={16} aria-hidden />
          {t(adapter.powered ? 'seat.bluetooth.turnOff' : 'seat.bluetooth.turnOn')}
        </Button>
      </div>
      <Problem message={control.message} />
      <Adapter key={adapter.id} adapter={adapter} devices={devices} />
    </Headed>
  );
}
