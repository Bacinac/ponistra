import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useResources } from './api';
import { Datasets } from './Datasets';
import { Disks } from './Disks';
import { amount, Loaded, Space, SpaceHead, table, useFormats } from './parts';

/** The machine's disks and file systems and, on the hypervisor, its data and pools. */
export function Storage({ base }: { base: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      {base && <Datasets />}
      <Disks base={base} />
      <Filesystems />
    </div>
  );
}

function Filesystems() {
  const { t } = useI18n();
  const format = useFormats();
  const resources = useResources();
  return (
    <Headed heading={t('machine.filesystems')}>
      <Loaded query={resources}>
        {({ filesystems }) => (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead>
                <tr>
                  <th>{t('machine.data.name')}</th>
                  <th className="text-right!">{t('machine.size')}</th>
                  <SpaceHead />
                </tr>
              </thead>
              <tbody>
                {filesystems.map((each) => (
                  <tr key={each.path}>
                    <td className="font-mono text-xs">{each.path}</td>
                    <td className={amount}>{format.gigabytes(each.size)}</td>
                    <Space label={each.path} used={each.size - each.avail} free={each.avail} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Loaded>
    </Headed>
  );
}
