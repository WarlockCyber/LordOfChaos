// E2E smoke test: boots the built app, starts scenarios, moves the wizard,
// casts a summon spell, ends the turn so the AI reacts, and reports console errors.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 4173;
const URL = `http://127.0.0.1:${PORT}/`;
mkdirSync('screenshots', { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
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

async function cellToClient(page, x, y) {
  const point = await page.evaluate(
    ([cx, cy]) => {
      const r = window.__locRenderer;
      return r && r.cellToClient ? r.cellToClient(cx, cy) : null;
    },
    [x, y],
  );
  if (!point) throw new Error(`cellToClient(${x}, ${y}) returned null`);
  return point;
}

const errors = [];
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.setDefaultTimeout(15000);

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.screenshot({ path: 'screenshots/01-menu.png' });
  console.log('menu title:', (await page.textContent('h1'))?.trim());

  await page.click('button.primary');
  await page.waitForSelector('.map canvas');
  await page.waitForFunction(() => window.__locModelsReady === true, { timeout: 20000 });
  await sleep(800);
  await page.waitForTimeout(600);
  const modelStats = await page.evaluate(() => {
    const r = window.__locRenderer;
    const kinds = { model: 0, sprite: 0 };
    if (r && r.unitViews) for (const v of r.unitViews.values()) kinds[v.kind] = (kinds[v.kind] ?? 0) + 1;
    const grass = r?.tileMeshes?.get?.('grass');
    const mapImg = grass?.material?.map?.image;
    const hdTile = !!mapImg && mapImg.tagName === 'IMG' && mapImg.naturalWidth >= 64;
    const itemModels = (r?.itemViews ?? []).filter((iv) => iv && iv.root?.visible && iv.key.startsWith('model:')).length;
    const itemSprites = (r?.itemViews ?? []).filter((iv) => iv && iv.root?.visible && iv.key.startsWith('sprite:')).length;
    const scenery = performance
      .getEntriesByType('resource')
      .filter((e) => e.name.includes('/models/kaykit/nature/')).length;
    return { kinds, shadows: !!r?.renderer?.shadowMap?.enabled, hdTile, itemModels, itemSprites, scenery };
  });
  console.log('models loaded:', JSON.stringify(modelStats));
  if (modelStats.kinds.model < 1) errors.push('no 3D unit models were created');
  if (!modelStats.shadows) errors.push('shadow map is disabled');
  if (!modelStats.hdTile) errors.push('HD terrain textures were not applied in the 3D view');
  if (modelStats.itemModels < 1) errors.push('map items are not rendered as 3D models');
  if (modelStats.scenery < 2) errors.push('tree/cauldron scenery models were not requested');
  await page.screenshot({ path: 'screenshots/02-game.png' });

  // Cast "Гоблин" (summon, no target needed) and check the spell fx fire.
  await page.click('.spell-row:has-text("Гоблин")');
  await sleep(120);
  const fxActive = await page.evaluate(() => {
    const r = window.__locRenderer;
    if (!r || !r.fx) return false;
    if (typeof r.fx.active === 'boolean') return r.fx.active;
    if (Array.isArray(r.fx.items)) return r.fx.items.length > 0;
    return false;
  });
  console.log('spell fx active:', fxActive);
  if (!fxActive) errors.push('summon spell did not start any visual effects');
  await sleep(320);
  const logAfterSummon = await page.textContent('.log');
  console.log('log has summon:', /призывает/i.test(logAfterSummon ?? ''));
  await page.screenshot({ path: 'screenshots/21-fx-summon-3d.png' });

  // Click cell (10, 9) — one step east of the player's wizard at (9, 9).
  const p = await cellToClient(page, 10, 9);
  await page.mouse.click(p.x, p.y);
  await sleep(400);
  await page.screenshot({ path: 'screenshots/03-after-summon-move.png' });
  const sidebar = await page.textContent('.sidebar');
  console.log('AP after move:', sidebar.match(/AP\s*(\d+)/)?.[1]);

  // End turn; AI should play and hand the turn back.
  await page.click('button:has-text("Завершить ход")');
  await sleep(2500);
  await page.screenshot({ path: 'screenshots/04-after-ai.png' });
  const sidebarEnd = await page.textContent('.sidebar');
  console.log('round after end turn:', sidebarEnd.match(/Раунд\s*(\d+)/)?.[1]);

  // --- Saves and sound ----------------------------------------------------
  const saveState = await page.evaluate(() => {
    const raw = localStorage.getItem('loc.autosave.v1');
    const sfxState = window.__locSfx?.ctx?.state ?? 'none';
    return { hasAuto: !!raw, turn: raw ? JSON.parse(raw).state.turn : null, sfxState };
  });
  console.log('autosave:', JSON.stringify(saveState));
  if (!saveState.hasAuto) errors.push('autosave was not written after the turn');
  if (saveState.turn !== 2) errors.push(`autosave turn expected 2, got ${saveState.turn}`);
  if (saveState.sfxState !== 'running') errors.push(`audio context is not running: ${saveState.sfxState}`);

  await page.click('button:has-text("Сохранить")');
  await sleep(150);
  const manual = await page.evaluate(() => !!localStorage.getItem('loc.save.v1'));
  console.log('manual save written:', manual);
  if (!manual) errors.push('manual save slot was not written');

  // Reload: the menu should offer to continue and to load the manual slot.
  await page.goto(URL, { waitUntil: 'networkidle' });
  const menuSaves = await page.evaluate(() => ({
    cont: !!document.querySelector('.continue-btn'),
    text: document.querySelector('.menu-extra')?.textContent ?? '',
  }));
  console.log('menu save buttons:', JSON.stringify(menuSaves.text.replace(/\s+/g, ' ').trim().slice(0, 120)));
  if (!/Продолжить/.test(menuSaves.text)) errors.push('menu does not offer to continue the autosave');
  if (!/Загрузить сохранение/.test(menuSaves.text)) errors.push('menu does not offer the manual save');

  // Mute toggle persists in localStorage.
  await page.click('.menu-extra button:has-text("Звук")');
  const mutedOn = await page.evaluate(() => localStorage.getItem('loc.sound.muted'));
  await page.click('.menu-extra button:has-text("Звук")');
  const mutedOff = await page.evaluate(() => localStorage.getItem('loc.sound.muted'));
  console.log('mute toggle:', mutedOn, '->', mutedOff);
  if (mutedOn !== '1' || mutedOff !== '0') errors.push('sound mute toggle did not persist');
  await page.screenshot({ path: 'screenshots/34-menu-saves.png' });

  // Continue the autosave: the game resumes on round 2 with a fresh canvas.
  await page.click('.continue-btn:has-text("Продолжить")');
  await page.waitForSelector('.map canvas');
  await page.waitForFunction(() => window.__locModelsReady === true, { timeout: 20000 });
  await sleep(700);
  const restored = (await page.textContent('.topline'))?.replace(/\s+/g, ' ').trim() ?? '';
  console.log('restored:', restored);
  if (!/Раунд\s*2/.test(restored)) errors.push(`restored game is not on round 2: ${restored}`);
  await page.screenshot({ path: 'screenshots/07-restored.png' });

  // Import: the exported JSON loads through the hidden file input.
  const exported = await page.evaluate(() => localStorage.getItem('loc.save.v1'));
  writeFileSync('/tmp/loc-import.json', exported ?? '');
  writeFileSync('/tmp/loc-bad.json', '{ not a save');
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('input.file-input', '/tmp/loc-bad.json');
  await sleep(200);
  const badMsg = (await page.textContent('.save-msg'))?.trim() ?? '';
  console.log('bad import message:', badMsg);
  if (!/JSON/.test(badMsg)) errors.push('corrupted import did not show an error');
  await page.setInputFiles('input.file-input', '/tmp/loc-import.json');
  await page.waitForSelector('.map canvas');
  await sleep(700);
  const imported = (await page.textContent('.topline'))?.replace(/\s+/g, ' ').trim() ?? '';
  console.log('imported:', imported);
  if (!/Раунд\s*2/.test(imported)) errors.push(`imported save is not on round 2: ${imported}`);

  // Second scenario: Slayer's Dungeon.
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.click('.scenario-card:has-text("Slayer")');
  await page.locator('label:has-text("Вид") select').selectOption('flat');
  await page.click('button.primary');
  await page.waitForSelector('.map canvas');
  await sleep(600);
  await page.screenshot({ path: 'screenshots/05-dungeon.png' });
  console.log('dungeon started:', (await page.textContent('.topline'))?.replace(/\s+/g, ' ').trim());

  // Third scenario: Ragaril's Domain (single player).
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.click('.scenario-card:has-text("Ragaril")');
  await page.click('button.primary');
  await page.waitForSelector('.map canvas');
  await sleep(600);
  await page.click('button:has-text("Завершить ход")');
  await sleep(1800);
  await page.screenshot({ path: 'screenshots/06-ragaril.png' });
  console.log('ragaril round:', (await page.textContent('.sidebar'))?.match(/Раунд\s*(\d+)/)?.[1]);

  // Story campaign: start mission 1 (briefing replaces the opening dialogue), check the mission card.
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('loc.story.v1'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('button:has-text("Начать сюжетную кампанию")');
  // Pre-mission briefing screen: mission description + king's instructions.
  await page.waitForSelector('.briefing-card');
  const briefingText = (await page.locator('.briefing-card').textContent())?.replace(/\s+/g, ' ').trim() ?? '';
  console.log('briefing:', briefingText.slice(0, 110));
  if (!/Король Ларан/.test(briefingText)) errors.push('story briefing has no king instructions');
  if (!/Первое поручение/.test(briefingText)) errors.push('story briefing has no mission title');
  await page.screenshot({ path: 'screenshots/08-story-briefing.png' });
  await page.click('button:has-text("Начать миссию")');
  await page.waitForSelector('.map canvas');
  await page.waitForFunction(() => window.__locModelsReady === true, { timeout: 40000 });
  await sleep(800);
  const hasDialogue = (await page.locator('.dialogue-modal').count()) > 0;
  console.log('story opening dialogue shown:', hasDialogue);
  if (hasDialogue) errors.push('story mission must not repeat the king dialogue after the briefing');
  const missionCard = (await page.locator('.mission-card').textContent())?.replace(/\s+/g, ' ').trim() ?? '';
  console.log('story mission card:', missionCard.slice(0, 90));
  if (!/Миссия 1\. Первое поручение/.test(missionCard)) errors.push(`story mission card missing: ${missionCard}`);
  const storyFlags = await page.evaluate(() => {
    const raw = localStorage.getItem('loc.story.v1');
    return raw ? JSON.parse(raw).missionIndex : null;
  });
  console.log('story saved index:', storyFlags);
  if (storyFlags !== 0) errors.push('story progress was not saved');
  await page.screenshot({ path: 'screenshots/09-story-mission.png' });

  console.log('console errors:', errors.length ? errors : 'none');
  if (errors.length) process.exitCode = 1;
} catch (e) {
  console.error('SMOKE FAILED:', e);
  process.exitCode = 1;
} finally {
  // Close the browser with a bound so a stuck GPU process cannot hang CI,
  // then terminate the preview server and exit explicitly.
  await Promise.race([browser?.close().catch(() => {}), sleep(3000)]);
  server.kill('SIGTERM');
  process.exit(process.exitCode ?? 0);
}
