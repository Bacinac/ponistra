import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useResources } from './api';
import { Backups } from './Backups';
import { Datasets } from './Datasets';
import { Disks } from './Disks';
import { Loaded, Meter, table, useFormats } from './parts';

/** The machine's disks and file systems and, on the hypervisor, its data, pools and backups. */
export function Storage({ base }: { base: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      {base && <Datasets />}
      <Disks pools={base} />
      <Filesystems />
      {base && <Backups />}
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
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.filesystem')}</th>
                <th className="w-1/2">{t('machine.used')}</th>
                <th>{t('machine.free')}</th>
              </tr>
            </thead>
            <tbody>
              {filesystems.map((each) => (
                <tr key={each.path}>
                  <td className="font-mono text-xs">{each.path}</td>
                  <td>
                    <Meter share={((each.size - each.avail) / each.size) * 100} label={each.path} />
                  </td>
                  <td className="tabular-nums">
                    {format.bytes(each.avail)} / {format.bytes(each.size)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Loaded>
    </Headed>
  );
}
