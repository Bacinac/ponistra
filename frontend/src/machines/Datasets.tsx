import { Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Headed, Unfold } from '../headed';
import { useI18n } from '../i18n';
import { ContextMenuArea, MenuItem } from '../menu';
import { useMenuPress } from '../press';
import { datasetPath, useBackup, useDatasets, useRenamed } from './api';
import type { BackupStatus } from './contract';
import { when } from './Backups';
import { paired, titled, type Named, type Paired } from './names';
import { Rename } from './Rename';
import { amount, Loaded, Space, SpaceHead, table, useFormats } from './parts';
import { Status, Wide } from '../controls';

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
          <Wide>
            <table className={table}>
              <thead>
                <tr>
                  <th colSpan={2}>{t('machine.data.name')}</th>
                  <SpaceHead />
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
          </Wide>
        )}
      </Loaded>
    </Headed>
  );
}

function NameRows({ named, status }: { named: Named; status: BackupStatus | undefined }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { entries } = named;
  const name = named.name ? titled(named.name) : t('machine.data.other');
  const tops = entries.filter((each) => !each.nested);
  return (
    <>
      <tr>
        <td colSpan={2} className="font-semibold whitespace-nowrap">
          {entries.length > 0 ? (
            <Unfold open={open} onToggle={() => setOpen(!open)}>
              {name}
            </Unfold>
          ) : (
            name
          )}
        </td>
        {tops.length > 0 ? (
          <Space label={name} used={named.used} free={named.free} />
        ) : (
          <>
            <td className={amount}>—</td>
            <td />
            <td className={amount}>—</td>
          </>
        )}
        <td className="whitespace-nowrap">
          <Copies of={tops.map((each) => backedUp(each, status))} />
        </td>
        <td className="whitespace-nowrap">
          <Copies of={tops.map(replicated)} />
        </td>
      </tr>
      {open &&
        entries.map((each) => <DatasetRow key={each.dataset.name} entry={each} status={status} />)}
    </>
  );
}

/** One dataset under its name; one that carries none of the five takes a name people give it. */
function DatasetRow({ entry, status }: { entry: Paired; status: BackupStatus | undefined }) {
  const { t } = useI18n();
  const { dataset, path } = entry;
  const [renaming, setRenaming] = useState(false);
  const renamed = useRenamed(datasetPath(dataset.name));
  const press = useMenuPress();
  const row = (
    <tr {...(path ? {} : press)}>
      <td className="pl-4 whitespace-nowrap">
        {path ? titled(path) : dataset.title || '—'}
        {renaming && (
          <Rename
            title={dataset.title ?? ''}
            name={dataset.name}
            renamed={renamed}
            onClose={() => setRenaming(false)}
          />
        )}
      </td>
      <td className="font-mono text-xs">{dataset.name}</td>
      <Space label={dataset.name} used={entry.used} free={dataset.available} />
      <td className="whitespace-nowrap">
        <Copies of={[backedUp(entry, status)]} />
      </td>
      <td className="whitespace-nowrap" title={dataset.replication?.target}>
        <Copies of={[replicated(entry)]} />
      </td>
    </tr>
  );
  if (path) return row;
  return (
    <ContextMenuArea
      items={
        <MenuItem icon={Pencil} label={t('computers.rename')} onSelect={() => setRenaming(true)} />
      }
    >
      {row}
    </ContextMenuArea>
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
      <Status state="critical" size={14} label={`${t('machine.backup.failed')}: ${failed.error}`} />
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
