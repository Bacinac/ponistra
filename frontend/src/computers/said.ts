import { hostError, type HostLine } from '../containers/data';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Said } from '../machines/Line';
import { workstation, type Computer, type Summary } from './data';

export function replacedBy(name: string, t: (key: MessageKey) => string) {
  return t('computers.replacedBy').replace('{name}', name);
}

/** Whether a computer that should answer does not: a server, neither replaced nor gone. */
const lost = (computer: Computer) =>
  !computer.connected && !computer.replaced_by && !computer.left_at && !workstation(computer);

/** Whether a computer is connected, with when it was last seen or what replaced it. */
export function useComputerSaid() {
  const { t, formatDate } = useI18n();
  return (computer: Computer): Said => {
    if (computer.connected) return { state: 'ok', label: t('computers.connected') };
    if (computer.replaced_by) return { state: 'off', label: replacedBy(computer.replaced_by, t) };
    const label = computer.seen_at
      ? `${t('computers.offline')} · ${t('computers.seen')} ${formatDate(computer.seen_at)}`
      : t('computers.offline');
    return { state: lost(computer) ? 'unreachable' : 'off', label };
  };
}

export const CHANNELS: Record<string, MessageKey> = {
  stable: 'computers.channel.stable',
  test: 'computers.channel.test',
};
const SEVERITIES = ['critical', 'warning', 'info'] as const;

/** The alerts that last and are not ignored, the gravest first. */
function raised(computer: Computer) {
  return computer.alerts
    .filter((alert) => !alert.cleared_at && computer.ignored[alert.id] !== alert.text)
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}

/** The system a computer runs, as a server with another Linux names its own: the version and the
 * channel it follows, or the record that replaced it. */
function described(computer: Computer, t: (key: MessageKey) => string) {
  if (computer.replaced_by) return replacedBy(computer.replaced_by, t);
  const image = computer.facts.image;
  const channel = image?.channel;
  return [
    ['Ponistra OS', image?.booted?.version].filter(Boolean).join(' '),
    channel && CHANNELS[channel] ? t(CHANNELS[channel]) : channel,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A computer's state with the system it runs in the tooltip. */
export function useComputerState() {
  const { t } = useI18n();
  const said = useComputerSaid();
  return (computer: Computer): Said => {
    const now = said(computer);
    const system = computer.replaced_by ? '' : described(computer, t);
    return { ...now, label: [now.label, system].filter(Boolean).join(' · ') };
  };
}

/** What is wrong with a computer, the gravest first: the alerts it raised that last and are not
 * ignored, what they do not tell (Ponistra that would go down with it, guests another machine
 * leads, that run here as another's copy or are held stopped) and its guests' Docker hosts that
 * cannot be read; their failed containers stand on the Containers tile. */
export function useComputerFaults() {
  const { t, language } = useI18n();
  return (computer: Computer, summary: Summary | undefined, hosts: HostLine[]) => {
    if (computer.replaced_by || computer.left_at) return [];
    const { away = [], leads = [], held = [] } = summary?.copies ?? {};
    const told = (label: MessageKey, names: string[]) =>
      names.length ? [{ critical: false, said: `${t(label)} ${names.join(', ')}` }] : [];
    return [
      ...raised(computer)
        .filter((alert) => alert.severity !== 'info')
        .map((alert) => ({
          critical: alert.severity === 'critical',
          said: alert.said?.[language] ?? alert.text,
        })),
      ...(summary?.alone
        ? [{ critical: true, said: t(`health.standby.problem.${summary.alone}`) }]
        : []),
      ...hosts
        .filter((host) => !host.stopped && !host.counts)
        .map((host) => ({ critical: true, said: `${host.name} · ${hostError(host, t)}` })),
      ...told(
        'computers.copies.ledAway',
        away.map((each) => `${each.guest} → ${each.target}`),
      ),
      ...told('computers.copies.leads', leads),
      ...told(
        'machine.standby.held',
        held.map((each) => `${each.guest} (${each.why})`),
      ),
    ].sort((a, b) => Number(b.critical) - Number(a.critical));
  };
}
