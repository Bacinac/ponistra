import { useState } from 'react';
import { TextLink, Wide } from '../controls';
import { Headed, Unfold } from '../headed';
import { useI18n } from '../i18n';
import { usePressure } from './api';
import type { GPUCard, GPUConsumer } from './contract';
import { amount, table } from './parts';
import { useFormats } from './words';

const columns = ['compute', 'video', 'render', 'vram'] as const;

export function Graphics({ guest }: { guest?: string }) {
  const { data } = usePressure();
  return (
    data?.gpus?.map((card) => <GraphicsCard key={card.pci} card={card} guest={guest} />) ?? null
  );
}

function Cells({ values }: { values: Record<string, number> }) {
  const { formatAmount } = useI18n();
  const format = useFormats();
  return columns.map((key) => (
    <td className={amount} key={key}>
      {values[key] === undefined
        ? '—'
        : key === 'vram'
          ? format.gb(values[key])
          : formatAmount(values[key])}
    </td>
  ));
}

function Consumer({ row, children }: { row: GPUConsumer; children: GPUConsumer[] }) {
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
        <Cells values={row.values} />
      </tr>
      {open &&
        children.map((item) => (
          <tr key={item.pid}>
            <td className="pl-4 text-muted">
              {item.process} · {item.pid}
            </td>
            <Cells values={item.values} />
          </tr>
        ))}
    </>
  );
}

export function GraphicsCard({ card, guest }: { card: GPUCard; guest?: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const rows = card.consumers.filter((row) => guest === undefined || row.guest === guest);
  if (!rows.length && (guest !== undefined || !card.total)) return null;
  return (
    <Headed
      heading={`GPU · ${card.pci}`}
      action={<span className="text-xs text-muted">{format.date(card.at)}</span>}
    >
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.gpu.consumer')}</th>
              {columns.map((key) => (
                <th className="text-right!" key={key}>
                  {t(`machine.gpu.${key}`)} {key === 'vram' ? 'GB' : '%'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((row) => !row.pid && (guest !== undefined || !row.container))
              .map((row) =>
                guest === undefined && row.guest ? (
                  <tr key={row.guest}>
                    <td>
                      <TextLink to={`guests/${encodeURIComponent(row.guest)}`}>
                        {row.guest}
                      </TextLink>
                    </td>
                    <Cells values={row.values} />
                  </tr>
                ) : (
                  <Consumer key={`${row.container}-${row.shared}`} row={row}>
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
                <Cells values={card.observed} />
              </tr>
            )}
            {guest === undefined && card.total && (
              <tr className="font-medium">
                <td>{t('machine.gpu.total')}</td>
                <Cells values={card.total} />
              </tr>
            )}
          </tbody>
        </table>
      </Wide>
    </Headed>
  );
}
