import { useQuery } from '@tanstack/react-query';
import { Plus, Printer as PrinterIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Headed, inline, inlineField } from '../headed';
import { useI18n } from '../i18n';
import { Fact, Facts, Pill } from '../machines/parts';
import { button, dangerButton, field, primaryButton } from '../styles';
import { read, type DiscoveredPrinter, type Printer, type Printers } from './api';
import { ActionButton, Page, Problem, Row, Unread, useAction, useSetting } from './rows';

const PRINTERS = ['seat', 'printers'] as const;

export function PrintersPage() {
  const { t } = useI18n();
  const printers = useSetting<Printers>('printers');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const all = printers.data?.printers ?? [];
  return (
    <Page title={t('seat.page.printers')}>
      <Headed
        heading={t('seat.printers.installed')}
        action={
          !adding && (
            <button type="button" className={button} onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden />
              {t('seat.printers.add')}
            </button>
          )
        }
      >
        {adding && <Add known={all} onDone={() => setAdding(false)} />}
        {!printers.data ? (
          <Unread error={printers.error} />
        ) : all.length === 0 ? (
          <p className="text-sm text-muted">{t('seat.printers.none')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {all.map((printer) => (
              <Installed
                key={printer.name}
                printer={printer}
                open={open === printer.name}
                onToggle={() => setOpen(open === printer.name ? null : printer.name)}
              />
            ))}
          </ul>
        )}
      </Headed>
    </Page>
  );
}

function Installed({
  printer,
  open,
  onToggle,
}: {
  printer: Printer;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const action = useAction(PRINTERS);
  const doing = action.isPending && action.variables?.path;
  const run = (path: string) =>
    action.mutate({ path: `printers/${path}`, body: { printer: printer.name } });
  return (
    <Row
      icon={PrinterIcon}
      name={printer.info || printer.name}
      state={t(`seat.printers.state.${printer.state}`)}
      marks={printer.default && <Pill tone="ok">{t('seat.printers.default')}</Pill>}
      open={open}
      onToggle={onToggle}
    >
      <Facts>
        <Fact label="seat.printers.model">{printer.make_and_model || '—'}</Fact>
        {printer.location && <Fact label="seat.printers.location">{printer.location}</Fact>}
        <Fact label="seat.printers.address">
          <span className="font-mono text-xs break-all">{printer.uri}</span>
        </Fact>
        {printer.reason && <Fact label="seat.printers.reason">{printer.reason}</Fact>}
      </Facts>
      <div className="flex flex-wrap gap-2">
        {!printer.default && (
          <ActionButton
            label={t('seat.printers.makeDefault')}
            busy={doing === 'printers/default' && t('seat.printers.makingDefault')}
            disabled={!!doing}
            onClick={() => run('default')}
          />
        )}
        <ActionButton
          label={t('seat.printers.test')}
          busy={doing === 'printers/test' && t('seat.printers.testing')}
          disabled={!!doing || !printer.accepting}
          onClick={() => run('test')}
        />
        <ActionButton
          label={t('seat.printers.remove')}
          busy={doing === 'printers/remove' && t('seat.printers.removing')}
          disabled={!!doing}
          look={dangerButton}
          onClick={() => run('remove')}
        />
      </div>
      {action.isSuccess && action.variables?.path === 'printers/test' && (
        <p role="status" className="text-sm">
          {t('seat.printers.tested')}
        </p>
      )}
      <Problem message={action.message} />
    </Row>
  );
}

/** A printer found on the network or given by its address: only one that speaks IPP Everywhere,
 * as the machine has no drivers to install. */
function Add({ known, onDone }: { known: Printer[]; onDone: () => void }) {
  const { t } = useI18n();
  const [address, setAddress] = useState('');
  const add = useAction(PRINTERS, onDone);
  const found = useQuery({
    queryKey: [...PRINTERS, 'discovered'],
    queryFn: () => read<DiscoveredPrinter[] | null>('printers/discovered'),
    retry: false,
  });
  const fresh = (found.data ?? []).filter((each) => !known.some((have) => have.uri === each.uri));
  const own = { 400: 'seat.printers.notEverywhere', 409: 'seat.printers.nameTaken' } as const;
  const adding = add.isPending && add.variables;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate({ path: 'printers', body: { address: address.trim() }, own });
  };
  return (
    <div className="flex flex-col gap-3 rounded border border-line p-3">
      <h3 className="text-sm font-semibold">{t('seat.printers.found')}</h3>
      {found.isPending ? (
        <p className="text-sm text-muted">{t('seat.printers.searching')}</p>
      ) : found.error ? (
        <Problem message={found.error.message} />
      ) : fresh.length === 0 ? (
        <p className="text-sm text-muted">{t('seat.printers.noneFound')}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {fresh.map((each) => (
            <li key={each.uri} className="flex min-w-0 items-center gap-3 text-sm">
              <PrinterIcon size={16} aria-hidden className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {each.info || each.make_and_model}
                {each.location && <span className="text-muted"> · {each.location}</span>}
              </span>
              <ActionButton
                label={t('seat.printers.addThis')}
                busy={
                  adding && 'uri' in adding.body && adding.body.uri === each.uri
                    ? t('seat.printers.adding')
                    : false
                }
                disabled={add.isPending}
                onClick={() => add.mutate({ path: 'printers', body: { uri: each.uri }, own })}
              />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className={inline}>
        <label className={inlineField}>
          <span className="text-muted">{t('seat.printers.byAddress')}</span>
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="ipp://"
            spellCheck={false}
            required
            className={field}
          />
        </label>
        <button type="button" className={button} onClick={onDone}>
          {t('tree.cancel')}
        </button>
        <ActionButton
          type="submit"
          label={t('seat.printers.addThis')}
          busy={adding && 'address' in adding.body ? t('seat.printers.adding') : false}
          disabled={add.isPending}
          look={primaryButton}
        />
      </form>
      <Problem message={add.message} />
    </div>
  );
}
