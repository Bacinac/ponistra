import { Info } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Input, Select, Status, Tip, Wide } from '../controls';
import { Labelled } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { unsupported, useGuest, useGuests, useJournal, useJournalUnits, useMachine } from './api';
import type { JournalEntry } from './contract';
import { shown } from './names';
import { Failure, Loaded, table } from './parts';

/** The levels to filter by, each with the more severe ones, as journalctl names them. */
const PRIORITIES = ['err', 'warning', 'notice', 'info'] as const;

/** A time of a `datetime-local` field as RFC 3339, empty while the field is. */
const moment = (local: string) => (local ? new Date(local).toISOString() : '');

const tone = (priority: number) =>
  priority <= 3 ? 'text-danger' : priority === 4 ? '' : 'text-muted';

/** The machine's journal, or on a server one guest's (`?guest=`), filtered by service, level and
 * time, newest first; a start of the machine or the guest stands between two boots' records. */
export function Journal({ base }: { base: boolean }) {
  const { t } = useI18n();
  const [search, setSearch] = useSearchParams();
  const guest = (base && search.get('guest')) || '';
  const choose = (name: string) => setSearch(name ? { guest: name } : {}, { replace: true });
  const source = base && <Source guest={guest} onChange={choose} />;
  return (
    <Headed heading={t('machine.journal')}>
      {guest ? (
        <GuestJournal key={guest} guest={guest} source={source} />
      ) : (
        <Read source={source} />
      )}
    </Headed>
  );
}

/** Whose journal is read: the machine's own or one of its guests'. */
function Source({ guest, onChange }: { guest: string; onChange: (name: string) => void }) {
  const { t } = useI18n();
  const machine = useMachine().data;
  const guests = useGuests().data ?? [];
  return (
    <Labelled label={t('machine.journal.source')}>
      {(id) => (
        <Select id={id} value={guest} onChange={(event) => onChange(event.target.value)}>
          <option value="">{machine ? machine.title || machine.hostname : ''}</option>
          {guest && !guests.some((each) => each.name === guest) && (
            <option value={guest}>{guest}</option>
          )}
          {guests.map((each) => (
            <option key={each.name} value={each.name}>
              {shown(each)}
            </option>
          ))}
        </Select>
      )}
    </Labelled>
  );
}

function GuestJournal({ guest, source }: { guest: string; source: ReactNode }) {
  const found = useGuest(guest);
  return (
    <Loaded query={found}>
      {(data) => <Read guest={guest} stopped={data.status !== 'Running'} source={source} />}
    </Loaded>
  );
}

function Read({
  guest,
  stopped,
  source,
}: {
  guest?: string;
  stopped?: boolean;
  source: ReactNode;
}) {
  const { t } = useI18n();
  const [unit, setUnit] = useState('');
  const [priority, setPriority] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const units = useJournalUnits(guest, !stopped);
  const journal = useJournal(
    guest,
    { unit, priority, since: moment(since), until: moment(until) },
    !stopped,
  );
  const entries = journal.data?.pages.flatMap((page) => page.entries) ?? [];
  const outdated = unsupported(journal.error);
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {source}
        {!stopped && !outdated && (
          <>
            <Labelled label={t('machine.journal.unit')}>
              {(id) => (
                <Select id={id} value={unit} onChange={(event) => setUnit(event.target.value)}>
                  <option value="">{t('machine.journal.unit.all')}</option>
                  {units.data?.map((each) => (
                    <option key={each} value={each}>
                      {each}
                    </option>
                  ))}
                </Select>
              )}
            </Labelled>
            <Labelled label={t('machine.journal.priority')}>
              {(id) => (
                <Select
                  id={id}
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                >
                  <option value="">{t('machine.journal.priority.all')}</option>
                  {PRIORITIES.map((each) => (
                    <option key={each} value={each}>
                      {t(`machine.journal.priority.${each}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Labelled>
            <Labelled label={t('machine.journal.since')}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  value={since}
                  max={until || undefined}
                  onChange={(event) => setSince(event.target.value)}
                />
              )}
            </Labelled>
            <Labelled label={t('machine.journal.until')}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  value={until}
                  min={since || undefined}
                  onChange={(event) => setUntil(event.target.value)}
                />
              )}
            </Labelled>
          </>
        )}
      </div>
      {stopped ? (
        <p className="text-sm text-muted">{t('machine.journal.stopped')}</p>
      ) : outdated ? (
        <p role="alert" className="text-sm text-danger">
          {t('machine.journal.outdated')}
        </p>
      ) : (
        <>
          <Failure error={journal.error} />
          {journal.isPending ? (
            !journal.error && <p className="text-sm text-muted">{t('machine.loading')}</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted">{t('machine.journal.none')}</p>
          ) : (
            <Entries entries={entries} />
          )}
          {journal.hasNextPage && (
            <div>
              <Button
                disabled={journal.isFetchingNextPage}
                onClick={() => void journal.fetchNextPage()}
              >
                {t('machine.journal.older')}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Entries({ entries }: { entries: JournalEntry[] }) {
  const { t, formatSecond } = useI18n();
  return (
    <Wide>
      <table className={table}>
        <thead>
          <tr>
            <th>{t('machine.journal.at')}</th>
            <th>{t('machine.journal.level')}</th>
            <th>{t('machine.journal.unit')}</th>
            <th className="w-full">{t('machine.journal.message')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => {
            const level = `machine.journal.level.${entry.priority}` as MessageKey;
            const booted = index > 0 && entries[index - 1].boot !== entry.boot;
            return (
              <Fragment key={`${entry.at}-${index}`}>
                {booted && (
                  <tr>
                    <td colSpan={4} className="text-center text-xs text-muted">
                      {t('machine.journal.boot')}
                    </td>
                  </tr>
                )}
                <tr className="align-top">
                  <td className="whitespace-nowrap tabular-nums">{formatSecond(entry.at)}</td>
                  <td>
                    {entry.priority <= 4 ? (
                      <Status
                        state={entry.priority <= 3 ? 'critical' : 'warning'}
                        label={t(level)}
                      />
                    ) : (
                      <Tip text={t(level)}>
                        <Info aria-hidden size={16} className="text-muted" />
                      </Tip>
                    )}
                  </td>
                  <td className="font-mono text-xs whitespace-nowrap">
                    {entry.unit ?? entry.identifier ?? '—'}
                    {entry.pid !== undefined && (
                      <span className="ml-1 text-muted">[{entry.pid}]</span>
                    )}
                  </td>
                  <td
                    className={`font-mono text-xs break-all whitespace-pre-wrap ${tone(entry.priority)}`}
                  >
                    {entry.message}
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Wide>
  );
}
