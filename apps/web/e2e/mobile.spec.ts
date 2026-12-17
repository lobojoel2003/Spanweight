import { expect, test } from '@playwright/test';

test('works as a bottom sheet on a phone', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('machine-name')).toBeVisible();
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  await expect(page.getByRole('button', { name: 'Expand panel' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand panel' }).click();
  await expect(page.getByTestId('plan-result')).toBeAttached();
});
