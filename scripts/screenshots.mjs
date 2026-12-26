// Скриншоты состояний для проверки вёрстки: node scripts/screenshots.mjs <url> <папка> [состояния через запятую]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const [url = 'http://localhost:4173/', out = 'test-results/shots', only] = process.argv.slice(2);
const states = only?.split(',') ?? ['received', 'matching', 'decision', 'invoiced', 'verifying', 'assembling', 'shipped', 'completed'];
const devices = { desktop: { width: 1366, height: 900 }, mobile: { width: 390, height: 844 } };

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
await Promise.all(
  Object.entries(devices).map(async ([name, viewport]) => {
    const context = await browser.newContext({ viewport, locale: 'ru-RU', deviceScaleFactor: 1, reducedMotion: 'reduce', bypassCSP: true });
    const page = await context.newPage();
    for (const state of states) {
      await page.goto(`${url}?state=${state}`);
      await page.waitForFunction(() => !location.search && document.querySelector('#status-title'));
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: '.mobile-bar { position: static !important; }' });
      if (state === 'invoiced') await page.screenshot({ path: `${out}/readme-${name}.png` });
      await page.screenshot({ path: `${out}/${name}-${state}.png`, fullPage: true });
    }
  }),
);
await browser.close();
