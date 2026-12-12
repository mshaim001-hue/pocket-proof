import { DatabaseSync } from 'node:sqlite';
import { createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { claims, fields, fingerprint, type Facts } from '../scanner/schema.ts';

const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const demo: { id: string; title: string; facts: Facts }[] = [
  {
    id: 'demo-orbit',
    title: 'Fintech agent orchestrator',
    facts: {
      commits: 438,
      share: 68.2,
      start: '2024-02-12',
      end: '2025-11-28',
      stack: ['TypeScript', 'MCP', 'PostgreSQL', 'Redis'],
      architecture: ['Agent workflows', 'Background jobs', 'Service boundaries'],
      documentation: ['README', 'Decision records'],
      challenge: 'Agent orchestration',
    },
  },
  {
    id: 'demo-veil',
    title: 'Document anonymizer',
    facts: {
      commits: 264,
      share: 84.1,
      start: '2024-09-08',
      end: '2026-03-08',
      stack: ['Python', 'FastAPI', 'Docker', 'pytest'],
      architecture: ['API layer', 'Background jobs', 'Automated tests'],
      documentation: ['README', 'Documentation'],
      challenge: 'Local document privacy',
    },
  },
  {
    id: 'demo-port',
    title: 'MCP connector suite',
    facts: {
      commits: 176,
      share: 73.9,
      start: '2025-04-01',
      end: '2026-05-10',
      stack: ['Go', 'MCP', 'OpenTelemetry', 'SQLite'],
      architecture: ['Modular packages', 'CLI', 'API layer'],
      documentation: ['README', 'Decision records'],
      challenge: 'Scoped agent access',
    },
  },
];
type Row = {
  id: string;
  title: string;
  demo: number;
  baseline: string;
  fingerprint: string;
  facts: string;
  hidden: string;
};
type Pass = { id: string; label: string; projects: string[]; expires: number; revoked: boolean };
export type Principal = {
  role: 'owner' | 'guest';
  id: string;
  label: string;
  projects: string[] | null;
};
const iso = z.string().date();
const editable = z
  .object({
    commits: z.number().int().min(1).max(1e8),
    share: z.number().min(0).max(100).nullable(),
    start: iso,
    end: iso,
    challenge: z.enum(claims),
  })
  .partial()
  .strict();
const edits = z
  .object({
    changes: editable.optional(),
    hide: z.array(z.enum(fields)).optional(),
    restore: z.boolean().optional(),
  })
  .strict();
const passInput = z.object({
  label: z.string().trim().min(1).max(60),
  hours: z.union([z.literal(1), z.literal(24), z.literal(48)]),
  projects: z.array(z.string().max(64)).min(1).max(100),
});
export class Vault {
  db: DatabaseSync;
  owner: string;
  readonly publicDemo: boolean;
  static synthetic() {
    return new Vault(null);
  }
  constructor(path: string | null = process.env.POCKET_HOME || join(homedir(), '.pocket-proof')) {
    this.publicDemo = path === null;
    if (path === null) {
      this.owner = secret();
      this.db = new DatabaseSync(':memory:');
      this.db.exec('PRAGMA temp_store=MEMORY;');
    } else {
      if (process.env.PUBLIC_DEMO === '1') throw Error('Local vault disabled in public demo');
      mkdirSync(path, { recursive: true, mode: 0o700 });
      const key = join(path, 'owner-token');
      try {
        writeFileSync(key, secret(), { mode: 0o600, flag: 'wx' });
      } catch (e: any) {
        if (e.code !== 'EEXIST') throw e;
      }
      this.owner = readFileSync(key, 'utf8').trim();
      if (this.owner.length < 40) throw new Error('Missing owner credential');
      this.db = new DatabaseSync(join(path, 'vault.sqlite'));
      this.db.exec('PRAGMA busy_timeout=4000; PRAGMA journal_mode=WAL;');
    }
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, title TEXT, demo INTEGER, baseline TEXT, fingerprint TEXT, facts TEXT, hidden TEXT);' +
        'CREATE TABLE IF NOT EXISTS passes (id TEXT PRIMARY KEY, digest TEXT UNIQUE, label TEXT, projects TEXT, expires INTEGER, revoked INTEGER DEFAULT 0);' +
        'CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, time INTEGER, label TEXT, tool TEXT, summary TEXT, status TEXT)',
    );
    for (const { id, title, facts } of demo) this.add(id, title, true, facts);
  }
  close() {
    this.db.close();
  }
  private add(id: string, title: string, isDemo: boolean, facts: Facts) {
    const data = JSON.stringify(facts);
    const query =
      'INSERT INTO cards VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO ' +
      (isDemo
        ? 'NOTHING'
        : 'UPDATE SET baseline=excluded.baseline, fingerprint=excluded.fingerprint, facts=excluded.facts');
    this.db.prepare(query).run(id, title, +isDemo, data, fingerprint(facts), data, '[]');
  }
  importScan(path: string, facts: Facts) {
    if (this.publicDemo) throw Error('No imports in demo');
    const id = 'local-' + createHmac('sha256', this.owner).update(path).digest('hex').slice(0, 16);
    this.add(id, 'Private project ' + id.slice(-4).toUpperCase(), false, facts);
    return this.card(id);
  }
  private row(id: string): Row {
    const row = this.db.prepare('SELECT * FROM cards WHERE id=?').get(id);
    if (!row) throw Error('Unknown card');
    return row as unknown as Row;
  }
  card(id: string, owner = false) {
    const row = this.row(id),
      facts: Facts = JSON.parse(row.facts),
      base: Facts = JSON.parse(row.baseline);
    const hidden: (keyof Facts)[] = JSON.parse(row.hidden);
    const changed = fields.filter((k) => JSON.stringify(facts[k]) !== JSON.stringify(base[k]));
    const intact = row.fingerprint === fingerprint(base);
    // Nulling a public projection is not an edit to the underlying evidence.
    const exposed = Object.fromEntries(
      fields.filter((f) => owner || !hidden.includes(f)).map((f) => [f, facts[f]]),
    ) as Partial<Facts>;
    return {
      id,
      title: row.title,
      demo: !!row.demo,
      facts: exposed,
      hidden,
      changed,
      badge: (!intact || changed.length ? 'manual_edit' : 'verified_git') as
        | 'verified_git'
        | 'manual_edit',
      ...(owner ? { fingerprint: row.fingerprint } : {}),
    };
  }
  cards(principal?: Principal) {
    const ids = this.db.prepare('SELECT id FROM cards ORDER BY demo DESC,rowid').all();
    return ids
      .map((r) => String(r.id))
      .filter((id) => !principal?.projects || principal.projects.includes(id))
      .map((id) => this.card(id, !principal || principal.role === 'owner'));
  }
  edit(id: string, body: unknown) {
    const { changes, hide, restore } = edits.parse(body),
      row = this.row(id);
    const current = restore ? JSON.parse(row.baseline) : { ...JSON.parse(row.facts), ...changes };
    if (current.start > current.end) throw Error('Date order');
    this.db
      .prepare('UPDATE cards SET facts=?,hidden=? WHERE id=?')
      .run(JSON.stringify(current), hide ? JSON.stringify([...new Set(hide)]) : row.hidden, id);
    return this.card(id, true);
  }
  issue(data: unknown, now = Date.now()) {
    const { label, hours, projects } = passInput.parse(data);
    if (this.publicDemo && hours !== 1) throw Error('Only one-hour passes in demo');
    if (this.publicDemo && this.passes().length >= 20) throw new DemoLimit();
    const ids = [...new Set(projects)];
    for (const id of ids) this.row(id);
    const token = (this.publicDemo ? 'demo_' : '') + secret(),
      id = randomUUID(),
      expires = now + hours * 3600000;
    this.db
      .prepare('INSERT INTO passes(id,digest,label,projects,expires) VALUES(?,?,?,?,?)')
      .run(id, digest(token), label, JSON.stringify(ids), expires);
    return { id, label, projects: ids, expires, token };
  }
  revoke(id: string) {
    return this.db.prepare('UPDATE passes SET revoked=1 WHERE id=?').run(id).changes === 1;
  }
  passes(): Pass[] {
    return this.db
      .prepare('SELECT id,label,projects,expires,revoked FROM passes ORDER BY rowid DESC')
      .all()
      .map((r) => ({
        id: String(r.id),
        label: String(r.label),
        projects: JSON.parse(String(r.projects)),
        expires: Number(r.expires),
        revoked: !!r.revoked,
      }));
  }
  identify(token: string, now = Date.now()): Principal | null {
    const actual = Buffer.from(token),
      expected = Buffer.from(this.owner);
    if (!this.publicDemo && actual.length === expected.length && timingSafeEqual(actual, expected))
      return { id: 'owner', label: 'Owner', role: 'owner', projects: null };
    const row = this.db
      .prepare('SELECT * FROM passes WHERE digest=? AND expires>? AND revoked=0')
      .get(digest(token), now);
    return row
      ? {
          role: 'guest',
          id: String(row.id),
          label: String(row.label),
          projects: JSON.parse(String(row.projects)),
        }
      : null;
  }
  tokenLabel(token: string) {
    return String(
      this.db.prepare('SELECT label FROM passes WHERE digest=?').get(digest(token))?.label ??
        'Unknown pass',
    );
  }
  audit(label: string, tool: string, summary: string, status: 'allowed' | 'blocked_nda' | 'denied') {
    this.db
      .prepare('INSERT INTO events(time,label,tool,summary,status) VALUES(?,?,?,?,?)')
      .run(Date.now(), label, tool, summary, status);
    if (this.publicDemo) this.db.exec('DELETE FROM events WHERE id <= (SELECT max(id) FROM events)-100');
  }
  events() {
    return this.db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 200').all();
  }
}
export type Card = ReturnType<Vault['card']>;
export class DemoLimit extends Error {}
