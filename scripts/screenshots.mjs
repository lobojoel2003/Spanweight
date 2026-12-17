// Capture README screenshots from a running preview server (npm run preview).
// Usage: node scripts/screenshots.mjs [baseUrl]
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4173/';
const out = new URL('../docs/images/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();

async function open(options, hash = '') {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(base + hash);
  await page.getByTestId('map').and(page.locator('[data-ready=true]')).waitFor();
  await page.waitForTimeout(1500);
  return { context, page };
}

const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

// 1. Hero: loaded grain cart, the clear route and why the shortest is red.
{
  const { page, context } = await open(desktop);
  await page.screenshot({ path: `${out}hero.png` });
  // 2. A bridge that fails, with every check.
  await page.getByTestId('conflicts').getByTestId('crossing').first().click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}bridge-detail.png` });
  await context.close();
}

// 3. Night theme in the cab, combine on its header cart.
{
  const { page, context } = await open({ ...desktop, colorScheme: 'dark' });
  await page.getByTestId('tab-machines').click();
  await page
    .getByTestId('machine-list')
    .getByRole('button', { name: /^Combine \+ 40 ft header/ })
    .click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}night-combine.png` });
  await context.close();
}

// 4. Iowa implement rules: no clear route, load advice.
{
  const { page, context } = await open(desktop);
  await page.getByTestId('open-settings').click();
  await page.getByTestId('rules').selectOption('us-ia');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await page.getByTestId('advice').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}load-advice.png` });
  await context.close();
}

// 5. County engineer embargoing a bridge.
{
  const { page, context } = await open(desktop);
  await page.getByTestId('plan-result').getByTestId('crossing').first().click();
  await page.getByTestId('add-advisory-here').click();
  await page.getByTestId('advisory-type').selectOption('embargo');
  await page.getByTestId('advisory-gross').fill('15');
  await page.getByTestId('advisory-reason').fill('Scour at the north abutment');
  await page.getByPlaceholder('e.g. County Engineer').fill('Prairie Bend County Engineer');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}closures.png` });
  await context.close();
}

// 6. Phone.
{
  const { page, context } = await open({ ...devices['Pixel 7'] });
  await page.screenshot({ path: `${out}phone.png` });
  await context.close();
}

await browser.close();
console.log(`Screenshots written to ${out}`);
