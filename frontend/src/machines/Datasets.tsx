import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useBackup, useDatasets, type BackupStatus } from './api';
import { when } from './Backups';
import { paired, type Named, type Paired } from './names';
import { Loaded, table, useFormats } from './parts';

/** A dataset's last copy: when it succeeded, or why the last try did not. */
interface Copied {
  at?: string;
  error?: string;
}

const within = (name: string, root: string) => name === root || name.startsWith(`${root}/`);

/** The dataset's copy in the machine's backups, null when the rule does not take it. */
function backedUp({ dataset }: Paired, status: BackupStatus | undefined): Copied | null {
  const rule = status?.datasets?.find(
    (each) =>
      within(dataset.name, each.name) &&
      !each.exclude?.some((excluded) => within(dataset.name, excluded)),
  );
  return rule ? { at: when(rule.last?.ok_at), error: rule.last?.error } : null;
}

const replicated = ({ dataset: { replication } }: Paired): Copied | null =>
  replication ? { at: replication.last?.ok_at, error: replication.last?.error } : null;

/** The machine's data under the names every server has, each with the dataset that carries it. */
export function Datasets() {
  const { t } = useI18n();
  const datasets = useDatasets();
  const { data: status } = useBackup();
  return (
    <Headed heading={t('machine.data')}>
      <Loaded query={datasets}>
        {(data) => (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead>
                <tr>
                  <th>{t('machine.data.name')}</th>
                  <th>{t('machine.backup.dataset')}</th>
                  <th>{t('machine.used')}</th>
                  <th>{t('machine.free')}</th>
                  <th>{t('machine.backup.last')}</th>
                  <th>{t('machine.data.replica')}</th>
                </tr>
              </thead>
              <tbody>
                {paired(data).map((named) => (
                  <NameRows key={named.name ?? ''} named={named} status={status} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Loaded>
    </Headed>
  );
}

function NameRows({ named, status }: { named: Named; status: BackupStatus | undefined }) {
  const { t } = useI18n();
  const format = useFormats();
  const [open, setOpen] = useState(false);
  const { entries } = named;
  const name = named.name ?? t('machine.data.other');
  const tops = entries.filter((each) => !each.nested);
  // The line already says all there is of the one dataset that carries the name itself.
  const rows = entries.filter((each) => tops.length > 1 || each.path !== named.name);
  return (
    <>
      <tr>
        <td className="font-medium whitespace-nowrap">
          {rows.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="group flex items-center gap-1 hover:underline"
            >
              <ChevronRight size={14} aria-hidden className="group-aria-expanded:rotate-90" />
              {name}
            </button>
          ) : (
            <span className="pl-[18px]">{name}</span>
          )}
        </td>
        <td className="font-mono text-xs">
          {tops.map((each) => each.dataset.name).join(', ') || '—'}
        </td>
        <td className="whitespace-nowrap tabular-nums">
          {tops.length > 0 ? format.bytes(named.used) : '—'}
        </td>
        <td className="whitespace-nowrap tabular-nums">
          {tops.length === 1 ? format.bytes(tops[0].dataset.available) : '—'}
        </td>
        <td className="whitespace-nowrap">
          <Copies of={tops.map((each) => backedUp(each, status))} />
        </td>
        <td className="whitespace-nowrap">
          <Copies of={tops.map(replicated)} />
        </td>
      </tr>
      {open &&
        rows.map((each) => (
          <tr key={each.dataset.name}>
            <td className="pl-[18px] whitespace-nowrap">{each.path || '—'}</td>
            <td className="font-mono text-xs">{each.dataset.name}</td>
            <td className="whitespace-nowrap tabular-nums">{format.bytes(each.used)}</td>
            <td className="whitespace-nowrap tabular-nums">
              {format.bytes(each.dataset.available)}
            </td>
            <td className="whitespace-nowrap">
              <Copies of={[backedUp(each, status)]} />
            </td>
            <td className="whitespace-nowrap" title={each.dataset.replication?.target}>
              <Copies of={[replicated(each)]} />
            </td>
          </tr>
        ))}
    </>
  );
}

/** The copies of datasets in a word: a failure first, then how many are copied when not all are,
 * otherwise when the oldest was made. */
function Copies({ of }: { of: (Copied | null)[] }): ReactNode {
  const { t } = useI18n();
  const format = useFormats();
  const copied = of.filter((each) => each !== null);
  const failed = copied.find((each) => each.error);
  if (failed) {
    return (
      <span className="text-danger" title={failed.error}>
        {t('machine.backup.failed')}
      </span>
    );
  }
  if (copied.length === 0) return '—';
  if (copied.length < of.length) {
    return `${format.number(copied.length)} / ${format.number(of.length)}`;
  }
  const times = copied.map((each) => each.at);
  if (!times.every((each) => each !== undefined)) {
    return <span className="text-muted">{t('machine.backup.waiting')}</span>;
  }
  return format.date(times.sort((a, b) => Date.parse(a) - Date.parse(b))[0]);
}
