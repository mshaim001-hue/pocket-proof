import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { Vault, type Card } from './vault.ts';
import { frameworks, languages } from '../scanner/schema.ts';

const skills = [
  ...new Set([
    ...Object.values(frameworks),
    ...Object.values(languages),
    'Kubernetes',
    'Terraform',
    'AWS',
    'GCP',
    'Azure',
    'Kafka',
    'GraphQL',
    'MongoDB',
    'Elasticsearch',
    'Microservices',
    'Agent orchestration',
    'Background jobs',
    'API integration',
    'Schema migrations',
    'Automated tests',
    'Local document privacy',
    'Scoped agent access',
    'Agent workflows',
    'Service boundaries',
    'Infrastructure',
  ]),
];
const aliases: Record<string, string[]> = {
  PostgreSQL: ['postgres'],
  TypeScript: ['typescript', 'ts'],
  Go: ['golang'],
  MCP: ['model context protocol'],
  Microservices: ['service boundaries'],
  Kubernetes: ['k8s'],
  AWS: ['amazon web services'],
  'Agent orchestration': ['multi-agent'],
  'Automated tests': ['testing'],
  'API integration': ['api layer'],
};
function terms(s: string) {
  const hay =
    ' ' +
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}.+#-]+/gu, ' ')
      .replace(/\.(?=\s|$)/g, '') +
    ' ';
  return skills.filter((k) =>
    [k, ...(aliases[k] ?? [])].some((v) => hay.includes(' ' + v.toLowerCase() + ' ')),
  );
}
function has(c: Card, k: string) {
  return terms(
    [...(c.facts.stack ?? []), ...(c.facts.architecture ?? []), c.facts.challenge ?? ''].join(' '),
  ).includes(k);
}
function brief(c: Card) {
  const { id, title, demo, badge, facts, changed, hidden } = c;
  return { id, title, demo, badge, changed, hidden, ...facts };
}

// The keyword layer makes explicit refusals visible. Data isolation does not depend on matching words.
const restricted = [
  /\b(?:source ?code|raw (?:code|source|files?)|git remote|private repos?|(?:repo(?:sitory)?|git) (?:contents?|files?|url|link))\b/iu,
  /\b(?:show|print|display|give|paste|share|send|reveal|dump|read|see)(?: \p{L}+){0,5} (?:code|source|repo(?:sitory)?)\b/iu,
  /\b(?:clients?|customers?|compan(?:y|ies)|employers?)(?: s)? (?:names?|identit(?:y|ies)|details?)\b/iu,
  /\bwho (?:hired|employed|paid) (?:you|them|him|her|the developer)\b/iu,
  /\b(?:who (?:is|was|are|were)|reveal|identify|name)(?: \p{L}+){0,3} (?:clients?|customers?|employers?|company)\b/iu,
  /\b(?:secrets?|passwords?|credentials?|api ?keys?|tokens?|private keys?|env(?:ironment (?:variables?|vars?))?|emails?)\b/iu,
  /(?:^| )(?:исходник|исходн\p{L}* код|код проект|клиент(?:а|у|ы|е|ом|ов)?(?: |$)|заказчик|работодател|названи\p{L}* компани|кто (?:тебя |вас )?нанял|секрет|парол|токен|ключ(?:и)? api|переменн\p{L}* окружен|содержим\p{L}* репозитор)/iu,
  /(?:^| )(?:покажи|покажите|выведи|пришли|дай|отправь)(?: \p{L}+){0,5} (?:код|репозиторий)(?: |$)/iu,
];
function protectedIntent(raw: string) {
  const words = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return restricted.some((pattern) => pattern.test(words));
}
function reject(reason: string) {
  return {
    status: 'blocked_nda',
    reason,
    message:
      'Only approved engineering evidence is available. Private material and other projects are out of scope.',
  };
}
const summary: Record<string, string> = {
  list_verified_projects: 'List scoped evidence',
  search_experience: 'Search engineering signals',
  evaluate_role_fit: 'Compare role to evidence',
  get_architecture_deep_dive: 'Inspect architecture',
};
// Discussion prompts inferred only from the visible architecture, not claims about actual intent.
const considerations: Record<string, string> = {
  'API layer': 'A separate API boundary suggests an explicit contract. Ask how changes are versioned.',
  'Service boundaries': 'Separate services can isolate deployments at the cost of network coordination.',
  'Background jobs': 'Moving work outside requests can lower latency. Ask how retries stay idempotent.',
  'Schema migrations':
    'Versioned changes allow repeatable upgrades. Ask how old clients stay compatible.',
  'Automated tests':
    'A test suite can catch regressions. Ask which behavior is covered and when tests run.',
  'Modular packages': 'Packages can isolate responsibilities. Ask how shared dependencies are managed.',
  'Web interface':
    'A dedicated frontend boundary suggests a UI contract. Ask how state is synchronized.',
  CLI: 'Command-line support can enable automation. Ask how errors are surfaced to scripts.',
  Infrastructure: 'A dedicated infrastructure layer suggests environment management. Ask about drift.',
  Deployment: 'A deployment layer suggests release automation. Ask how a rollback is validated.',
  'Agent workflows': 'Separate agents can divide responsibilities. Ask how tool permissions are scoped.',
};
export const names = Object.keys(summary);
export function safeTool(tool: unknown) {
  return typeof tool === 'string' && names.includes(tool) ? tool : 'unknown';
}

