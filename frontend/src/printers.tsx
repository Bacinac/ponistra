import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { getJson } from './api';
import { Check, Input, Radio } from './controls';
import { Cancel, Modal } from './dialogs';
import { useI18n } from './i18n';
import { runJob } from './jobs';
import { primaryButton } from './styles';

/** A device of a site's network that prints what a document is made into (F4-9). */
export interface SitePrinter {
  id: string;
  title: string;
  site: string;
  two_sided: boolean;
}

export interface PrintAsked {
  printer: string;
  copies: number;
  first?: number;
  last?: number;
  two_sided: boolean;
}

export const PRINTERS = ['printers'];

/** The sites' printers, which the server asks again at most every ten minutes. */
export const usePrinters = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: PRINTERS,
    queryFn: () =>
      getJson<{ printers: SitePrinter[] }>('/api/network/printers').then(
        ({ printers }) => printers,
      ),
    enabled,
    staleTime: 600_000,
  });

/** Prints the document on a site's printer, in the queue of jobs until the printer is done. */
export function usePrintOn(nodeId: string) {
  return useMutation({
    mutationFn: ({ name, ...asked }: PrintAsked & { name: string }) =>
      runJob('print', { document: nodeId, ...asked }, name),
  });
}

/** A printer's name in a list of printers of more than one site. */
export function printerLabel(printer: SitePrinter, printers: SitePrinter[]): string {
  return printers.some((each) => each.site !== printer.site)
    ? `${printer.title} · ${printer.site}`
    : printer.title;
}

export function PrintDialog({
  printer,
  heading,
  onPrint,
  onClose,
}: {
  printer: SitePrinter;
  heading: string;
  onPrint: (asked: PrintAsked) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [copies, setCopies] = useState('1');
  const [some, setSome] = useState(false);
  const [first, setFirst] = useState('1');
  const [last, setLast] = useState('1');
  const [twoSided, setTwoSided] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    onPrint({
      printer: printer.id,
      copies: Number(copies),
      ...(some ? { first: Number(first), last: Number(last) } : {}),
      two_sided: printer.two_sided && twoSided,
    });
    onClose();
  }

  return (
    <Modal heading={heading} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex w-28 flex-col gap-1 text-sm">
          {t('print.copies')}
          <Input
            type="number"
            required
            min={1}
            max={99}
            value={copies}
            onChange={(event) => setCopies(event.target.value)}
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm">{t('print.pages')}</legend>
          <Radio
            name="pages"
            label={t('print.pagesAll')}
            checked={!some}
            onChange={() => setSome(false)}
          />
          <Radio
            name="pages"
            label={t('print.pagesSome')}
            checked={some}
            onChange={() => setSome(true)}
          />
          {some && (
            <div className="flex items-end gap-3 pl-6">
              <label className="flex w-24 flex-col gap-1 text-sm">
                {t('print.from')}
                <Input
                  type="number"
                  required
                  min={1}
                  value={first}
                  onChange={(event) => setFirst(event.target.value)}
                />
              </label>
              <label className="flex w-24 flex-col gap-1 text-sm">
                {t('print.to')}
                <Input
                  type="number"
                  required
                  min={Number(first) || 1}
                  value={last}
                  onChange={(event) => setLast(event.target.value)}
                />
              </label>
            </div>
          )}
        </fieldset>
        {printer.two_sided && (
          <Check label={t('print.twoSided')} checked={twoSided} onChange={setTwoSided} />
        )}
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton}>
            {t('print.print')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
