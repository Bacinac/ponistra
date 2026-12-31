import { Cpu, MemoryStick, type LucideIcon } from 'lucide-react';
import { Status, TextLink, Tip } from '../controls';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { Alerts } from './Alerts';
import {
  underway,
  unsupported,
  useGuests,
  useHistory,
  usePressure,
  useMachine,
  useGuestUsage,
  useStandbys,
} from './api';
import type { Guest } from './contract';
import { Graphics } from './Graphics';
import { Load } from './Load';
import { machinePoints } from './points';
import { shown as shownAs } from './names';
import { Failure, Loaded, Meter } from './parts';
import { useFormats, useGuestWords } from './words';
import { Sampled } from './Pressure';
import { Outdated } from './Resources';
import { useSlots } from './slots';
import { Held } from './Standby';

/** The machine at a glance: what is wrong, only where something is, its load, what its guests are
 * given beside what it has, and what should run and does not. */
export function Overview() {
  const { t } = useI18n();
  const machine = useMachine();
  const history = useHistory('90m');
  const cards = usePressure(machine.isSuccess).data?.gpus;
  const { failedContainers } = useSlots();
  return (
    <div className="flex flex-col gap-6">
      <Loaded query={machine}>
        {({ hardware, os }) => (
          <>
            <Alerts />
            {os.variant === 'base' && <Allotted />}
            <section aria-label={t('machine.page.pressure')}>
              <Sampled query={history}>
                {(points) => (
                  <Load
                    points={machinePoints(points, hardware.cpus)}
                    memory={hardware.memory}
                    to="pressure"
                  />
                )}
              </Sampled>
            </section>
            <Graphics points={history.data?.points} cards={cards} to="pressure" />
            {os.variant === 'base' && <DownGuests />}
          </>
        )}
      </Loaded>
      {failedContainers}
    </div>
  );
}

/** What the guests that run or start with the machine are given beside what it has: a tile each
 * for the CPU and memory, its bar filled by what they are given, marked where their guarantee
 * ends, red past what the machine has for them; the words are in the icons' tooltips. */
function Allotted() {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const usage = useGuestUsage();
  if (unsupported(usage.error))
    return (
      <Headed heading={t('machine.allotted')}>
        <Outdated />
      </Headed>
    );
  if (!usage.data) return <Failure error={usage.error} />;
  const { cpu, memory } = usage.data;
  const guarantee = t('machine.guest.guarantee');
  return (
    <Headed heading={t('machine.allotted')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Given
          icon={Cpu}
          label={[
            t('machine.resource.cpu'),
            tCount('machine.cores', cpu.machine),
            `${guarantee} ${format.number(cpu.guaranteed)}`,
          ].join(' · ')}
          value={`${format.number(cpu.assigned)} / ${format.number(cpu.machine)}`}
          share={(100 * cpu.assigned) / cpu.machine}
          guaranteed={(100 * cpu.guaranteed) / cpu.machine}
          over={cpu.overcommitted}
        />
        <Given
          icon={MemoryStick}
          label={[
            t('machine.resource.memory'),
            `${guarantee} ${format.space(memory.guaranteed)}`,
            `${t('machine.allotted.machine')} ${format.space(memory.machine)}`,
          ].join(' · ')}
          value={`${format.space(memory.assigned)} / ${format.space(memory.guests)}`}
          share={(100 * memory.assigned) / memory.guests}
          guaranteed={(100 * memory.guaranteed) / memory.guests}
          over={memory.overcommitted}
        />
      </div>
    </Headed>
  );
}

function Given({
  icon: Icon,
  label,
  value,
  share,
  guaranteed,
  over,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  share: number;
  guaranteed: number;
  over: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="ponistra-card flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-2 text-sm">
        <Tip text={label} className="text-muted">
          <Icon size={16} aria-hidden />
        </Tip>
        <span className={`ml-auto tabular-nums ${over ? 'font-medium text-danger' : ''}`}>
          {value}
        </span>
        {over && <Status state="critical" label={t('machine.allotted.over')} />}
      </div>
      <Meter narrow label={label} share={share} alarmed={over} said={null} mark={guaranteed} />
    </div>
  );
}

/** Whether a guest should run and does not: one that does not start with the machine was stopped
 * on purpose, and one a restore replaced only waits to be deleted. */
function down(guest: Guest): boolean {
  if (guest.status === 'Error') return true;
  return guest.autostart && guest.status !== 'Running' && !underway(guest) && !guest.replaced_at;
}

function DownGuests() {
  const { t } = useI18n();
  const words = useGuestWords();
  const guests = useGuests();
  const standbys = useStandbys();
  if (!guests.data) return <Failure error={guests.error} />;
  const shown = guests.data.filter(down);
  if (shown.length === 0) return null;
  return (
    <Headed heading={t('machine.guests.down')}>
      <ul className="flex flex-col gap-2 text-sm">
        {shown.map((guest) => {
          const held = standbys.data?.find((each) => each.guest === guest.name)?.held;
          return (
            <li key={guest.name} className="flex flex-wrap items-center gap-2">
              <TextLink to={`guests/${encodeURIComponent(guest.name)}`} className="font-medium">
                {shownAs(guest)}
              </TextLink>
              <Status
                state={guest.status === 'Error' ? 'critical' : 'stopped'}
                label={[words.status(guest.status), guest.error].filter(Boolean).join(': ')}
              />
              {held && <Held reason={held} />}
            </li>
          );
        })}
      </ul>
    </Headed>
  );
}
