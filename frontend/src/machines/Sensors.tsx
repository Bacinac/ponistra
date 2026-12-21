import type { ReactNode } from 'react';
import { CHART_COLORS } from '../editor/colors';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useHardware, useHistory } from './api';
import type { HardwareState } from './contract';
import { Plot, Swatch } from './Chart';
import { card, Meter, table, useFormats } from './parts';
import { Ups } from './Ups';

type Temperature = HardwareState['temperatures'][number];

/** What has a temperature of its own, `device` as the agent's history names it. */
interface Heated {
  device: string;
  name: string;
  celsius: number;
  critical?: number;
}

const PROCESSORS = ['coretemp', 'k10temp', 'zenpower'];
const DISKS = ['nvme', 'drivetemp'];

const near = ({ celsius, critical }: { celsius: number; critical?: number }) =>
  critical !== undefined && celsius >= critical - 5;

/** The processor, what else has a critical limit, then the disks, as many as the chart has colours
 * for; every sensor stands in the table. */
function heated({ temperatures, disks }: HardwareState, processor: string): Heated[] {
  const others = temperatures.filter((each) => !DISKS.includes(each.sensor));
  const parts = [...new Set(others.map((each) => each.sensor))].flatMap((sensor) => {
    const all = others.filter((each) => each.sensor === sensor);
    const cpu = PROCESSORS.includes(sensor);
    const limited = all.filter((each) => each.critical !== undefined);
    if (!cpu && limited.length === 0) return [];
    const hottest = (limited.length ? limited : all).reduce((a, b) =>
      b.celsius > a.celsius ? b : a,
    );
    return { ...hottest, device: sensor, name: cpu ? processor : sensor, cpu };
  });
  const stores = disks.flatMap(({ name, model, smart }) => {
    if (smart.temperature === undefined) return [];
    const device = /^nvme\d+/.exec(name)?.[0] ?? name;
    const critical = temperatures.find(
      (each) => each.device === device && each.critical !== undefined,
    )?.critical;
    return { device, name: model || name, celsius: smart.temperature, critical };
  });
  return [...parts.sort((a, b) => Number(b.cpu) - Number(a.cpu)), ...stores].slice(
    0,
    CHART_COLORS.length,
  );
}

/** The machine's temperatures, batteries and UPSes, where it has any. */
export function Sensors() {
  const hardware = useHardware();
  return (
    <>
      {hardware.data && <SensorParts hardware={hardware.data} />}
      <Ups />
    </>
  );
}

function Part({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className={card}>
      <Headed heading={heading}>{children}</Headed>
    </div>
  );
}

function Temperatures({ hardware }: { hardware: HardwareState }) {
  const { t } = useI18n();
  const format = useFormats();
  const history = useHistory('24h').data?.points ?? [];
  const devices = heated(hardware, t('machine.resource.cpu'));
  const last = history.at(-1)?.heat ?? {};
  const drawn = devices.filter(({ device }) => device in last);
  const points = history.filter(({ heat }) => heat && drawn.every(({ device }) => device in heat));
  const charted = drawn.length > 0 && points.length > 1;
  return (
    <Part heading={t('machine.temperatures')}>
      <ul className="flex flex-col gap-2 text-sm">
        {devices.map((each) => (
          <li key={each.device} className="grid grid-cols-2 items-center gap-3">
            <span className="flex min-w-0 items-center gap-2">
              {charted && drawn.includes(each) && <Swatch index={drawn.indexOf(each)} />}
              <span className="truncate">{each.name}</span>
            </span>
            <Meter
              share={each.celsius}
              label={each.name}
              alarmed={near(each)}
              said={format.celsius(each.celsius)}
            />
          </li>
        ))}
      </ul>
      {charted && (
        <Plot
          title={t('machine.temperatures')}
          times={points.map(({ at }) => new Date(at))}
          series={drawn.map(({ device, name }) => ({
            label: name,
            values: points.map(({ heat }) => heat![device]),
          }))}
          format={format.celsius}
          whole={100}
        />
      )}
      <details className="text-sm">
        <summary className="text-muted">
          {t('machine.sensors')} ({hardware.temperatures.length})
        </summary>
        <SensorTable temperatures={hardware.temperatures} />
      </details>
    </Part>
  );
}

function SensorTable({ temperatures }: { temperatures: Temperature[] }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <table className={`mt-2 ${table}`}>
      <thead>
        <tr>
          <th>{t('machine.sensor')}</th>
          <th>{t('machine.temperature')}</th>
          <th>{t('machine.critical')}</th>
        </tr>
      </thead>
      <tbody>
        {temperatures.map((each, index) => (
          <tr key={index}>
            <td>
              {each.label || each.sensor}
              {each.label && (
                <span className="ml-2 text-xs text-muted">{each.device ?? each.sensor}</span>
              )}
            </td>
            <td className={`tabular-nums ${near(each) ? 'text-danger' : ''}`}>
              {format.celsius(each.celsius)}
            </td>
            <td className="text-muted tabular-nums">
              {each.critical !== undefined ? format.celsius(each.critical) : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SensorParts({ hardware }: { hardware: HardwareState }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <>
      {hardware.temperatures.length > 0 && <Temperatures hardware={hardware} />}
      {hardware.batteries.length > 0 && (
        <Part heading={t('machine.batteries')}>
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.battery')}</th>
                <th className="w-1/3">{t('machine.battery.charge')}</th>
                <th>{t('machine.battery.health')}</th>
                <th>{t('machine.battery.cycles')}</th>
              </tr>
            </thead>
            <tbody>
              {hardware.batteries.map((battery) => (
                <tr key={battery.name}>
                  <td>
                    {battery.name}
                    <span className="ml-2 text-xs text-muted">{battery.status}</span>
                  </td>
                  <td>
                    <Meter share={battery.capacity} label={battery.name} kind="charge" />
                  </td>
                  <td className="tabular-nums">
                    {battery.health !== undefined ? format.percent(battery.health) : '—'}
                  </td>
                  <td className="tabular-nums">
                    {battery.cycles !== undefined ? format.number(battery.cycles) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Part>
      )}
    </>
  );
}
