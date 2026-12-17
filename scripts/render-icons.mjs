// Render PWA icons from apps/web/public/favicon.svg with the preinstalled Chromium.
// Usage: node scripts/render-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../apps/web/public/favicon.svg', import.meta.url), 'utf8');
const out = (name) => new URL(`../apps/web/public/${name}`, import.meta.url);
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(size, file, { maskable = false } = {}) {
  const inner = maskable
    ? `<div style="width:${size}px;height:${size}px;background:#1f3d2b;display:grid;place-items:center">
         <div style="width:${size * 0.78}px;height:${size * 0.78}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></div>`
    : `<div style="width:${size}px;height:${size}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>`;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${inner}</body></html>`,
  );
  writeFileSync(
    out(file),
    await page.screenshot({
      omitBackground: !maskable,
      clip: { x: 0, y: 0, width: size, height: size },
    }),
  );
  console.log('wrote', file);
}

await render(192, 'icons/icon-192.png');
await render(512, 'icons/icon-512.png');
await render(512, 'icons/maskable-512.png', { maskable: true });
await render(180, 'apple-touch-icon.png', { maskable: true });
await browser.close();
