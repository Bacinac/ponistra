import { expect, type Page } from '@playwright/test';

/** An SFTP connection added by hand from Files, by the address of its files. */
export async function addLocation(
  page: Page,
  connection: { name: string; host: string; path: string; user: string; password: string },
) {
  const { name, host, path, user, password } = connection;
  await page.goto('/files');
  await page.getByRole('button', { name: 'Dodaj vezu' }).click();
  await page.getByLabel('Vrsta').selectOption('sftp');
  await page.getByRole('textbox', { name: 'Naziv' }).fill(name);
  await page.getByRole('textbox', { name: 'Poslužitelj', exact: true }).fill(host);
  await page.getByRole('textbox', { name: 'Mapa' }).fill(path);
  await page.getByRole('textbox', { name: 'Korisničko ime' }).fill(user);
  await page.getByLabel('Lozinka', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Spremi' }).click();
  const link = page.getByRole('main').getByRole('link', { name, exact: true });
  await expect(link).toBeVisible();
  return (await link.getAttribute('href'))!;
}

/** The check stack's SFTP server added as a connection and opened in Files. */
export async function openLocation(page: Page, name: string) {
  await addLocation(page, { name, host: 'sftp', path: 'files', user: 'sftp', password: 'sftpsftp' });
  await page.getByRole('main').getByRole('link', { name, exact: true }).click();
  await expect(page).toHaveURL(/\/files\/location%3A[0-9a-f-]{36}$/);
  return page.getByRole('navigation', { name: 'Mape' }).filter({ visible: true });
}

export async function removeLocation(page: Page, name: string) {
  await page.goto('/files');
  const kept = page.getByRole('main').getByRole('link', { name, exact: true });
  await kept.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Ukloni vezu' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ukloni vezu' }).click();
  await expect(kept).toBeHidden();
}
