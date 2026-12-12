import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { DemoSessions, demoOrigin } from './demo.ts';
import { Vault, DemoLimit } from './vault.ts';
import { makeServer, safeTool, auditInvalidCall } from './tools.ts';
import { claims } from '../scanner/schema.ts';

const files: Record<string, string> = {
  '/': 'text/html',
  '/app.js': 'text/javascript',
  '/style.css': 'text/css',
  '/icon.svg': 'image/svg+xml',
};
function send(res: ServerResponse, data: unknown, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
}
async function body(req: IncomingMessage) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Error();
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 65536) throw Error();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function app(source: Vault | DemoSessions) {
  const isDemo = source instanceof DemoSessions;
  const http = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    );
    const port = req.socket.localPort;
    const path = req.url ?? '';
    const host = (req.headers.host ?? '').toLowerCase();
    const allowed = isDemo
      ? source.hosts.has(host)
      : ['127.0.0.1:' + port, 'localhost:' + port].includes(host);
    const origin = isDemo ? demoOrigin(host) : 'http://' + host;
    if (!allowed || (req.headers.origin && req.headers.origin !== origin))
      return send(res, { error: 'Invalid origin' }, 403);
    try {
      if (isDemo && path === '/healthz' && req.method === 'GET') return send(res, { ok: true });
      if (req.method === 'GET' && Object.hasOwn(files, path)) {
        const filename = path === '/' ? 'index.html' : path.slice(1);
        const content = readFileSync(new URL('../web/' + filename, import.meta.url));
        res.writeHead(200, { 'Content-Type': files[path] + '; charset=utf-8' }).end(content);
        return;
      }

      // A public dashboard never operates on the local owner vault.
      const ui =
        req.headers['x-pocket-ui'] === '1' &&
        req.headers['sec-fetch-site'] === 'same-origin' &&
        !req.headers.authorization &&
        (isDemo || (!req.headers.forwarded && !req.headers['x-forwarded-for']));
      if (path !== '/mcp' && !ui) return send(res, { error: 'Same-origin dashboard required' }, 403);
      const vault = isDemo
        ? source.session(req, res, origin, ui && path === '/api/vault' && req.method === 'GET')
        : source;
      if (vault === null) return send(res, { error: 'Demo is busy. Try again later.' }, 429);
      if (!vault) return send(res, { error: 'Reopen the demo to start a session.' }, 401);
      if (path === '/mcp') {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return send(res, { error: 'Use POST' }, 405);
        }
        const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1] ?? '';
        const data = await body(req);
        const tool = data?.method === 'tools/call' ? safeTool(data?.params?.name) : 'protocol';
        const principal = vault.identify(token);
        if (!principal) {
          vault.audit(vault.tokenLabel(token), tool, 'Invalid, revoked or expired pass', 'denied');
          res.setHeader('WWW-Authenticate', 'Bearer');
          return send(res, { status: 'denied', message: 'Provide an active pass.' }, 401);
        }
        if (!data || Array.isArray(data) || typeof data !== 'object')
          return send(res, { error: 'Expected a single MCP request' }, 400);
        auditInvalidCall(vault, principal.label, data);
        const server = makeServer(vault, token);
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        res.once('close', () => {
          void server.close();
        });
        await server.connect(transport);
        return await transport.handleRequest(req, res, data);
      }
      if (req.method === 'GET' && path === '/api/vault')
        return send(res, {
          publicDemo: isDemo,
          cards: vault.cards(),
          passes: vault.passes(),
          events: vault.events(),
          claims,
        });
      if (req.method === 'GET' && path === '/api/audit') return send(res, vault.events());
      if (req.method === 'POST' && req.headers.origin === origin) {
        const data = await body(req);
        if (path === '/api/passes') return send(res, vault.issue(data), 201);
        if (path === '/api/revoke') return send(res, { revoked: vault.revoke(data.id) });
        if (path === '/api/edit') return send(res, vault.edit(data.id, data.patch));
      }
      return send(res, { error: 'Not found' }, 404);
    } catch (e) {
      if (e instanceof DemoLimit)
        return send(res, { error: 'Demo limit: 20 passes per session. Reuse an existing pass.' }, 429);
      if (!res.headersSent) send(res, { error: 'Invalid request. Check the fields and retry.' }, 400);
      else res.end();
    }
  });
  if (isDemo) http.once('close', () => source.close());
  return http;
}
