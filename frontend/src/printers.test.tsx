// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { I18nProvider } from './i18n/provider';
import { PrintDialog } from './printers';
import { printerLabel, type SitePrinter } from './sitePrinters';

const HP: SitePrinter = { id: '1:printer', title: 'Printer', site: 'Home', two_sided: false };
const DUPLEX: SitePrinter = { id: '2:office', title: 'Office', site: 'Annex', two_sided: true };

function shown(printer: SitePrinter) {
  const onPrint = vi.fn();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <PrintDialog printer={printer} heading={printer.title} onPrint={onPrint} onClose={onClose} />
    </I18nProvider>,
  );
  return { onPrint, onClose };
}

test('a printer of another site is told by its site', () => {
  expect(printerLabel(HP, [HP])).toBe('Printer');
  expect(printerLabel(HP, [HP, DUPLEX])).toBe('Printer · Home');
});

test('printing asks for all pages once and one side unless told otherwise', async () => {
  const { onPrint, onClose } = shown(HP);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryAllByRole('spinbutton')).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Ispiši' }));
  expect(onPrint).toHaveBeenCalledWith({ printer: '1:printer', copies: 1, two_sided: false });
  expect(onClose).toHaveBeenCalled();
});

test('a range of pages, copies and both sides go with the job', async () => {
  const { onPrint } = shown(DUPLEX);
  const copies = screen.getByRole('spinbutton', { name: 'Primjerci' });
  await userEvent.clear(copies);
  await userEvent.type(copies, '3');
  await userEvent.click(screen.getByRole('radio', { name: 'Raspon' }));
  const to = screen.getByRole('spinbutton', { name: 'Do' });
  await userEvent.clear(to);
  await userEvent.type(to, '4');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Obostrano' }));
  await userEvent.click(screen.getByRole('button', { name: 'Ispiši' }));
  expect(onPrint).toHaveBeenCalledWith({
    printer: '2:office',
    copies: 3,
    first: 1,
    last: 4,
    two_sided: true,
  });
});
