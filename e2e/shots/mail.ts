import { expect, type Page } from '@playwright/test';
import { shot } from './shot';

const inbox = (page: Page) =>
  page.getByRole('list', { name: /^(Pristigla pošta|Inbox)$/ }).getByRole('listitem');

shot('mail-list', async (page) => {
  await page.goto('/mail');
  await expect(inbox(page).first()).toBeVisible();
});

shot('mail-reader', async (page) => {
  await page.goto('/mail');
  await inbox(page).first().getByRole('link').first().click();
  await expect(page.locator('article')).toBeVisible();
});

shot('mail-compose', async (page) => {
  await page.goto('/mail');
  await page.getByRole('button', { name: /^(Nova poruka|New message)$/ }).click();
  return page.getByRole('dialog');
});
