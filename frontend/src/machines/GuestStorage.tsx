import { Pencil } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ActionButtons } from '../choice';
import { Button, Input, Wide } from '../controls';
import { Cancel, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { guestPath, useMachineWrite } from './api';
import type { Guest, GuestDisk, GuestSettingsChange } from './contract';
import { amount, Failure, Space, SpaceHead, table } from './parts';
import { useFormats } from './words';

const GB = 1e9;

/** The whole GB that hold `bytes`, as the agent takes a size. */
const wholeGB = (bytes: number) => Math.ceil(bytes / GB);

/** A guest's root and volumes, each with what it holds and the most it may, and the change of
 * that size. */
export function GuestStorage({ guest }: { guest: Guest }) {
  const { t } = useI18n();
  const format = useFormats();
  const [resizing, setResizing] = useState<GuestDisk | null>(null);
  const heading = t('machine.page.storage');
  if (!guest.disks)
    return (
      <Headed heading={heading}>
        <p role="alert" className="text-sm text-danger">
          {t('machine.guest.storage.outdated')}
        </p>
      </Headed>
    );
  return (
    <Headed heading={heading}>
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.guest.disk.path')}</th>
              <th>{t('machine.guest.disk.volume')}</th>
              <SpaceHead />
              <th className="text-right!">{t('machine.size')} GB</th>
              <th className="text-right!">{t('machine.snapshots')} GB</th>
              <th>
                <span className="sr-only">{t('machine.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {guest.disks.map((disk) => (
              <tr key={disk.device}>
                <td className="font-mono text-xs whitespace-nowrap">{disk.path}</td>
                <td className="font-mono text-xs whitespace-nowrap">{disk.volume ?? '—'}</td>
                {disk.size !== undefined && disk.used !== undefined ? (
                  <Space
                    label={disk.path}
                    used={disk.used}
                    free={Math.max(0, disk.size - disk.used)}
                  />
                ) : (
                  <>
                    <td className={amount}>
                      {disk.used !== undefined ? format.gb(disk.used) : '—'}
                    </td>
                    <td />
                    <td className={amount}>—</td>
                  </>
                )}
                <td className={amount}>{disk.size !== undefined ? format.gb(disk.size) : '—'}</td>
                <td className={amount}>
                  {disk.snapshots !== undefined ? format.gb(disk.snapshots) : '—'}
                </td>
                <td className="pr-0! text-right whitespace-nowrap">
                  <ActionButtons
                    actions={[
                      {
                        icon: Pencil,
                        label: t('machine.guest.disk.resize'),
                        onSelect: () => setResizing(disk),
                      },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Wide>
      {resizing && <DiskSize guest={guest} disk={resizing} onClose={() => setResizing(null)} />}
    </Headed>
  );
}

/** One disk's size in whole GB. It never goes below what the disk holds, the root's snapshots
 * included, nor a virtual machine's root below its size; what the machine still refuses it
 * says with its reason. */
function DiskSize({
  guest,
  disk,
  onClose,
}: {
  guest: Guest;
  disk: GuestDisk;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const held = disk.size !== undefined ? String(wholeGB(disk.size)) : '';
  const [size, setSize] = useState(held);
  const grows = guest.kind === 'vm' && disk.volume === undefined;
  const least = Math.max(
    1,
    wholeGB(disk.used ?? 0),
    grows && disk.size !== undefined ? wholeGB(disk.size) : 0,
  );
  const save = useMachineWrite(
    (api, body: GuestSettingsChange) => api.send('PUT', guestPath(guest.name), body),
    onClose,
  );
  const value = Number(size);
  const valid = size !== held && Number.isInteger(value) && value >= least;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) save.mutate({ disks: [{ device: disk.device, size: value * GB }] });
  };
  return (
    <Modal heading={`${t('machine.guest.disk.resize')}: ${disk.path}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={`${t('machine.size')} (GB)`}>
          {(id) => (
            <Input
              id={id}
              type="number"
              min={least}
              step={1}
              value={size}
              onChange={(event) => setSize(event.target.value)}
              required
              autoFocus
              autoComplete="off"
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" tone="primary" disabled={!valid || save.isPending}>
            {t('tree.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
