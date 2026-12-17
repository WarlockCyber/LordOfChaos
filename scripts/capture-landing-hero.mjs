// Captures clean hero images (map canvas only, no UI) from the running app for
// the landing asset pack: public/landing/hero/hero-3d.png and
// hero-3d-dungeon.png. Requires a built dist/ (npm run build).
// Run: node scripts/capture-landing-hero.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 4175;
const URL = `http://127.0.0.1:${PORT}/`;
mkdirSync('public/landing/hero', { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
});

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await sleep(250);
  }
  throw new Error('preview server did not start');
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'],
  });

  // 1) Many Coloured Land: wizard + summoned goblins, zoomed in.
  {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.click('button.primary');
    await page.waitForSelector('canvas');
    await page.waitForFunction(() => window.__locModelsReady === true, { timeout: 25000 });
    await page.click('.spell-row:has-text("Гоблин")');
    await sleep(900);
    for (let i = 0; i < 5; i++) {
      await page.click('.zoom-controls button:first-child');
      await sleep(120);
    }
    await sleep(900);
    await page.evaluate(() => document.querySelectorAll('.zoom-controls').forEach((el) => el.remove()));
    await sleep(150);
    await page.locator('.map canvas').screenshot({ path: 'public/landing/hero/hero-3d.png' });
    console.log('saved hero/hero-3d.png');
    await page.close();
  }

  // 2) Slayer's Dungeon: walls and floor, zoomed in.
  {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.click('.scenario-card:has-text("Slayer")');
    await page.click('button.primary');
    await page.waitForSelector('canvas');
    await page.waitForFunction(() => window.__locModelsReady === true, { timeout: 25000 });
    for (let i = 0; i < 7; i++) {
      await page.click('.zoom-controls button:first-child');
      await sleep(120);
    }
    await sleep(900);
    await page.evaluate(() => document.querySelectorAll('.zoom-controls').forEach((el) => el.remove()));
    await sleep(150);
    await page.locator('.map canvas').screenshot({ path: 'public/landing/hero/hero-3d-dungeon.png' });
    console.log('saved hero/hero-3d-dungeon.png');
    await page.close();
  }
} catch (e) {
  console.error('HERO CAPTURE FAILED:', e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  try {
    if (server.pid) process.kill(-server.pid, 'SIGTERM');
  } catch {
    /* already gone */
  }
  process.exit(process.exitCode ?? 0);
}
