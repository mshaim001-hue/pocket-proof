import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Vault } from './vault.ts';

// Never trust every tenant of a cloud provider.
export function publicHosts(env: NodeJS.ProcessEnv = process.env) {
  const raw = [env.PUBLIC_HOST, env.ALLOWED_HOSTS, env.RENDER_EXTERNAL_HOSTNAME]
    .filter(Boolean)
    .join(',')
    .split(',')
    .map((x) => x.trim().toLowerCase());
  const valid = raw.every((h) => {
    if (!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(h)) return false;
    try {
      return new URL('https://' + h).host === h;
    } catch {
      return false;
    }
  });
  if (!valid) throw Error('Set PUBLIC_HOST to an exact hostname (without a scheme, path or wildcard).');
  return new Set(raw);
}
export function demoOrigin(host: string) {
  return (/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) ? 'http://' : 'https://') + host;
}
const idleMs = 3600000;
class Window {
  until = 0;
  requests = 0;
  take(max: number, now: number) {
    if (now >= this.until) {
      this.until = now + 60000;
      this.requests = 0;
    }
    return ++this.requests <= max;
  }
}
type Session = { vault: Vault; last: number; requests: Window };
export class DemoSessions {
  readonly hosts: Set<string>;
  private sessions = new Map<string, Session>();
  private traffic = new Window();
  private sweep: NodeJS.Timeout;
  constructor(hosts = publicHosts()) {
    this.hosts = hosts;
    this.sweep = setInterval(() => this.prune(Date.now()), 60000);
    this.sweep.unref();
  }
  private prune(now: number) {
    for (const [key, session] of this.sessions)
      if (now - session.last >= idleMs) {
        session.vault.close();
        this.sessions.delete(key);
      }
  }
  close() {
    clearInterval(this.sweep);
    for (const { vault } of this.sessions.values()) vault.close();
    this.sessions.clear();
  }
  // Session creation requires the same-origin dashboard bootstrap, never an MCP request.
  session(req: IncomingMessage, res: ServerResponse, origin: string, bootstrap: boolean) {
    const now = Date.now();
    if (!this.traffic.take(2400, now)) return null;
    const secure = origin.startsWith('https:');
    const name = secure ? '__Host-proof' : 'proof-local';
    const cookie = req.headers.cookie
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(name + '='));
    this.prune(now);
    let session = this.sessions.get(cookie?.slice(name.length + 1) ?? '');
    if (!session) {
      if (!bootstrap) return undefined;
      if (this.sessions.size >= 128) return null;
      const key = randomBytes(32).toString('base64url');
      session = { vault: Vault.synthetic(), last: now, requests: new Window() };
      this.sessions.set(key, session);
      res.setHeader(
        'Set-Cookie',
        name + '=' + key + '; Path=/; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : ''),
      );
    }
    if (!session.requests.take(120, now)) return null;
    session.last = now;
    return session.vault;
  }
}
