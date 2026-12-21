import type { ReactNode } from 'react';
import { Labelled } from '../dialogs';
import { useI18n } from '../i18n';
import { usePressure } from './api';
import type { Guest, GuestResources, GuestResourcesChange } from './contract';
import { useFormats } from './parts';
import { Input } from '../controls';

/** A guest's resources as its form holds them: cores as typed, memory in GB. */
export interface ResourceDraft {
  cores: string;
  set: string;
  guarantee: string;
  cap: string;
  limit: string;
  reserve: string;
  hotplug: string;
}

// The agent takes memory in steps of half a GB.
const STEP = 5e8;
const bytes = (gigabytes: string) => Math.round((Number(gigabytes) * 1e9) / STEP) * STEP;
const gigabytes = (bytes: number | undefined) =>
  bytes === undefined ? '' : String(Math.round(bytes / 1e7) / 100);

/** None where the machine's agent is older than the model and gives no resources. */
export function draftOf(
  resources:
    | {
        cpu: Partial<GuestResources['cpu']> & { cores: number };
        memory: Partial<GuestResources['memory']> & { limit: number };
      }
    | undefined,
): ResourceDraft | null {
  if (!resources) return null;
  const { cpu, memory } = resources;
  return {
    cores: String(cpu.cores),
    set: cpu.set ?? '',
    guarantee: cpu.guarantee === undefined ? '' : String(cpu.guarantee),
    cap: cpu.cap === undefined ? '' : String(cpu.cap),
    limit: gigabytes(memory.limit),
    reserve: gigabytes(memory.guarantee),
    hotplug: gigabytes(memory.hotplug),
  };
}

/** What changed between the draft held and the one now, as the agent takes it; none when
 * nothing did. Giving cores alone unpins a pinned guest. */
