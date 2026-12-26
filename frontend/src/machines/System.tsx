import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { ClearedAlerts } from './Alerts';
import { useMachine } from './api';
import type { Machine } from './contract';
import { Image } from './Image';
import { Interfaces } from './Interfaces';
import { Fact, Facts, Loaded } from './parts';
import { useFormats } from './words';
import { Ponistra, RenameMachine } from './Ponistra';
import { useRestart } from './restarting';
import { Sensors } from './Sensors';
import { useSlots } from './slots';
import { Tasks } from './Tasks';
import { ActionsMenu, MenuItem, MenuSeparator } from '../menu';
import { Status } from '../controls';

/** The machine itself: what it is and what it runs beside how warm it is, its link to Ponistra and
 * who may manage it, then what was done on it. A desktop, which has no page of its network, shows
 * its interfaces here. What Ponistra adds stands also while the machine does not answer, as its
 * recovery key is needed just then. */
export function System() {
  const { t } = useI18n();
  const machine = useMachine();
  const { access } = useSlots();
  return (
    <div className="@container flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 @4xl:grid-cols-2">
        <div className={column}>
          <Loaded query={machine}>
            {(data) => (
              <>
                <MachinePart machine={data} />
                <Image os={data.os} />
              </>
            )}
          </Loaded>
        </div>
        <div className={column}>
          {machine.data && (
            <>
              <Sensors />
              <Ponistra />
            </>
          )}
          {access}
        </div>
      </div>
      {machine.data && (
        <>
          {machine.data.os.variant !== 'base' && (
            <Headed heading={t('machine.page.network')}>
              <Interfaces />
            </Headed>
          )}
          <Tasks />
          <ClearedAlerts />
        </>
      )}
    </div>
  );
}

const column = 'flex min-w-0 flex-col gap-6';

/** What a board's maker left in its firmware instead of a name or a number. */
const UNFILLED =
  /^(system (product name|version|serial number|manufacturer)|default string|to be filled.*|not specified|none|o\.e\.m\.)$/i;

const filled = (value: string | undefined) => !!value && !UNFILLED.test(value.trim());

function MachinePart({ machine }: { machine: Machine }) {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const [renaming, setRenaming] = useState(false);
  const restart = useRestart(machine);
  const { hardware, security } = machine;
  const secureBoot =
    security.secure_boot === null
      ? 'machine.secureBoot.legacy'
      : security.secure_boot
        ? 'machine.secureBoot.on'
        : 'machine.secureBoot.off';
  return (
    <Headed
      heading={t('machine.machine')}
      action={
        <ActionsMenu>
          <MenuItem icon={Pencil} label={t('machine.rename')} onSelect={() => setRenaming(true)} />
          {restart.item && (
            <>
              <MenuSeparator />
              {restart.item}
            </>
          )}
        </ActionsMenu>
      }
    >
      {restart.said}
      {renaming && <RenameMachine current={machine.hostname} onClose={() => setRenaming(false)} />}
      <Facts>
        <Fact label="machine.hostname">{machine.hostname}</Fact>
        <Fact label="machine.bootedAt">{format.date(machine.booted_at)}</Fact>
        <Fact label="machine.hardware">
          {[hardware.vendor, hardware.product, hardware.version].filter(filled).join(' ')}
        </Fact>
        {filled(hardware.serial) && <Fact label="machine.serial">{hardware.serial}</Fact>}
        <Fact label="machine.cpu">
          {hardware.cpu} · {tCount('machine.cores', hardware.cpus)}
        </Fact>
        <Fact label="machine.memory">{format.space(hardware.memory)}</Fact>
        <Fact label="machine.secureBoot">
          <Status
            state={security.secure_boot ? 'ok' : security.secure_boot === null ? 'off' : 'warning'}
            label={t(secureBoot)}
          />
        </Fact>
        <Fact label="machine.tpm">{security.tpm || t('machine.tpm.none')}</Fact>
      </Facts>
    </Headed>
  );
}
