import { z } from 'zod';
import { fields, claims } from '../scanner/schema.ts';
import { Vault } from './vault.ts';

// Only synthetic card deltas, fixed reviewer labels and sanitized events cross the process boundary.
const project = z.enum(['demo-orbit', 'demo-port', 'demo-veil']);
const label = z.string().regex(/^(Demo reviewer [1-9][0-9]?|Unknown pass)$/);
const schema = z.object({
  cards: z
    .array(
      z.object({
        id: project,
        hide: z.array(z.enum(fields)).max(8),
        changes: z.object({
          commits: z.number(),
          share: z.number().nullable(),
          start: z.string().date(),
          end: z.string().date(),
          challenge: z.enum(claims),
        }),
      }),
    )
    .length(3),
  passes: z
    .array(
      z.object({
        id: z.string().uuid(),
        label,
        projects: z.array(project).min(1).max(3),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        expires: z.number().int(),
        revoked: z.boolean(),
      }),
    )
    .max(20),
  events: z
    .array(
      z.object({
        id: z.number().int(),
        time: z.number().int(),
        label,
        tool: z.string().max(64),
        summary: z.string().max(150),
        status: z.enum(['denied', 'allowed', 'blocked_nda']),
      }),
    )
    .max(100),
});

export function snapshot(v: Vault) {
  if (!v.publicDemo) throw Error('Not a demo');
  const cards = v.cards().map(({ id, hidden, facts: { commits, share, start, end, challenge } }) => ({
    id,
    hide: hidden,
    changes: { commits, share, start, end, challenge },
  }));
  const passes = v.db
    .prepare('SELECT * FROM passes ORDER BY rowid')
    .all()
    .map((p) => ({
      ...p,
      projects: JSON.parse(String(p.projects)),
      revoked: !!p.revoked,
    }));
  return JSON.stringify(schema.parse({ cards, passes, events: v.events() }));
}
export function restore(s: string) {
  const saved = s ? schema.parse(JSON.parse(s)) : undefined;
  const v = Vault.synthetic();
  if (!saved) return v;
  try {
    for (const { id, hide, changes } of saved.cards) v.edit(id, { hide, changes });
    const pass = v.db.prepare(
      'INSERT INTO passes(id,digest,label,projects,expires,revoked) VALUES(?,?,?,?,?,?)',
    );
    for (const p of saved.passes)
      pass.run(p.id, p.digest, p.label, JSON.stringify(p.projects), p.expires, +p.revoked);
    const event = v.db.prepare(
      'INSERT INTO events(id,time,label,tool,summary,status) VALUES(?,?,?,?,?,?)',
    );
    for (const e of saved.events) event.run(e.id, e.time, e.label, e.tool, e.summary, e.status);
    return v;
  } catch (e) {
    v.close();
    throw e;
  }
}
