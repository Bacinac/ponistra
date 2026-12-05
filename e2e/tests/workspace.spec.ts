import { expect, test } from './fixtures';

test('Projects is offered only to the owner of the code workspace', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Moduli' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Projekti' })).toHaveCount(0);
});
