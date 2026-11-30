import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useHardware, type HardwareState } from './api';
import { Meter, table, useFormats } from './parts';

/** The machine's temperatures and batteries, where it has any. */
export function Sensors() {
  const hardware = useHardware();
  if (!hardware.data) return null;
  return <SensorParts hardware={hardware.data} />;
}

function SensorParts({ hardware }: { hardware: HardwareState }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <>
      {hardware.temperatures.length > 0 && (
        <Headed heading={t('machine.temperatures')}>
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.sensor')}</th>
                <th>{t('machine.temperature')}</th>
                <th>{t('machine.critical')}</th>
              </tr>
            </thead>
            <tbody>
              {hardware.temperatures.map((each) => (
                <tr key={`${each.sensor}-${each.label}`}>
                  <td>
                    {each.label || each.sensor}
                    {each.label && <span className="ml-2 text-xs text-muted">{each.sensor}</span>}
                  </td>
                  <td
                    className={`tabular-nums ${each.critical !== undefined && each.celsius >= each.critical - 5 ? 'text-danger' : ''}`}
                  >
                    {format.number(each.celsius)} °C
                  </td>
                  <td className="tabular-nums text-muted">
                    {each.critical !== undefined ? `${format.number(each.critical)} °C` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Headed>
      )}
      {hardware.batteries.length > 0 && (
        <Headed heading={t('machine.batteries')}>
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
        </Headed>
      )}
    </>
  );
}
