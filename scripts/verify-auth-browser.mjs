import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createAuthService } from '../server/auth.mjs';

const base = process.env.CAMPUS_BASE_URL || 'http://127.0.0.1:5173/';
const output = 'artifacts/browser';
const clientId = '123456789-browser-test.apps.googleusercontent.com';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const findings = [], errors = [];
await mkdir(output, { recursive: true });
let fixtureServer, fixtureService;
async function noOverflow(page, name) {
  const size = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
  assert.ok(size.content <= size.width + 1, `${name} overflows: ${JSON.stringify(size)}`);
}

try {
  const live = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await live.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}#account`);
  await page.locator('.sign-in-setup').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled(), false);
  assert.match(await page.locator('.sign-in-setup').textContent(), /Google sign-in is being connected/);
  await noOverflow(page, 'Desktop account setup');
  await page.screenshot({ path: `${output}/account-setup-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page, 'Mobile account setup');
  await page.screenshot({ path: `${output}/account-setup-mobile.png`, fullPage: true });
  findings.push('The real local app displays a disabled Google button and clear pending setup status, with no fake signed-in user. Desktop and mobile have no overflow.');
  await live.close();

  // Isolated test server and Google SDK fixture. The real app has no test-login endpoint.
  fixtureServer = createServer();
  await new Promise(resolve => fixtureServer.listen(0, '127.0.0.1', resolve));
  const fixtureOrigin = `http://127.0.0.1:${fixtureServer.address().port}`;
  fixtureService = createAuthService({ clientId, databasePath: ':memory:', origins: [new URL(base).origin, fixtureOrigin], verifyToken: async credential => {
    const prefix = 'isolated-browser-google-credential:';
    if (!credential.startsWith(prefix)) throw new Error('Test verifier rejects this credential');
    return { sub: 'browser-fixture-google-user', name: 'Alex Campus', email: 'alex@example.test', email_verified: true, iss: 'https://accounts.google.com', aud: clientId, exp: Math.floor(Date.now() / 1000) + 3600, nonce: credential.slice(prefix.length) };
  } });
  fixtureServer.on('request', fixtureService.handle);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route('**/api/auth/**', async route => {
    const request = route.request(), url = new URL(request.url());
    const upstream = await context.request.fetch(fixtureOrigin + url.pathname + url.search, { method: request.method(), headers: { ...request.headers(), host: new URL(fixtureOrigin).host }, ...(request.postData() ? { data: request.postData() } : {}) });
    await route.fulfill({ response: upstream });
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem('campusly:lpu:saved:v1')) localStorage.setItem('campusly:lpu:saved:v1', JSON.stringify(['library']));
    window.google = { accounts: { id: {
      initialize: config => { window.__fixtureGoogle = config; },
      renderButton: element => {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = 'Continue with Google';
        button.onclick = () => window.__fixtureGoogle.callback({ credential: window.__fixtureReject ? 'rejected-browser-test-credential' : `isolated-browser-google-credential:${window.__fixtureGoogle.nonce}` });
        element.appendChild(button);
      },
      cancel: () => {}, disableAutoSelect: () => {},
    } } };
  });
  const accountPage = await context.newPage();
  accountPage.on('pageerror', error => errors.push(error.stack || error.message));
  await accountPage.goto(`${base}#overview`);
  await accountPage.getByRole('button', { name: 'Sign in', exact: true }).click();
  await accountPage.getByRole('button', { name: 'Continue with Google', exact: true }).waitFor();
  await accountPage.screenshot({ path: `${output}/account-sign-in-dialog.png`, fullPage: true });
  await accountPage.evaluate(() => { window.__fixtureReject = true; });
  await accountPage.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await accountPage.locator('dialog .account-error').waitFor();
  assert.equal(await accountPage.getByRole('button', { name: 'Open account menu', exact: true }).count(), 0);
  await accountPage.evaluate(() => { window.__fixtureReject = false; });
  await accountPage.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await accountPage.getByRole('button', { name: 'Open account menu', exact: true }).waitFor();
  const cookie = (await context.cookies()).find(cookie => cookie.name === 'campusly_session');
  assert.ok(cookie?.httpOnly);
  assert.equal(cookie.sameSite, 'Lax');
  assert.ok(!await accountPage.evaluate(() => Object.values(localStorage).some(value => value.includes('isolated-browser-google-credential') || value.includes('alex@example.test'))));
  await accountPage.getByRole('button', { name: 'Open account menu', exact: true }).click();
  await accountPage.locator('.account-menu').getByRole('button', { name: 'My account', exact: true }).click();
  await accountPage.locator('.account-welcome').waitFor();
  assert.match(await accountPage.locator('.account-welcome').textContent(), /Alex.*alex@example.test/);
  assert.match(await accountPage.locator('.account-stats button').filter({ hasText: 'Saved places' }).textContent(), /0/);
  await noOverflow(accountPage, 'Desktop test profile');
  await accountPage.screenshot({ path: `${output}/account-profile-desktop.png`, fullPage: true });
  findings.push('With an isolated test identity, rejected credentials stay signed out; successful server verification sets an HttpOnly session and displays the profile/menu. Guest bookmarks do not enter the signed-in account.');

  await accountPage.goto(`${base}#services`);
  await accountPage.getByRole('button', { name: 'Open account menu', exact: true }).waitFor();
  await accountPage.getByLabel('Search campus services').fill('Uni Health');
  await accountPage.getByRole('button', { name: 'Save Uni Health Centre', exact: true }).click();
  await accountPage.goto(`${base}#account`);
  await accountPage.locator('.account-welcome').waitFor();
  assert.match(await accountPage.locator('.account-stats button').filter({ hasText: 'Saved places' }).textContent(), /1/);
  await accountPage.reload();
  await accountPage.locator('.account-welcome').waitFor();
  await accountPage.setViewportSize({ width: 390, height: 844 });
  await noOverflow(accountPage, 'Mobile test profile');
  await accountPage.screenshot({ path: `${output}/account-profile-mobile.png`, fullPage: true });
  await accountPage.getByRole('button', { name: 'Sign out', exact: true }).click();
  await accountPage.locator('.account-guest').waitFor();
  assert.equal((await context.cookies()).some(cookie => cookie.name === 'campusly_session'), false);
  await accountPage.goto(`${base}#saved`);
  await accountPage.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
  assert.equal(await accountPage.locator('.place-card').count(), 1);
  assert.match(await accountPage.locator('.place-card').textContent(), /Central Library/);
  await accountPage.getByRole('button', { name: 'Sign in', exact: true }).click();
  await accountPage.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await accountPage.getByRole('button', { name: 'Open account menu', exact: true }).waitFor();
  assert.equal(await accountPage.locator('.place-card').count(), 1);
  assert.match(await accountPage.locator('.place-card').textContent(), /Uni Health Centre/);
  findings.push('The test session and personal bookmark restore after reload. Sign-out invalidates the session and restores guest data; signing back into the same test account restores its own bookmark. Mobile profile has no overflow.');
  await context.close();
  assert.deepEqual(errors, []);
} finally {
  if (fixtureServer) await new Promise(resolve => fixtureServer.close(resolve));
  fixtureService?.close();
  await browser.close();
  await writeFile(`${output}/account-results.json`, JSON.stringify({ date: new Date().toISOString(), findings, errors, liveGoogleLogin: 'Requires the user-owned Google Web client ID; Google was simulated only in an isolated test server.' }, null, 2));
}
console.log(JSON.stringify({ findings, errors }, null, 2));
