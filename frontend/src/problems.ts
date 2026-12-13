import type { MessageKey } from './i18n/hr';

type Translate = (key: MessageKey) => string;

/** What a problem the installation's watch raised says, by its key: `service:<name>`,
    `queue:<name>`, `disk:<holds joined by +>`, `snapshots`, `archive`, `offsite`, `standby`,
    `replaced`, `address`, `takeover`, `telegram` or `source:<name>`. */
export function problemText(key: string, t: Translate): string {
  const [kind, name = ''] = key.split(':');
  switch (kind) {
    case 'service':
      return `${t(`health.service.${name}` as MessageKey)}: ${t('health.silent')}`;
    case 'queue':
      return `${t(`health.queue.${name}` as MessageKey)}: ${t('health.problem.queue')}`;
    case 'disk':
      return `${t(name.includes('+') ? 'health.disk.both' : (`health.disk.${name}` as MessageKey))}: ${t('health.problem.disk')}`;
    case 'snapshots':
      return t('health.problem.snapshots');
    case 'snapshot':
      return t('health.problem.snapshot');
    case 'repository':
      return t('health.problem.repository');
    case 'archive':
      return t('health.problem.archive');
    case 'offsite':
      return t('health.problem.offsite');
    case 'standby':
      return t('health.problem.standby');
    case 'replaced':
      return t('health.problem.replaced');
    case 'address':
      return t('health.problem.address');
    case 'takeover':
      return t('health.problem.takeover');
    case 'telegram':
      return t('health.problem.telegram');
    case 'source':
      return `${t('health.problem.source')}: ${key.slice(kind.length + 1)}`;
    default:
      throw new Error(`Unknown problem ${key}`);
  }
}
