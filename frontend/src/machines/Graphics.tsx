import { useState } from 'react';
import { TextLink, Wide } from '../controls';
import { Headed, Unfold } from '../headed';
import { useI18n } from '../i18n';
import { usePressure } from './api';
import type { GPUCard, GPUConsumer } from './contract';
import { amount, table } from './parts';
import { useFormats } from './words';

const metrics = [
  'gpu',
  'sm',
  'compute',
  'video',
  'render',
  'encode',
  'decode',
  'vram',
  'used',
] as const;
type Columns = (typeof metrics)[number][];

export function Graphics({ guest }: { guest?: string }) {
  const { data } = usePressure();
  return (
    data?.gpus?.map((card) => <GraphicsCard key={card.pci} card={card} guest={guest} />) ?? null
  );
}

function Cells({ columns, values }: { columns: Columns; values: Record<string, number> }) {
  const { formatAmount } = useI18n();
  const format = useFormats();
  return columns.map((key) => (
    <td className={amount} key={key}>
      {values[key] === undefined
        ? '—'
        : key === 'vram' || key === 'used'
          ? format.gb(values[key])
          : formatAmount(values[key])}
    </td>
  ));
}

function Consumer({
  columns,
  row,
  children,
}: {
  columns: Columns;
  row: GPUConsumer;
  children: GPUConsumer[];
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const title =
    row.name ||
    row.container.slice(0, 12) ||
    row.guest ||
    (row.shared ? t('machine.gpu.shared') : t('machine.gpu.host'));
  return (
    <>
      <tr>
        <td>
          {children.length ? (
            <Unfold open={open} onToggle={() => setOpen(!open)}>
              {title}
            </Unfold>
          ) : (
            title
          )}
        </td>
        <Cells columns={columns} values={row.values} />
      </tr>
      {open &&
        children.map((item) => (
          <tr key={item.pid}>
            <td className="pl-4 text-muted">
              {item.process} · {item.pid}
            </td>
            <Cells columns={columns} values={item.values} />
          </tr>
        ))}
    </>
  );
}

function physicalValues(card: GPUCard): Record<string, number> | undefined {
  if (card.model || card.total?.vram === undefined) return card.total;
  const { vram, ...rest } = card.total;
  return { ...rest, used: vram };
}

export function GraphicsCard({ card, guest }: { card: GPUCard; guest?: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const rows = card.consumers.filter((row) => guest === undefined || row.guest === guest);
  const total = physicalValues(card);
  const columns = metrics.filter(
    (key) =>
      (guest === undefined && (total?.[key] !== undefined || card.observed?.[key] !== undefined)) ||
      rows.some((row) => row.values[key] !== undefined),
  );
  if (!columns.length) return null;
  return (
    <Headed
      heading={`${card.model ?? 'GPU'} · ${card.pci}${card.total?.capacity ? ` · ${format.gb(card.total.capacity)} GB` : ''}`}
      action={<span className="text-xs text-muted">{format.date(card.at)}</span>}
    >
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.gpu.consumer')}</th>
              {columns.map((key) => (
                <th className="text-right!" key={key}>
                  {key === 'used' || (key === 'vram' && card.model)
                    ? 'VRAM'
                    : t(`machine.gpu.${key}`)}{' '}
                  {key === 'vram' || key === 'used' ? 'GB' : '%'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((row) => !row.pid && (guest !== undefined || !row.guest || !row.container))
              .map((row) =>
                guest === undefined && row.guest ? (
                  <tr key={row.guest}>
                    <td>
                      <TextLink to={`guests/${encodeURIComponent(row.guest)}`}>
                        {row.guest}
                      </TextLink>
                    </td>
                    <Cells columns={columns} values={row.values} />
                  </tr>
                ) : (
                  <Consumer columns={columns} key={`${row.container}-${row.shared}`} row={row}>
                    {rows.filter(
                      (item) =>
                        item.pid &&
                        item.guest === row.guest &&
                        item.container === row.container &&
                        item.shared === row.shared,
                    )}
                  </Consumer>
                ),
              )}
            {guest === undefined && card.observed && (
              <tr className="font-medium">
                <td>{t('machine.gpu.observed')}</td>
                <Cells columns={columns} values={card.observed} />
              </tr>
            )}
            {guest === undefined && total && (
              <tr className="font-medium">
                <td>{t('machine.gpu.total')}</td>
                <Cells columns={columns} values={total} />
              </tr>
            )}
          </tbody>
        </table>
      </Wide>
    </Headed>
  );
}