export function changeOf(
  held: ResourceDraft | null,
  now: ResourceDraft | null,
): GuestResourcesChange | null {
  if (!held || !now) return null;
  const cpu: NonNullable<GuestResourcesChange['cpu']> = {};
  if (now.set !== held.set) {
    if (now.set) cpu.set = now.set;
    else cpu.cores = Number(now.cores);
  } else if (!now.set && now.cores !== held.cores) cpu.cores = Number(now.cores);
  if (now.guarantee !== held.guarantee) cpu.guarantee = Number(now.guarantee);
  if (now.cap !== held.cap) cpu.cap = now.cap === '' ? 0 : Number(now.cap);
  const memory: NonNullable<GuestResourcesChange['memory']> = {};
  if (now.limit !== held.limit) memory.limit = bytes(now.limit);
  if (now.reserve !== held.reserve) memory.guarantee = bytes(now.reserve);
  if (now.hotplug !== held.hotplug) memory.hotplug = bytes(now.hotplug);
  const change: GuestResourcesChange = {
    ...(Object.keys(cpu).length > 0 && { cpu }),
    ...(Object.keys(memory).length > 0 && { memory }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

const SET = '\\d+(-\\d+)?(,\\d+(-\\d+)?)*';

/** Processors and memory of a guest to be made or changed, the same for a container and a VM;
 * a VM's memory is all guaranteed, so it has only how far it grows while it runs. */
export function ResourceFields({
  kind,
  held,
  draft,
  set,
  used,
}: {
  kind: Guest['kind'];
  held: ResourceDraft | null;
  draft: ResourceDraft | null;
  set: (draft: ResourceDraft) => void;
  /** What a guest that runs uses now, beside the cap being set. */
  used?: ReactNode;
}) {
  const { t } = useI18n();
  if (!held || !draft) return <Outdated />;
  const cores = Number(draft.set ? held.cores : draft.cores) || 512;
  const input = (
    label: string,
    name: keyof ResourceDraft,
    limits: {
      min?: number;
      max?: number;
      step?: number | 'any';
      pattern?: string;
      disabled?: boolean;
    },
  ) => (
    <Labelled label={label}>
      {(id) => (
        <Input
          id={id}
          type={limits.pattern ? 'text' : 'number'}
          value={draft[name]}
          onChange={(event) => set({ ...draft, [name]: event.target.value })}
          required={held[name] !== '' && !limits.pattern && !limits.disabled && name !== 'cap'}
          autoComplete="off"
          spellCheck={false}
          {...limits}
        />
      )}
    </Labelled>
  );
  return (
    <>
      <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-semibold">{t('machine.resource.cpu')}</legend>
        {input(t('machine.resources.cores'), 'cores', {
          min: 1,
          max: 512,
          step: 1,
          disabled: draft.set !== '',
        })}
        {input(t('machine.resources.set'), 'set', { pattern: SET })}
        {input(t('machine.resources.guarantee'), 'guarantee', {
          min: 0.01,
          max: cores,
          step: 0.01,
        })}
        {input(t('machine.resources.cap'), 'cap', { min: 0.01, max: cores, step: 0.01 })}
      </fieldset>
      <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-semibold">{t('machine.resource.memory')} (GB)</legend>
        {input(t('machine.resources.cap'), 'limit', { min: 0.5, max: 100_000, step: 0.5 })}
        {kind === 'lxc'
          ? input(t('machine.resources.guarantee'), 'reserve', {
              min: 0,
              max: Number(draft.limit) || undefined,
              step: 0.5,
            })
          : input(t('machine.resources.hotplug'), 'hotplug', {
              min: 0,
              max: 100_000,
              step: 0.5,
            })}
        {used && <div className="col-span-full text-sm">{used}</div>}
      </fieldset>
    </>
  );
}

/** A guest's processors as given, `4 cores` or, pinned, `4 cores (0-3)`, and its guarantee and
 * cap where it has them. */
export function useProcessors() {
  const { t, tCount } = useI18n();
  const format = useFormats();
  return (cpu: GuestResources['cpu'], full = false) =>
    [
      `${tCount('machine.cores', cpu.cores)}${cpu.set ? ` (${cpu.set})` : ''}`,
      full && `${t('machine.guest.guarantee')} ${format.number(cpu.guarantee)}`,
      full && cpu.cap && `${t('machine.guest.cap')} ${format.number(cpu.cap)}`,
    ]
      .filter(Boolean)
      .join(' · ');
}

/** In place of a guest's resources where the machine's agent is older than their model, or of
 * its memory without the file cache where the agent is older than that measure. */
export function Outdated({ memory }: { memory?: boolean }) {
  const { t } = useI18n();
  return (
    <p role="alert" className="text-sm text-danger">
      {t(memory ? 'machine.memoryUsed.outdated' : 'machine.resources.outdated')}
    </p>
  );
}

/** What a guest uses of its memory now without the file cache, the part its cap must hold:
 * `0` where it was not measured, none for a guest the machine does not measure (a stopped one)
 * or while it gathers, `outdated` on an agent older than the measure. */
export function useMemoryUsed(guest: string): { used?: number; outdated: boolean } {
  const now = usePressure().data;
  const used = now?.guests.find((each) => each.name === guest)?.values.memory_used;
  return { used, outdated: !!now && now.machine.memory_used === undefined };
}

/** A guest's memory in use beside its cap, as its page and its settings say it. */
export function MemoryUsed({ guest, limit }: { guest: string; limit?: number }) {
  const { t } = useI18n();
  const format = useFormats();
  const { used, outdated } = useMemoryUsed(guest);
  const cap = limit !== undefined && ` / ${format.space(limit)}`;
  if (outdated)
    return (
      <>
        {cap}
        <Outdated memory />
      </>
    );
  return (
    <>
      <span className="text-muted">{t('machine.guest.uncached')}</span>{' '}
      {used ? format.space(used) : '—'}
      {cap}
    </>
  );
}
