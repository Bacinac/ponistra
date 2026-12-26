import { useQuery } from '@tanstack/react-query';
import { Lock, RefreshCw, Trash2, Wifi, WifiHigh, WifiLow, WifiPen, WifiZero } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { WifiDevice, WifiNetwork } from '../machines/contract';
import { EVERY, read } from './api';
import { failure } from './failure';
import { Row } from './rows';
import { useAction } from './seatData';
import { Problem } from '../machines/parts';
import { Button, IconButton, Input, Select, Status, Tip } from '../controls';

const WIFI = ['seat', 'wifi'] as const;

function strength(dbm: number) {
  if (dbm >= -55) return Wifi;
  if (dbm >= -67) return WifiHigh;
  if (dbm >= -78) return WifiLow;
  return WifiZero;
}

function Network({
  device,
  network,
  open,
  onToggle,
}: {
  device: string;
  network: WifiNetwork;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const [passphrase, setPassphrase] = useState('');
  const action = useAction(WIFI, () => setPassphrase(''));
  const asks = !network.known && (network.security === 'psk' || network.security === 'wep');
  // The screen has no way to give an enterprise sign-in; one the machine was given still joins.
  const enterprise = !network.known && network.security === '8021x';
  const busy = action.isPending;
  const doing = action.variables?.path;

  const connect = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({
      path: 'wifi/connect',
      body: asks ? { network: network.id, passphrase } : { network: network.id },
      own: { 400: 'seat.wifi.wrongPassphrase' },
    });
  };
  const forget = (
    <IconButton
      disabled={busy}
      onClick={() => action.mutate({ path: 'wifi/forget', body: { network: network.id } })}
      label={t('seat.wifi.forget')}
    >
      <Trash2 size={16} aria-hidden />
    </IconButton>
  );

  return (
    <Row
      icon={strength(network.signal)}
      name={network.name}
      state={
        network.connected
          ? { state: 'ok', label: t('seat.wifi.connected') }
          : network.known
            ? { state: 'off', label: t('seat.wifi.known') }
            : undefined
      }
      marks={
        network.security !== 'open' && (
          <Tip text={t('seat.wifi.secured')} className="text-muted">
            <Lock size={14} aria-hidden />
          </Tip>
        )
      }
      open={open}
      onToggle={onToggle}
    >
      {network.connected ? (
        <div className="flex flex-wrap gap-2">
          <Button
            busy={busy && doing === 'wifi/disconnect' && t('seat.wifi.disconnecting')}
            disabled={busy}
            onClick={() => action.mutate({ path: 'wifi/disconnect', body: { device } })}
          >
            {t('seat.wifi.disconnect')}
          </Button>
          {forget}
        </div>
      ) : enterprise ? (
        <p className="text-sm text-muted">{t('seat.wifi.enterprise')}</p>
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={connect}>
          {asks && (
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              {t('seat.wifi.passphrase')}
              <Input
                density="compact"
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                autoComplete="off"
                autoFocus
                required
                disabled={busy}
              />
            </label>
          )}
          <Button
            tone="primary"
            type="submit"
            busy={busy && doing === 'wifi/connect' && t('seat.wifi.connecting')}
            disabled={busy}
          >
            {t('seat.wifi.connect')}
          </Button>
          {network.known && forget}
        </form>
      )}
      <Problem message={action.message} />
    </Row>
  );
}

function Hidden({
  device,
  open,
  onToggle,
}: {
  device: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const action = useAction(WIFI, () => {
    setName('');
    setPassphrase('');
  });
  const join = (event: FormEvent) => {
    event.preventDefault();
    action.mutate({
      path: 'wifi/hidden',
      body: { device, name, passphrase },
      own: { 400: 'seat.wifi.wrongPassphrase', 404: 'seat.wifi.hiddenMissing' },
    });
  };
  return (
    <Row icon={WifiPen} name={t('seat.wifi.hidden')} open={open} onToggle={onToggle}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={join}>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
          {t('seat.wifi.name')}
          <Input
            density="compact"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            autoFocus
            required
            disabled={action.isPending}
          />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
          {t('seat.wifi.passphrase')}
          <Input
            density="compact"
            type="password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="off"
            disabled={action.isPending}
          />
        </label>
        <Button
          tone="primary"
          type="submit"
          busy={action.isPending && t('seat.wifi.connecting')}
          disabled={action.isPending}
        >
          {t('seat.wifi.connect')}
        </Button>
      </form>
      <Problem message={action.message} />
    </Row>
  );
}

function Device({ device }: { device: WifiDevice }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => () => setOpen((shown) => (shown === id ? null : id));
  if (device.state === 'off' || !device.powered) {
    return <p className="text-sm text-muted">{t('seat.wifi.off')}</p>;
  }
  const networks = device.networks ?? [];
  return (
    <ul className="flex flex-col gap-2">
      {networks.map((network) => (
        <Network
          key={network.id}
          device={device.name}
          network={network}
          open={open === network.id}
          onToggle={toggle(network.id)}
        />
      ))}
      {networks.length === 0 && (
        <li className="text-sm text-muted">
          {device.scanning ? t('seat.wifi.scanning') : t('seat.wifi.none')}
        </li>
      )}
      <Hidden device={device.name} open={open === ''} onToggle={toggle('')} />
    </ul>
  );
}

/** The Wi-Fi networks each of the machine's wireless devices sees, to join one. */
export function WifiSection() {
  const { t } = useI18n();
  const devices = useQuery({
    queryKey: WIFI,
    queryFn: () => read<WifiDevice[] | null>('wifi'),
    refetchInterval: EVERY,
    retry: false,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const scan = useAction(WIFI);
  const all = devices.data ?? [];
  const device = all.find((each) => each.name === chosen) ?? all[0];

  if (devices.error && !devices.data) {
    return (
      <Headed icon={Wifi} heading={t('seat.wifi')}>
        <Problem message={failure(devices.error, t, { 503: 'seat.wifi.down' })} />
      </Headed>
    );
  }
  if (!device) return null;
  const scanning = device.scanning || scan.isPending;
  return (
    <Headed
      icon={Wifi}
      heading={t('seat.wifi')}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {all.length > 1 && (
            <Select
              density="compact"
              aria-label={t('seat.wifi.device')}
              value={device.name}
              onChange={(event) => setChosen(event.target.value)}
            >
              {all.map((each) => (
                <option key={each.name} value={each.name}>
                  {each.name}
                </option>
              ))}
            </Select>
          )}
          {scanning ? (
            <Status state="busy" label={t('seat.wifi.scan')} />
          ) : (
            <IconButton
              disabled={!device.powered}
              onClick={() => scan.mutate({ path: 'wifi/scan', body: { device: device.name } })}
              label={t('seat.wifi.scan')}
            >
              <RefreshCw size={16} aria-hidden />
            </IconButton>
          )}
        </div>
      }
    >
      <Problem message={scan.message} />
      <Device key={device.name} device={device} />
    </Headed>
  );
}
