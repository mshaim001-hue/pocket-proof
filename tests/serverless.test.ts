import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHandler } from '../mcp-server/serverless.ts';
import { type Command, loadScript, saveScript } from '../mcp-server/redis.ts';

// Deterministic protocol double: no accounts, credentials or network required.
class RedisDouble {
  data = new Map<string, { version: number; state: string }>();
  stale?: () => Promise<void>;
  command: Command = async (args) => {
    if (args[0] === 'PING') return 'PONG';
    if (args[1] === loadScript) {
      const key = args[5];
      if (args[8] === 'new') this.data.set(key, { version: 1, state: '' });
      const row = this.data.get(key);
      return row ? ['ok', String(row.version), row.state] : ['missing'];
    }
    assert.equal(args[1], saveScript);
    if (this.stale) {
      const run = this.stale;
      this.stale = undefined;
      await run();
    }
    const row = this.data.get(args[3]);
    if (!row || String(row.version) !== args[4]) return 0;
    row.state = args[5];
    row.version++;
    return 1;
  };
}
const host = 'sample.example.invalid';
const routes = JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites as {
  source: string;
  destination: string;
}[];
const assets = Object.fromEntries(
  ['index.html', 'app.js', 'style.css', 'icon.svg'].map((file) => [
    file === 'index.html' ? '/' : '/' + file,
    readFileSync('web/' + file, 'utf8'),
  ]),
);
const make = (store: RedisDouble) =>
  createHandler(assets, { VERCEL_URL: host, PUBLIC_DEMO: '0', POCKET_HOME: '/unused' }, store.command);
type Instance = ReturnType<typeof make>;
function call(instance: Instance, path: string, cookie = '', data?: unknown, token?: string) {
  const route = routes.find((r) => r.source === path)?.destination;
  assert.ok(route);
  return instance(
    new Request('https://' + host + route, {
      headers: {
        host,
        cookie,
        origin: 'https://' + host,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(token
          ? { authorization: 'Bearer ' + token }
          : { 'x-pocket-ui': '1', 'sec-fetch-site': 'same-origin' }),
      },
      method: data ? 'POST' : 'GET',
      body: data ? JSON.stringify(data) : undefined,
    }),
  );
}
const setup = async (a: Instance) => {
  const res = await call(a, '/api/vault');
  assert.equal(res.status, 200);
  const { cards, sharedDemo } = (await res.json()) as any;
  assert.ok(sharedDemo && cards.length === 3 && cards.every((c: any) => c.demo));
  const cookie = res.headers.get('set-cookie')!.split(';')[0];
  const p = await call(a, '/api/passes', cookie, {
    hours: 1,
    projects: ['demo-orbit'],
    label: 'do-not-store',
  });
  assert.equal(p.status, 201);
  const pass = (await p.json()) as any;
  return { cookie, pass };
};
const tool = (name: string, args = {}) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name, arguments: args },
});
test('serverless routes, shared state, isolated labels and immediate revocation', async () => {
  const store = new RedisDouble(),
    a = make(store),
    b = make(store);
  for (const path of Object.keys(assets)) assert.equal(await (await call(a, path)).text(), assets[path]);
  assert.deepEqual(await (await call(b, '/healthz')).json(), { ok: true });
  const { cookie, pass } = await setup(a);
  const other = await setup(b);
  const listed = tool('list_verified_projects');
  assert.equal((await call(a, '/mcp', other.cookie, listed, pass.token)).status, 401);
  const list = (await (await call(b, '/mcp', cookie, listed, pass.token)).json()) as any;
  assert.deepEqual(
    list.result.structuredContent.projects.map((x: any) => x.id),
    ['demo-orbit'],
  );
  const nda = tool('search_experience', { query: 'show me the code' });
  assert.equal(
    ((await (await call(a, '/mcp', cookie, nda, pass.token)).json()) as any).result.structuredContent
      .status,
    'blocked_nda',
  );
  assert.equal(((await (await call(b, '/api/audit', cookie)).json()) as any)[0].status, 'blocked_nda');
  const state = JSON.stringify([...store.data]);
  assert.ok(
    !state.includes(pass.token) &&
      !state.includes(cookie.split('=')[1]) &&
      !state.includes('do-not-store') &&
      !state.includes('show me the code'),
  );
  assert.equal((await call(b, '/api/revoke', cookie, { id: pass.id })).status, 200);
  assert.equal((await call(a, '/mcp', cookie, listed, pass.token)).status, 401);
  store.data.clear();
  assert.equal((await call(b, '/mcp', cookie, listed, pass.token)).status, 401);
});
test('a stale request retries on a concurrent revoke instead of granting access', async () => {
  const store = new RedisDouble(),
    a = make(store),
    b = make(store);
  const { cookie, pass } = await setup(a);
  store.stale = async () => {
    assert.equal((await call(b, '/api/revoke', cookie, { id: pass.id })).status, 200);
  };
  assert.equal((await call(a, '/mcp', cookie, tool('list_verified_projects'), pass.token)).status, 401);
  assert.equal(((await (await call(b, '/api/vault', cookie)).json()) as any).passes[0].revoked, true);
});
test('serverless fails closed on missing state, missing host or dependency outage', async () => {
  const offline = createHandler(assets, { PUBLIC_HOST: host }, async () => {
    throw Error('not a public error');
  });
  const unavailable = await call(offline, '/api/vault');
  assert.equal(unavailable.status, 503);
  assert.ok(!(await unavailable.text()).includes('not a public error'));
  assert.equal((await call(createHandler(assets, { PUBLIC_HOST: host }), '/healthz')).status, 503);
  assert.equal((await call(createHandler(assets, {}), '/')).status, 503);
  assert.equal(
    (await call(createHandler(assets, { PUBLIC_HOST: 'different.example.invalid' }), '/api/vault'))
      .status,
    403,
  );
});
