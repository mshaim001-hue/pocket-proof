import { randomBytes } from 'node:crypto';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { claims } from '../scanner/schema.ts';
import { Vault, DemoLimit } from './vault.ts';
import { makeServer, auditInvalidCall, safeTool } from './tools.ts';
import { publicHosts } from './demo.ts';
import { snapshot, restore } from './state.ts';
import { sessionStore, upstash, type Command } from './redis.ts';

const mime: Record<string, string> = {
  '/': 'text/html',
  '/app.js': 'text/javascript',
  '/style.css': 'text/css',
  '/icon.svg': 'image/svg+xml',
};
const endpoints = ['/api/vault', '/api/audit', '/api/passes', '/api/edit', '/api/revoke', '/mcp'];
const cookieName = '__Host-proof=';
const json = (status: number, error: string) => Response.json({ error, message: error }, { status });
function secure(response: Response) {
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
  );
  return response;
}
async function bodyOf(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json') || !req.body) throw Error();
  const reader = req.body.getReader();
  let bytes = 0;
  const chunks: Buffer[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 65536) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(Buffer.from(value));
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
  return data;
}

async function execute(v: Vault, path: string, req: Request, data: any) {
  if (path === '/api/vault')
    return Response.json({
      publicDemo: true,
      sharedDemo: true,
      cards: v.cards(),
      passes: v.passes(),
      events: v.events(),
      claims,
    });
  if (path === '/api/audit') return Response.json(v.events());
  if (path === '/api/passes') {
    const label = 'Demo reviewer ' + (v.passes().length + 1);
    return Response.json(v.issue({ label, hours: data.hours, projects: data.projects }), {
      status: 201,
    });
  }
  if (path === '/api/revoke') return Response.json({ revoked: v.revoke(data.id) });
  if (path === '/api/edit') return Response.json(v.edit(data.id, data.patch));

  const token = req.headers.get('authorization')?.match(/^Bearer (demo_[A-Za-z0-9_-]{43})$/)?.[1] ?? '';
  const principal = v.identify(token);
  if (!principal) {
    const tool = data.method === 'tools/call' ? safeTool(data.params?.name) : 'protocol';
    v.audit(v.tokenLabel(token), tool, 'Invalid, revoked or expired pass', 'denied');
    return json(401, 'Provide an active demo pass.');
  }
  auditInvalidCall(v, principal.label, data);
  const server = makeServer(v, token);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req, { parsedBody: data });
  } finally {
    await server.close();
  }
}

// A bearer pass and the browser session are both required. There is no local-vault or
// process-memory fallback on this path, even if PUBLIC_DEMO, POCKET_HOME or provider keys are set.
export function createHandler(
  assets: Record<string, string>,
  env: NodeJS.ProcessEnv = process.env,
  adapter?: Command,
) {
  async function handle(req: Request) {
    const url = new URL(req.url),
      host = (req.headers.get('host') ?? url.host).toLowerCase();
    const hosts = publicHosts({
      PUBLIC_HOST: env.PUBLIC_HOST,
      ALLOWED_HOSTS: env.ALLOWED_HOSTS || undefined,
      RENDER_EXTERNAL_HOSTNAME: [
        env.VERCEL_URL,
        env.VERCEL_PROJECT_PRODUCTION_URL,
        env.VERCEL_BRANCH_URL,
      ]
        .filter(Boolean)
        .join(','),
    });
    const origin = 'https://' + host,
      from = req.headers.get('origin');
    if (!hosts.has(host) || (from !== null && from !== origin)) return json(403, 'Invalid origin');
    const path = url.pathname === '/api/proof' ? (url.searchParams.get('route') ?? '') : url.pathname;
    if (req.method === 'GET' && Object.hasOwn(mime, path) && Object.hasOwn(assets, path))
      return new Response(assets[path], { headers: { 'Content-Type': mime[path] + '; charset=utf-8' } });
    if (path === '/healthz' && req.method === 'GET') {
      if ((await (adapter ?? upstash(env))(['PING'])) !== 'PONG') throw Error();
      return Response.json({ ok: true });
    }
    if (!endpoints.includes(path)) return json(404, 'Not found');
    const read = path === '/api/vault' || path === '/api/audit';
    if (req.method !== (read ? 'GET' : 'POST')) return json(405, 'Method not allowed');
    if (
      path !== '/mcp' &&
      (req.headers.get('x-pocket-ui') !== '1' ||
        req.headers.get('sec-fetch-site') !== 'same-origin' ||
        req.headers.has('authorization') ||
        (!read && from !== origin))
    )
      return json(403, 'Same-origin UI required');
    let data;
    if (!read) {
      try {
        data = await bodyOf(req);
      } catch {
        return json(400, 'Invalid JSON request');
      }
    }
    let sid = req.headers
      .get('cookie')
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName))
      ?.slice(cookieName.length);
    if (!sid || !/^[A-Za-z0-9_-]{43}$/.test(sid)) sid = '';
    const command = adapter ?? upstash(env);
    for (let attempt = 0; attempt < 4; attempt++) {
      const newSession = !sid;
      if (newSession) {
        if (path !== '/api/vault') return json(401, 'Reload to start a demo session.');
        sid = randomBytes(32).toString('base64url');
      }
      const store = sessionStore(command, host, sid);
      const entry = await store.load(newSession);
      if (entry === 'busy') return json(429, 'Demo is busy. Retry later.');
      if (entry === 'missing') {
        sid = '';
        continue;
      }
      const vault = restore(entry.state);
      try {
        let result: Response;
        try {
          result = await execute(vault, path, req, data);
        } catch (e) {
          if (e instanceof DemoLimit) return json(429, 'Session limit: 20 passes.');
          return json(400, 'Invalid request.');
        }
        if (!read && !(await store.save(entry.version, snapshot(vault)))) continue;
        if (newSession)
          result.headers.set(
            'Set-Cookie',
            cookieName + sid + '; Path=/; Secure; HttpOnly; SameSite=Strict',
          );
        return result;
      } finally {
        vault.close();
      }
    }
    return json(409, 'Session changed. Please retry.');
  }
  return async (req: Request): Promise<Response> => {
    try {
      return secure(await handle(req));
    } catch {
      return secure(json(503, 'Demo storage unavailable. Retry later.'));
    }
  };
}
