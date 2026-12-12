import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { Vault } from '../mcp-server/vault.ts';
import { app } from '../mcp-server/http.ts';
delete process.env.POCKET_SYNTHESIS;
const home = mkdtempSync(join(tmpdir(), 'proof-browser-'));
const vault = new Vault(home),
  server = app(vault);
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1460, height: 960 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 });
  const visible = async (text: string) =>
    page.getByText(text, { exact: true }).first().waitFor({ state: 'visible', timeout: 5000 });
  await page.goto('http://127.0.0.1:' + address.port);
  await visible('Experience vault');
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + '/vault.png' });
  await click('Run recruiter demo');
  await visible('75%');
  assert.equal(await page.locator('.trace').count(), 4);
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + '/sandbox.png' });
  await click('Test NDA leak attempt');
  await visible('Blocked by NDA');
  await visible('blocked_nda');
  await click('Guest passes');
  await click('Revoke');
  await visible('Revoked');
  await click('Recruiter sandbox');
  await click('Run recruiter agent');
  await visible('Access denied');
  await click('Vault');
  await click('View proof');
  await page.locator('input[name="commits"]').fill('450');
  await click('Save changes');
  await visible('Manually Edited');
  await click('New guest pass');
  await page.locator('input[name="label"]').fill('Guest test');
  await page.locator('input[name="project"]').last().check();
  await click('Create guest pass');
  await click('Open sandbox');
  await click('Run recruiter agent');
  await visible('25%');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('Vault');
  await visible('Experience vault');
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
  );
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + '/mobile.png' });
  assert.deepEqual(errors, []);
  console.log('Browser flow passed: demo, trace, NDA block, revoke, edit, guest pass, mobile.');
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  vault.close();
  rmSync(home, { recursive: true, force: true });
}
