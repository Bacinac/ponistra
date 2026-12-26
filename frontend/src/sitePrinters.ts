import { useMutation, useQuery } from '@tanstack/react-query';
import { getJson } from './api';
import { runJob } from './jobs';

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

const PRINTERS = ['printers'];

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
