import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.CAMPUS_BASE_URL || 'http://127.0.0.1:5173/';
const output = 'artifacts/browser';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const findings = [], errors = [], requestFailures = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
const page = await context.newPage();
page.on('pageerror', e => errors.push(`${page.url()}\n${e.stack || e.message}`));
page.on('requestfailed', req => requestFailures.push({ url: req.url(), error: req.failure()?.errorText }));
async function capture(name) {
  const toast = page.getByRole('button', { name: 'Dismiss notification', exact: true });
  if (await toast.count()) await toast.click();
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
}
async function visit(hash) { await page.goto(`${base}#${hash}`); await page.locator('h1').waitFor(); }
async function noOverflow(label) {
  const result = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
  assert.ok(result.content <= result.width + 1, `${label} overflows: ${JSON.stringify(result)}`);
}
try {
  await visit('overview');
  await page.locator('.illustrated-campus-image').waitFor();
  assert.equal(await page.locator('.illustrated-hotspot').count(), 45);
  await page.waitForFunction(() => document.querySelector('.illustrated-campus-image')?.complete && document.querySelector('.illustrated-campus-image')?.naturalWidth > 0);
  await noOverflow('Desktop overview');
  await capture('desktop-overview');
  findings.push('Desktop overview loads the local LPU illustration and 45 numbered hotspots without overflow.');

  await page.locator('a[href="#map"]').click();
  await page.locator('.illustrated-campus-image').waitFor();
  await page.getByRole('tab', { name: 'Map index', exact: true }).click();
  assert.equal(await page.locator('.reference-results .explorer-place').count(), 50);
  await page.getByLabel('Find a campus block or landmark').fill('architecture');
  await page.locator('.reference-results .explorer-place-select').click();
  assert.match(await page.locator('.reference-selected').textContent(), /Architecture & Planning/);
  await page.getByRole('button', { name: 'Information', exact: true }).click();
  assert.match(await page.locator('dialog').textContent(), /2020 reference/);
  assert.equal(await page.locator('dialog').getByRole('button', { name: 'Get directions', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByLabel('Find a campus block or landmark').fill('computer science');
  await page.locator('.reference-results .explorer-place-select').click();
  assert.match(await page.locator('.reference-selected').textContent(), /BLOCK 34/);
  await noOverflow('Desktop illustration');
  await capture('desktop-illustration');
  await page.getByLabel('Find a campus block or landmark').fill('');
  findings.push('All 50 reference blocks are searchable; Architecture has dated details without invented directions, and Computer Science highlights Block 34.');

  await page.getByRole('button', { name: 'Fit LPU campus', exact: true }).click();
  await page.getByRole('tab', { name: 'Plan route', exact: true }).click();
  await page.getByLabel('Starting point', { exact: true }).selectOption('gate');
  await page.getByLabel('Destination', { exact: true }).selectOption('library');
  await page.getByRole('button', { name: 'Find my route', exact: true }).click();
  await page.locator('.route-result').waitFor();
  assert.match(await page.locator('.route-result').textContent(), /1,074 m/);
  await page.locator('.leaflet-overlay-pane .route-line').waitFor();
  await noOverflow('Desktop map');
  await capture('desktop-map');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  assert.equal(await page.locator('.lpu-map.expanded').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.lpu-map.expanded').count(), 0);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.getByRole('button', { name: 'Fit LPU campus', exact: true }).click();
  findings.push('Gate to Library draws a 1,074 m mapped route; zoom, fit, fullscreen and Escape work.');

  await page.getByRole('button', { name: 'Satellite', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0 || document.querySelector('.map-message')?.textContent.includes('Satellite imagery could not load'), null, { timeout: 20000 });
  findings.push(`Satellite imagery: ${await page.locator('.leaflet-tile-loaded').count()} loaded tiles.`);
  await page.getByRole('button', { name: 'Campus', exact: true }).click();
  assert.ok(await page.locator('.leaflet-campusGeography-pane path').count() >= 450);
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Illustrated', exact: true }).click();
    await page.locator('.illustrated-campus-image').waitFor();
    await page.getByTitle('Block 7: Pharmaceutical Science', { exact: true }).hover();
    await page.getByRole('button', { name: 'Campus', exact: true }).click();
    await page.locator('.leaflet-campusGeography-pane path').first().waitFor();
  }
  findings.push('Repeated zoom, tooltip, and map-view changes complete without Leaflet teardown errors.');

  await page.getByLabel('Destination', { exact: true }).selectOption('cricket-ground');
  await page.getByRole('button', { name: 'Find my route', exact: true }).click();
  await page.locator('.route-unavailable').waitFor();
  assert.equal(await page.locator('.route-line').count(), 0);
  assert.match(await page.locator('.route-unavailable a').getAttribute('href'), /google.com\/maps\/dir/);
  findings.push('Unconnected destinations remove the route and offer Google Maps.');

  await page.evaluate(() => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (_success, failure) => failure({ code: 1 }) } }));
  await page.getByRole('button', { name: 'Locate me', exact: true }).click();
  assert.match(await page.locator('.map-message').textContent(), /Location was unavailable/);
  await page.evaluate(() => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: success => success({ coords: { latitude: 31.26055, longitude: 75.706795 } }) } }));
  await page.getByRole('button', { name: 'Locate me', exact: true }).click();
  assert.equal(await page.getByLabel('Starting point', { exact: true }).inputValue(), 'current');
  await page.getByLabel('Destination', { exact: true }).selectOption('library');
  await page.getByRole('button', { name: 'Find my route', exact: true }).click();
  assert.match(await page.locator('.route-result').textContent(), /1,074 m/);
  findings.push('Simulated geolocation handles denial and routes from an on-campus coordinate.');

  await page.getByLabel('Find a campus block or landmark').fill('Block 37');
  await page.getByRole('tab', { name: 'Places', exact: true }).click();
  await page.locator('.map-place-results .explorer-place-select').click();
  assert.match(await page.locator('.selected-place').textContent(), /Central Library/);
  await page.getByRole('button', { name: 'Save Central Library', exact: true }).click();
  await visit('saved');
  await page.reload();
  assert.equal(await page.locator('.place-card').count(), 1);
  assert.match(await page.locator('.place-card').textContent(), /Central Library/);
  findings.push('Block search selects Central Library and bookmarks persist after reload.');

  await visit('lost-found');
  await page.getByRole('button', { name: 'Report an item', exact: true }).click();
  await page.locator('input[name="title"]').fill('Blue astronomy notebook');
  await page.locator('textarea[name="description"]').fill('A blue notebook with a constellation drawing on its cover.');
  await page.locator('select[name="location"]').selectOption('library');
  await page.locator('input[type="file"]').setInputFiles({ name: 'test-item.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0S8AAAAASUVORK5CYII=', 'base64') });
  await page.locator('.photo-preview').waitFor();
  await page.getByRole('button', { name: 'Save report', exact: true }).click();
  await page.locator('.item-card').filter({ hasText: 'Blue astronomy notebook' }).waitFor();
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('campusly:reports:v1'))[0].photo.startsWith('data:image/jpeg')));
  await page.reload();
  await page.locator('.item-card').filter({ hasText: 'Blue astronomy notebook' }).click();
  await page.getByRole('button', { name: 'Mark as reunited', exact: true }).click();
  assert.match(await page.locator('.item-card').textContent(), /Reunited/);
  findings.push('Native report dialog compresses a photo, saves a report, restores it, and marks it reunited.');

  await visit('services');
  await page.getByLabel('Search campus services').fill('Block 37');
  assert.equal(await page.locator('.place-card').count(), 1);
  await noOverflow('Desktop directory');
  await capture('desktop-directory');

  await page.setViewportSize({ width: 390, height: 844 });
  await visit('overview');
  await page.locator('.illustrated-campus-image').waitFor();
  await noOverflow('Mobile overview');
  await capture('mobile-overview');
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await page.locator('a[href="#map"]').click();
  await page.getByRole('tab', { name: 'Plan route', exact: true }).click();
  await page.getByRole('button', { name: 'Find my route', exact: true }).click();
  await page.locator('.route-result').waitFor();
  await noOverflow('Mobile map');
  await capture('mobile-map');
  await page.getByRole('button', { name: 'Illustrated', exact: true }).click();
  await page.getByRole('button', { name: 'Fit LPU campus', exact: true }).click();
  await page.locator('.illustrated-campus-image').waitFor();
  await noOverflow('Mobile illustration');
  await capture('mobile-illustration');
  await visit('lost-found');
  await noOverflow('Mobile lost and found');
  await capture('mobile-lost-found');
  findings.push('390px mobile overview, navigation, map and lost-and-found have no horizontal overflow.');

  assert.deepEqual(errors, [], 'Browser runtime errors');
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify({ date: new Date().toISOString(), findings, errors, requestFailures }, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ findings, errors, requestFailures }, null, 2));
