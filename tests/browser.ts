import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { Vault } from '../mcp-server/vault.ts';
import { DemoSessions } from '../mcp-server/demo.ts';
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 });
  const visible = async (text: string) =>
    page.getByText(text, { exact: true }).first().waitFor({ state: 'visible', timeout: 5000 });
  await page.goto('http://127.0.0.1:' + address.port);
  await visible('Experience vault');
  const landing = async () => {
    await page.locator('.head .sub').filter({ hasText: 'freelancers & contractors' }).waitFor();
    const steps = page.getByRole('list', { name: 'Judge walkthrough' });
    await steps.waitFor({ state: 'visible' });
    assert.equal(await steps.locator('li').count(), 3);
    assert.equal(await page.locator('.card-outcome').count(), 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(
      await steps.evaluate((el) =>
        [...el.children].every((li) => li.scrollWidth <= li.clientWidth + 1)),
      true,
    );
  };
  await landing();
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
  await visible('Multi-agent routing and compliance checks for automated client onboarding workflows.');
  assert.equal(await page.getByRole('dialog').locator('.proof-outcome').count(), 1);
  const fingerprint = await page.getByRole('dialog').locator('.break').innerText();
  await page.locator('input[name="commits"]').fill('450');
  await click('Save changes');
  await visible('Manually Edited');
  await click('View proof');
  assert.equal(await page.getByRole('dialog').locator('.break').innerText(), fingerprint);
  assert.equal(await page.getByRole('dialog').locator('.proof-outcome').count(), 1);
  await click('Restore snapshot');
  await page.locator('.card').first().getByText('Verified via Git').waitFor();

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
  await landing();
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + '/mobile.png' });
  assert.deepEqual(errors, []);
  const sessions = new DemoSessions(new Set());
  const publicApp = app(sessions);
  await new Promise<void>((r) => publicApp.listen(0, '127.0.0.1', r));
  try {
    const addr = publicApp.address();
    assert.ok(addr && typeof addr !== 'string');
    sessions.hosts.add('127.0.0.1:' + addr.port);
    const url = 'http://127.0.0.1:' + addr.port;
    await page.goto(url);
    await visible('Public demo');
    await visible('Synthetic projects only. Use sample data, not private information.');
    await landing();
    assert.equal(await page.getByText('Import scan').count(), 0);
    await click('Run recruiter demo');
    await visible('75%');
    await click('Test NDA leak attempt');
    await visible('blocked_nda');
    await click('Guest passes');
    await click('New guest pass');
    await page.locator('input[name="label"]').fill('Reviewer A');
    await page.locator('input[name="project"]').last().check();
    await click('Create guest pass');
    await click('Open sandbox');
    await click('Run recruiter agent');
    await visible('25%');
    const second = await browser.newPage();
    await second.goto(url);
    await second.getByRole('button', { name: 'Guest passes' }).click({ timeout: 4500 });
    await second.getByText('Nothing shared.', { exact: false }).waitFor({ timeout: 4500 });
    await second.getByRole('button', { name: 'Audit log' }).click();
    await second.getByText('No queries yet.', { exact: false }).waitFor({ timeout: 4500 });
    await second.close();
    await click('Guest passes');
    await visible('Reviewer A');
    await click('Revoke');
    await visible('Revoked');
    await click('Recruiter sandbox');
    await click('Run recruiter agent');
    await visible('Access denied');
    assert.deepEqual(errors, []);
    console.log('Public demo passed: isolated browsers, sample-only dashboard, NDA, new pass, revoke.');
  } finally {
    publicApp.closeAllConnections();
    publicApp.close();
  }
  console.log('Browser flow passed: demo, trace, NDA block, revoke, edit, guest pass, mobile.');
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  vault.close();
  rmSync(home, { recursive: true, force: true });
}