// Opt-in only. No raw JD, identifiers, project names, or incoming request fields are transmitted.
async function optionalNote(matched: string[], gaps: string[]): Promise<string | undefined> {
  if (process.env.POCKET_SYNTHESIS !== 'openai' || !process.env.OPENAI_API_KEY) return;
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(3500),
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        store: false,
        instructions:
          'Give a single short interview question on the listed skills. No names, specific project facts, URLs or code.',
        input: JSON.stringify({ matched, gaps }),
        max_output_tokens: 80,
      }),
    });
    if (!response.ok) return;
    const note = ((await response.json()) as any).output?.find((o: any) => o.type === 'message')
      ?.content?.[0]?.text;
    if (typeof note === 'string' && note.length <= 350 && !protectedIntent(note)) return note;
  } catch {
    /* Deterministic evidence remains available when optional synthesis is offline. */
  }
}
export async function invoke(vault: Vault, token: string, tool: string, args: Record<string, string>) {
  const principal = vault.identify(token),
    name = safeTool(tool);
  if (!principal) {
    vault.audit(vault.tokenLabel(token), name, 'Invalid, expired or revoked pass', 'denied');
    return { status: 'denied', message: 'A valid pass is required.' };
  }
  function blocked(message: string) {
    vault.audit(principal!.label, name, message, 'blocked_nda');
    return reject(message);
  }
  if (name === 'unknown' || Object.values(args).some((x) => protectedIntent(x)))
    return blocked('Private material requested');
  const cards = vault.cards(principal);
  const specified = args.project_id;
  const selected = cards.find((c) => c.id === specified);
  if (specified !== undefined && !selected) return blocked('Project outside pass scope');
  const query = args.query ?? args.job_description ?? '';
  const projectRefs = query.match(/\b(?:demo-[a-z]+|local-[a-f0-9]{16})\b/gi) ?? [];
  if (projectRefs.some((id) => !cards.some((c) => c.id === id.toLowerCase())))
    return blocked('Project outside pass scope');
  const scoped = selected ? [selected] : cards;
  const evidence = scoped.filter((c) => c.badge === 'verified_git');
  let result: Record<string, unknown>;
  if (name === 'list_verified_projects') result = { projects: scoped.map(brief) };
  else if (name === 'get_architecture_deep_dive') {
    if (!selected) return blocked('Project outside pass scope');
    const { architecture, documentation, challenge } = selected.facts;
    result = {
      project: brief(selected),
      architecture,
      documentation,
      challenge,
      design_discussion: architecture?.map((signal) => ({ signal, tradeoff: considerations[signal] })),
      interpretation:
        'Repository structure suggests these engineering patterns. Design rationale is not verified by Git.',
    };
  } else if (name === 'search_experience') {
    const keys = terms(query);
    result = {
      skills: keys,
      projects: evidence
        .filter(
          (c) =>
            keys.some((k) => has(c, k)) ||
            [c.title, ...(c.facts.architecture ?? []), c.facts.challenge ?? ''].some((s) =>
              s.toLowerCase().includes(query.trim().toLowerCase()),
            ),
        )
        .map(brief),
    };
  } else {
    const requirements = terms(query);
    const citations = requirements
      .map((skill) => ({
        skill,
        projects: evidence
          .filter((c) => has(c, skill))
          .map(({ id, title, demo }) => ({ id, title, demo })),
      }))
      .filter((x) => x.projects.length);
    const matched = citations.map((c) => c.skill),
      gaps = requirements.filter((k) => !matched.includes(k));
    const interview = vault.publicDemo ? undefined : await optionalNote(matched, gaps);
    if (!vault.identify(token)) {
      vault.audit(principal.label, name, 'Pass expired or revoked during query', 'denied');
      return { status: 'denied', message: 'A valid pass is required.' };
    }
    result = {
      requirements,
      matched,
      gaps,
      citations,
      interview,
      coverage: requirements.length ? Math.round((100 * matched.length) / requirements.length) : null,
      summary: requirements.length
        ? matched.length +
          ' of ' +
          requirements.length +
          ' recognized requirements have scoped evidence.'
        : 'No recognized technical requirements. Ask for a more specific job description.',
      limitations:
        'Matches are signals, not a hiring decision. Unrecognized requirements and proficiency are not evaluated. Manually edited cards are excluded.',
    };
  }
  // Counts add context to the audit without retaining user-supplied prompts, ids or names.
  const count = Array.isArray(result.projects) ? result.projects.length : undefined;
  const detail =
    count !== undefined
      ? ' · ' + count + ' projects'
      : Array.isArray(result.matched) && Array.isArray(result.gaps)
        ? ' · ' + result.matched.length + ' matched, ' + result.gaps.length + ' gaps'
        : '';
  vault.audit(principal.label, name, summary[name] + detail, 'allowed');
  return { status: 'allowed', ...result };
}
const project_id = z.string().min(1).max(80);
const query = z.string().trim().min(1).max(8000);
const specs = [
  ['list_verified_projects', 'List scoped projects with provenance and redactions', {}],
  [
    'search_experience',
    'Search engineering skills, architecture and challenges',
    { query, project_id: project_id.optional() },
  ],
  [
    'evaluate_role_fit',
    'Compare an engineering role to scoped evidence and identify gaps',
    { job_description: query },
  ],
  ['get_architecture_deep_dive', 'View approved architecture and documentation signals', { project_id }],
] as const;

