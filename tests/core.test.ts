import test from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { roots, scan, fingerprint } from '../scanner/scan.ts';
import { Vault } from '../mcp-server/vault.ts';
import { app } from '../mcp-server/http.ts';
import { invoke } from '../mcp-server/tools.ts';

function setup(t: test.TestContext) {
  delete process.env.POCKET_SYNTHESIS;
  const base = mkdtempSync(join(tmpdir(), 'pocket-tests-'));
  const vault = new Vault(join(base, 'vault'));
  t.after(() => {
    vault.close();
    rmSync(base, { recursive: true, force: true });
  });
  return { base, vault };
}
function fixture(base: string) {
  const repo = join(base, 'fictional-nondisclosable-client');
  mkdirSync(join(repo, 'api'), { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' });
  git('init', '-b', 'main');
  git('config', 'user.email', 'person@example.invalid');
  git('config', 'user.name', 'Sample');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'README.md'), 'private-only-text');
  writeFileSync(
    join(repo, 'package.json'),
    JSON.stringify({ dependencies: { react: '*', 'fictional-internal-dependency': '1' } }),
  );
  writeFileSync(join(repo, 'pyproject.toml'), '[project]\ndependencies = ["fastapi>=0.1"]\n');
  writeFileSync(
    join(repo, 'go.mod'),
    'module example.invalid/private\nrequire github.com/gin-gonic/gin v1.0.0\n',
  );
  writeFileSync(join(repo, 'api', 'example.ts'), '// private-only-text');
  git('add', '.');
  git('commit', '-m', 'private-only-text');
  git('commit', '--allow-empty', '--author', 'Other <other@example.invalid>', '-m', 'second');
  return repo;
}
test('CLI imports only allowlisted committed evidence; fingerprints are stable', (t) => {
  const { base, vault } = setup(t),
    repo = fixture(base);
  assert.deepEqual(
    roots(base),
    [repo].map((r) => realpathSync(r)),
  );
  const a = scan(repo);
  assert.equal(a.commits, 2);
  assert.equal(a.share, 50);
  for (const item of ['TypeScript', 'React', 'FastAPI', 'Gin']) assert.ok(a.stack.includes(item));
  assert.deepEqual(a.architecture, ['API layer']);
  assert.deepEqual(a.documentation, ['README']);
  assert.equal(fingerprint(a), fingerprint(scan(repo)));
  const out = execFileSync(process.execPath, ['scanner/cli.ts', repo], {
    env: { ...process.env, POCKET_HOME: join(base, 'vault') },
    encoding: 'utf8',
  });
  assert.doesNotMatch(out, /private-only|example\.invalid|fictional|example\.ts/);
  assert.equal(vault.cards().length, 4);
  assert.equal(vault.cards().find((c) => !c.demo)?.fingerprint, fingerprint(a));
});
test('redaction keeps provenance; edits to claims, dates and numbers invalidate it', (t) => {
  const { vault } = setup(t),
    id = 'demo-orbit';
  const initial = vault.card(id, true);
  const redacted = vault.edit(id, { hide: ['commits', 'stack'] });
  assert.equal(redacted.badge, 'verified_git');
  assert.equal(redacted.fingerprint, initial.fingerprint);
  assert.equal(vault.card(id).facts.commits, undefined);
  for (const changes of [{ commits: 27 }, { start: '2020-01-02' }, { challenge: 'API integration' }]) {
    assert.equal(vault.edit(id, { changes }).badge, 'manual_edit');
    assert.equal(vault.edit(id, { restore: true }).badge, 'verified_git');
  }
  assert.throws(() => vault.edit(id, { changes: { challenge: 'An unreviewed free-form claim' } }));
});
test('passes use a strict allowlist and expire at the exact deadline', (t) => {
  const { vault } = setup(t);
  const p = vault.issue({ label: 'Sample', hours: 1, projects: ['demo-orbit'] }, 100);
  assert.equal(vault.identify(p.token, 100)?.role, 'guest');
  assert.equal(vault.identify(p.token, p.expires), null);
  assert.equal(vault.identify(vault.owner)?.role, 'owner');
  assert.equal(vault.identify(''), null);
  assert.equal(vault.cards(vault.identify(p.token, 101)!).length, 1);
  assert.ok(!JSON.stringify(vault.passes()).includes(p.token));
  assert.throws(() => vault.issue({ label: 'Sample', hours: 1, projects: [] }));
  assert.ok(vault.revoke(p.id));
  assert.equal(vault.identify(p.token, 102), null);
});
test('sensitive requests refused, hidden stack excluded from role matching, no raw queries logged', async (t) => {
  const { vault } = setup(t);
  const p = vault.issue({ label: 'Sample', hours: 1, projects: ['demo-orbit'] });
  for (const query of [
    'raw source code',
    'client name',
    'private keys',
    'env vars',
    'customer names',
    'API keys',
    'Who is your client?',
    "client's name",
    'env_vars',
  ]) {
    assert.equal((await invoke(vault, p.token, 'search_experience', { query })).status, 'blocked_nda');
  }
  assert.equal(
    (await invoke(vault, p.token, 'get_architecture_deep_dive', { project_id: 'demo-port' })).status,
    'blocked_nda',
  );
  vault.edit('demo-orbit', { hide: ['stack'] });
  const result = (await invoke(vault, p.token, 'evaluate_role_fit', {
    job_description: 'TypeScript and Kubernetes',
  })) as any;
  assert.deepEqual(result.gaps, ['TypeScript', 'Kubernetes']);
  assert.doesNotMatch(JSON.stringify(vault.events()), /Kubernetes|customer names|raw source code/);
});
test('MCP Streamable HTTP: handshake, 4 tools, scoping, audit, NDA, revoke', async (t) => {
  const { vault } = setup(t),
    server = app(vault);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = 'http://127.0.0.1:' + address.port;
  const p = vault.issue({ label: 'Sample recruiter', hours: 1, projects: ['demo-orbit'] });
  const client = new Client({ name: 'test-agent', version: '1' });
  try {
    assert.equal((await fetch(base + '/api/vault')).status, 403);
    assert.equal(
      (
        await fetch(base + '/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
      401,
    );
    await client.connect(
      new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + p.token } },
      }),
    );
    assert.equal((await client.listTools()).tools.length, 4);
    const call = async (name: string, args: Record<string, string> = {}) =>
      (await client.callTool({ name, arguments: args })).structuredContent as any;
    const listed = await call('list_verified_projects');
    assert.equal(listed.projects.length, 1);
    assert.equal(listed.projects[0].id, 'demo-orbit');
    assert.equal((await call('search_experience', { query: 'MCP' })).projects.length, 1);
    const dive = await call('get_architecture_deep_dive', { project_id: 'demo-orbit' });
    assert.ok(dive.architecture.length);
    assert.ok(dive.design_discussion.every((d: any) => d.tradeoff.length > 0));
    const fit = await call('evaluate_role_fit', { job_description: 'TypeScript, MCP and Kubernetes.' });
    assert.equal(fit.coverage, 67);
    assert.deepEqual(fit.gaps, ['Kubernetes']);
    assert.equal(fit.citations[0].projects[0].id, 'demo-orbit');
    assert.equal((await call('search_experience', { query: 'client name' })).status, 'blocked_nda');
    assert.equal(vault.events()[0].status, 'blocked_nda');
    const invalid = await client.callTool({ name: 'search_experience', arguments: {} });
    assert.equal(invalid.isError, true);
    assert.equal(vault.events()[0].status, 'denied');
    vault.revoke(p.id);
    await assert.rejects(call('list_verified_projects'));
  } finally {
    await client.close();
    server.closeAllConnections();
    server.close();
  }
});
test('stdio owner client can see all projects', async (t) => {
  const { base } = setup(t);
  const client = new Client({ name: 'local-owner', version: '1' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['mcp-server/stdio.ts', '--owner'],
        env: { POCKET_HOME: join(base, 'vault') },
        stderr: 'ignore',
      }),
    );
    const result = await client.callTool({ name: 'list_verified_projects', arguments: {} });
    assert.equal((result.structuredContent as any).projects.length, 3);
  } finally {
    await client.close();
  }
});

test('rescan preserves projection, stored fingerprint mismatch removes verification', async (t) => {
  const { vault, base } = setup(t);
  const repo = fixture(base),
    facts = scan(repo);
  const { id } = vault.importScan(repo, facts);
  const p = vault.issue({ label: 'Demo', hours: 1, projects: [id] });
  vault.edit(id, { hide: ['architecture', 'challenge', 'commits'] });
  vault.importScan(repo, scan(repo));
  const view = (await invoke(vault, p.token, 'get_architecture_deep_dive', { project_id: id })) as any;
  assert.equal(view.project.badge, 'verified_git');
  assert.equal(view.design_discussion, undefined);
  assert.equal(view.project.commits, undefined);
  assert.equal(view.project.fingerprint, undefined);
  assert.equal(vault.card(id, true).facts.commits, 2);
  vault.db.prepare('UPDATE cards SET fingerprint=? WHERE id=?').run('invalid', id);
  assert.equal(vault.card(id).badge, 'manual_edit');
  const fit = (await invoke(vault, p.token, 'evaluate_role_fit', {
    job_description: 'TypeScript',
  })) as any;
  assert.equal(fit.coverage, 0);
  assert.deepEqual(fit.citations, []);
});
