import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true');
}

test.describe('planning in the demo county', () => {
  test('draws the clear route and explains why the shortest route is red', async ({ page }) => {
    await ready(page);
    await expect(page.getByTestId('machine-name')).toHaveText('Tractor + 875 bu grain cart');
    const result = page.getByTestId('plan-result');
    await expect(result.getByText('Clears every span')).toBeVisible();
    await expect(page.getByTestId('safe-stats')).toContainText('5.2 mi');
    const conflicts = page.getByTestId('conflicts');
    await expect(conflicts).toContainText('Nighthawk Ave over Willow Creek');
    await expect(conflicts).toContainText('Weighs 49.3 tons; posted limit is 10.0 tons.');
  });

  test('opens a bridge and shows each check', async ({ page }) => {
    await ready(page);
    await page.getByTestId('conflicts').getByTestId('crossing').first().click();
    const detail = page.getByTestId('structure-detail');
    await expect(
      detail.getByRole('heading', { name: 'Nighthawk Ave over Willow Creek' }),
    ).toBeVisible();
    await expect(detail.getByTestId('check-posted-gross')).toContainText('49.3 tons of 10.0 tons');
    await expect(detail.getByTestId('check-width')).toContainText('to spare');
    await expect(detail).toContainText('Steel truss, thru');
    await detail.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByTestId('plan-result')).toBeVisible();
  });

  test('shows turn-by-turn directions', async ({ page }) => {
    await ready(page);
    await page.getByTestId('toggle-directions').click();
    const steps = page.getByTestId('directions');
    await expect(steps).toContainText('Head west on 200th Street (F32)');
    await expect(steps).toContainText('Turn right onto Meadow Avenue (N16)');
    await expect(steps).toContainText('Arrive at destination');
  });

  test('a combine with its header mounted has no route; on its cart it does', async ({ page }) => {
    await ready(page);
    await page.getByTestId('tab-machines').click();
    await page
      .getByTestId('machine-list')
      .getByRole('button', { name: /^Combine \+ 40 ft header/ })
      .click();
    await page.getByTestId('config').getByRole('radio', { name: 'Header mounted' }).click();
    await expect(page.getByTestId('no-route')).toBeVisible();
    await expect(page.getByTestId('plan-result')).toContainText('too narrow');
    await page.getByTestId('config').getByRole('radio', { name: 'Header on cart' }).click();
    await expect(
      page.getByTestId('plan-result').getByText(/Clears every span|Clears, with cautions/),
    ).toBeVisible();
  });

  test('Iowa implement rules block the loaded cart and suggest a lighter load', async ({
    page,
  }) => {
    await ready(page);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('rules').selectOption('us-ia');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('no-route')).toBeVisible();
    await expect(page.getByTestId('advice')).toContainText('Carry at most');
    await page.getByRole('button', { name: 'Plan with this load' }).click();
    await expect(
      page.getByTestId('plan-result').getByText(/Clears every span|Clears, with cautions/),
    ).toBeVisible();
  });

  test('an empty cart is still over the 10-ton posting', async ({ page }) => {
    await ready(page);
    await page.getByTestId('load').getByRole('radio', { name: 'Empty' }).click();
    // Empty, the combination still weighs more than the 10-ton posting.
    await expect(page.getByTestId('conflicts')).toContainText('posted limit is 10.0 tons');
  });

  test('a county closure reroutes the trip', async ({ page }) => {
    await ready(page);
    await page.getByTestId('plan-result').getByTestId('crossing').first().click();
    await expect(page.getByTestId('structure-detail')).toContainText(
      'Meadow Ave over Willow Creek',
    );
    await page.getByTestId('add-advisory-here').click();
    await expect(page.getByTestId('advisory-target')).toContainText('Meadow Ave over Willow Creek');
    await page.getByTestId('advisory-type').selectOption('closure');
    await page.getByTestId('advisory-reason').fill('Deck replacement');
    await page.getByTestId('add-advisory').click();
    await expect(page.getByTestId('advisory')).toContainText('Deck replacement');
    await page.getByTestId('tab-plan').click();
    const result = page.getByTestId('plan-result');
    await expect(result).toBeVisible();
    await expect(
      result.getByTestId('crossing').filter({ hasText: 'Meadow Ave over Willow Creek' }),
    ).toHaveCount(0);
  });

  test('shares the route as a link that reopens the same plan', async ({ page, context }) => {
    await ready(page);
    await page.getByTestId('load').getByRole('radio', { name: 'Partial' }).click();
    await page.getByTestId('share').click();
    const url = await page.getByTestId('share-url').inputValue();
    expect(url).toContain('r=demo');
    expect(url).toContain('m=tractor-cart-875');
    expect(url).toContain('l=0.5');
    expect(url).toContain('f=p%3Acreek-bottom');
    const other = await context.newPage();
    await ready(other, url.replace(/^https?:\/\/[^/]+/, ''));
    await expect(other.getByTestId('load').getByRole('radio', { name: 'Partial' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(other.getByTestId('trip-from')).toHaveValue('creek-bottom');
  });

  test('creates a custom machine from a preset', async ({ page }) => {
    await ready(page);
    await page.getByTestId('tab-machines').click();
    await page.getByRole('button', { name: 'Copy and edit Tractor + 875 bu grain cart' }).click();
    await page.getByTestId('machine-name-input').fill('Our 1100 bu cart');
    await page.getByTestId('save-machine').click();
    await expect(page.getByTestId('machine-name')).toHaveText('Our 1100 bu cart');
    await page.reload();
    await expect(page.getByTestId('machine-name')).toHaveText('Our 1100 bu cart');
  });

  test('shows the version and build in About', async ({ page }) => {
    await ready(page);
    await page.getByTestId('open-about').click();
    await expect(page.getByTestId('version')).toContainText(/v\d+\.\d+\.\d+ · build \S+/);
  });

  test('keeps working offline', async ({ page, context }) => {
    await ready(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Give the service worker a moment to finish precaching.
    await page.waitForFunction(async () =>
      (await caches.keys()).some((k) => k.includes('precache')),
    );
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true');
    await expect(page.getByTestId('offline')).toBeVisible();
    await expect(page.getByTestId('plan-result').getByText('Clears every span')).toBeVisible();
    await context.setOffline(false);
  });
});