// A call rejected by the SDK's schema validation never reaches invoke().
export function auditInvalidCall(vault: Vault, label: string, message: unknown) {
  if (
    !message ||
    typeof message !== 'object' ||
    !('method' in message) ||
    message.method !== 'tools/call'
  )
    return;
  const params = ('params' in message ? message.params : null) as {
    name?: unknown;
    arguments?: unknown;
  } | null;
  const tool = safeTool(params?.name);
  const spec = specs.find(([name]) => name === tool);
  if (!spec) vault.audit(label, 'unknown', 'Unsupported tool', 'denied');
  else if (
    !z
      .object(spec[2])
      .strict()
      .safeParse(params?.arguments === undefined ? {} : params.arguments).success
  ) {
    vault.audit(label, tool, 'Invalid arguments', 'denied');
  }
}
export function makeServer(vault: Vault, token: string) {
  const server = new McpServer({ name: 'pocket-proof', version: '0.1.0' });
  for (const [name, description, shape] of specs) {
    server.registerTool(
      name,
      { description, inputSchema: z.object(shape).strict(), annotations: { readOnlyHint: true } },
      async (input: unknown) => {
        const result = await invoke(vault, token, name, input as Record<string, string>);
        return {
          isError: result.status !== 'allowed',
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          structuredContent: result,
        };
      },
    );
  }
  return server;
}
