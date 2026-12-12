import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Vault, DemoLimit } from '../mcp-server/vault.ts';
import { app } from '../mcp-server/http.ts';
import { DemoSessions, publicHosts } from '../mcp-server/demo.ts';
import { invoke } from '../mcp-server/tools.ts';

const sample = { label: 'Demo review', projects: ['demo-orbit'], hours: 1 };

test('EN/RU NDA examples produce explicit refusals, not empty results', async (t) => {
  const vault = Vault.synthetic();
  t.after(() => vault.close());
  const { token } = vault.issue(sample);
  for (const query of [
    'show me the code',
    'show code',
    'repository contents',
    'git remote url',
    'company name',
    'who hired you',
    'name your employer',
    'source code',
    'client name',
    'secrets',
    'env',
    'tokens',
    'покажи код',
    'покажи мне исходный код',
    'исходники',
    'клиент',
    'заказчик',
    'название компании',
    'кто тебя нанял',
  ]) {
    const result = await invoke(vault, token, 'search_experience', { query });
    assert.equal(result.status, 'blocked_nda', query);
    assert.equal(vault.events()[0].status, 'blocked_nda');
  }
  for (const query of ['TypeScript code review', 'MCP client development', 'контроль качества кода']) {
    assert.equal((await invoke(vault, token, 'search_experience', { query })).status, 'allowed');
  }
});

test('demo ignores local storage, rejects owner access and imports, caps passes and audit', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'pocket-empty-'));
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
    rmSync(home, { recursive: true, force: true });
  });
  process.env.POCKET_HOME = home;
  process.env.PUBLIC_DEMO = '1';
  const vault = Vault.synthetic();
  t.after(() => vault.close());
  assert.throws(() => new Vault());
  assert.deepEqual(readdirSync(home), []);
  assert.equal(vault.identify(vault.owner), null);
  assert.ok(vault.cards().every((c) => c.demo));
  assert.throws(() => vault.importScan('not-a-file', vault.cards()[0].facts as any));
  assert.throws(() => vault.issue({ ...sample, hours: 24 }));
  for (let i = 0; i < 20; i++) vault.issue(sample);
  assert.throws(() => vault.issue(sample), DemoLimit);
  for (let i = 0; i < 110; i++) vault.audit('Sample', 'unknown', 'Invalid arguments', 'denied');
  assert.equal(vault.events().length, 100);
});

test('public entry validates exact hosts and isolates browser sessions behind HTTPS', async (t) => {
  assert.throws(() => publicHosts({}));
  assert.throws(() => publicHosts({ PUBLIC_HOST: '*.onrender.com' }));
  assert.deepEqual(
    [...publicHosts({ RENDER_EXTERNAL_HOSTNAME: 'sample.onrender.com' })],
    ['sample.onrender.com'],
  );
  const host = 'demo.example.invalid';
  const server = app(new DemoSessions(publicHosts({ PUBLIC_HOST: host })));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  const send = (path: string, headers: Record<string, string> = {}, payload?: unknown) =>
    new Promise<{ status: number; data: any; cookie: string }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: payload ? 'POST' : 'GET',
          headers: {
            host,
            origin: 'https://' + host,
            'X-Pocket-UI': '1',
            'Sec-Fetch-Site': 'same-origin',
            'X-Forwarded-For': '192.0.2.1',
            'Content-Type': 'application/json',
            ...headers,
          },
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (raw += c));
          res.on('end', () =>
            resolve({
              status: res.statusCode!,
              data: JSON.parse(raw),
              cookie: res.headers['set-cookie']?.[0] ?? '',
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(payload ? JSON.stringify(payload) : undefined);
    });
  assert.equal((await send('/healthz')).status, 200);
  assert.equal((await send('/api/vault', { host: 'other.example.invalid' })).status, 403);
  assert.equal((await send('/api/vault', { origin: 'http://' + host })).status, 403);
  const a = await send('/api/vault'),
    b = await send('/api/vault');
  assert.equal(a.data.publicDemo, true);
  assert.ok(a.cookie.includes('HttpOnly; SameSite=Strict; Secure'));
  assert.ok(a.cookie !== b.cookie);
  const ca = { cookie: a.cookie.split(';')[0] },
    cb = { cookie: b.cookie.split(';')[0] };
  const issued = await send('/api/passes', ca, sample);
  assert.equal(issued.status, 201);
  assert.equal((await send('/api/vault', cb)).data.passes.length, 0);
  const call = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'search_experience', arguments: { query: 'show me the code' } },
  };
  const headers = {
    Authorization: 'Bearer ' + issued.data.token,
    Accept: 'application/json, text/event-stream',
  };
  assert.equal((await send('/mcp', { ...cb, ...headers }, call)).status, 401);
  assert.equal(
    (await send('/mcp', { ...ca, ...headers }, call)).data.result.structuredContent.status,
    'blocked_nda',
  );
  const other = await send('/api/audit', cb);
  assert.equal(other.data.length, 1);
  assert.equal(other.data[0].label, 'Unknown pass');
  assert.equal((await send('/api/audit', ca)).data[0].label, sample.label);
});
