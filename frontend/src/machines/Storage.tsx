import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useResources } from './api';
import { Datasets } from './Datasets';
import { Disks } from './Disks';
import { amount, Loaded, Space, SpaceHead, table } from './parts';
import { useFormats } from './words';
import { Wide } from '../controls';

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
  const resources = useResources();
  return (
    <Loaded query={resources}>
      {({ filesystems }) => <FilesystemTable filesystems={filesystems} />}
    </Loaded>
  );
}

/** File systems by where they are mounted, a machine's or a server's without Ponistra OS. */
export function FilesystemTable({
  filesystems,
}: {
  filesystems: { path: string; size: number; avail: number }[];
}) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <Headed heading={t('machine.filesystems')}>
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.data.name')}</th>
              <th className="text-right!">{t('machine.size')} GB</th>
              <SpaceHead />
            </tr>
          </thead>
          <tbody>
            {filesystems.map((each) => (
              <tr key={each.path}>
                <td className="font-mono text-xs">{each.path}</td>
                <td className={amount}>{format.gb(each.size)}</td>
                <Space label={each.path} used={each.size - each.avail} free={each.avail} />
              </tr>
            ))}
          </tbody>
        </table>
      </Wide>
    </Headed>
  );
}
