import { execFileSync } from 'node:child_process';
import { readdirSync, realpathSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from 'smol-toml';

export const languages: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.kt': 'Kotlin',
  '.java': 'Java',
  '.rb': 'Ruby',
  '.swift': 'Swift',
  '.php': 'PHP',
  '.cs': 'C#',
  '.cpp': 'C++',
  '.vue': 'Vue',
  '.sql': 'SQL',
  '.css': 'CSS',
  '.html': 'HTML',
};
export const frameworks: Record<string, string> = {
  react: 'React',
  vue: 'Vue',
  next: 'Next.js',
  express: 'Express',
  fastify: 'Fastify',
  django: 'Django',
  flask: 'Flask',
  fastapi: 'FastAPI',
  pydantic: 'Pydantic',
  sqlalchemy: 'SQLAlchemy',
  pytest: 'pytest',
  '@modelcontextprotocol/sdk': 'MCP',
  mcp: 'MCP',
  pg: 'PostgreSQL',
  redis: 'Redis',
  zod: 'Zod',
  'github.com/gin-gonic/gin': 'Gin',
  'github.com/jackc/pgx/v5': 'PostgreSQL',
  'github.com/redis/go-redis/v9': 'Redis',
  'go.opentelemetry.io/otel': 'OpenTelemetry',
  prisma: 'Prisma',
  torch: 'PyTorch',
  numpy: 'NumPy',
  pandas: 'pandas',
  sqlite3: 'SQLite',
  vite: 'Vite',
};
const shapes: Record<string, string> = {
  services: 'Service boundaries',
  api: 'API layer',
  workers: 'Background jobs',
  tests: 'Automated tests',
  test: 'Automated tests',
  migrations: 'Schema migrations',
  web: 'Web interface',
  cli: 'CLI',
  packages: 'Modular packages',
  infra: 'Infrastructure',
  deploy: 'Deployment',
  agents: 'Agent workflows',
};
export const claims = [
  'API integration',
  'Background processing',
  'Schema evolution',
  'Service isolation',
  'Automated verification',
  'Agent orchestration',
  'Local document privacy',
  'Scoped agent access',
  'Project maintenance',
];
export type Facts = {
  commits: number;
  share: number | null;
  start: string;
  end: string;
  stack: string[];
  architecture: string[];
  documentation: string[];
  challenge: string;
};
export const fields = Object.keys({
  commits: 0,
  share: 0,
  start: 0,
  end: 0,
  stack: 0,
  architecture: 0,
  documentation: 0,
  challenge: 0,
}) as (keyof Facts)[];
export const fingerprint = (facts: Facts) =>
  createHash('sha256')
    .update(JSON.stringify(fields.map((f) => [f, facts[f]])))
    .digest('hex');

// Select committed metadata only. Never export a pathname, an arbitrary package name or a commit subject.
function git(dir: string, ...args: string[]) {
  return execFileSync('git', ['-C', dir, '--no-pager', '--no-replace-objects', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 32 * 1024 * 1024,
    timeout: 25000,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      GIT_TERMINAL_PROMPT: '0',
      GIT_NO_LAZY_FETCH: '1',
    },
  });
}
export function roots(dir: string) {
  const top = realpathSync(dir);
  const isRoot = (p: string) => {
    try {
      return realpathSync(git(p, 'rev-parse', '--show-toplevel').trim()) === p;
    } catch {
      return false;
    }
  };
  if (isRoot(top)) return [top];
  return readdirSync(top, { withFileTypes: true })
    .filter((x) => x.isDirectory() && !x.name.startsWith('.'))
    .map((x) => join(top, x.name))
    .filter(isRoot);
}
function dependencies(name: string, raw: string): string[] {
  if (name === 'package.json') {
    const p = JSON.parse(raw);
    return [...Object.keys(p.dependencies ?? {}), ...Object.keys(p.devDependencies ?? {})];
  }
  if (name === 'pyproject.toml') {
    const p = parse(raw) as any;
    return [
      ...(p.project?.dependencies ?? []).map((d: string) => d.split(/[ [<>=!~;]/)[0]),
      ...Object.keys(p.tool?.poetry?.dependencies ?? {}),
    ];
  }
  return [...raw.matchAll(/^\s*(?:require\s+)?([^\s]+)\s+v[0-9]/gm)].map((m) => m[1]);
}
export function scan(dir: string, email?: string): Facts {
  const head = git(dir, 'rev-parse', '--verify', 'HEAD^{commit}').trim();
  const log = git(dir, 'log', '--no-show-signature', '--format=%at%x09%ae', head).trimEnd().split('\n');
  if (!email)
    try {
      email = git(dir, 'config', '--get', 'user.email').trim();
    } catch {}
  let mine = 0,
    min = Infinity,
    max = -Infinity;
  for (const row of log) {
    const [ts, addr] = row.split('\t');
    if (email && addr?.toLowerCase() === email.toLowerCase()) mine++;
    min = Math.min(min, +ts);
    max = Math.max(max, +ts);
  }
  const stack = new Set<string>(),
    arch = new Set<string>(),
    docs = new Set<string>();
  for (const entry of git(dir, 'ls-tree', '-r', '-z', head).split('\0')) {
    const cut = entry.indexOf('\t');
    if (cut < 0) continue;
    const [mode, kind, oid] = entry.slice(0, cut).split(' ');
    if (kind !== 'blob' || mode === '120000') continue;
    const path = entry.slice(cut + 1).toLowerCase(),
      name = basename(path);
    const dirs = path.split('/').slice(0, -1);
    if (dirs.some((d) => ['vendor', 'node_modules', 'dist', 'build', '.venv'].includes(d))) continue;
    const lang = languages[extname(name)];
    if (lang) stack.add(lang);
    for (const part of dirs) if (Object.hasOwn(shapes, part)) arch.add(shapes[part]);
    if (/^readme(?:\.|$)/.test(name)) docs.add('README');
    if (dirs.includes('docs')) docs.add('Documentation');
    if (dirs.includes('adr')) docs.add('Decision records');
    if (name === 'dockerfile') stack.add('Docker');
    if (['package.json', 'pyproject.toml', 'go.mod'].includes(name)) {
      try {
        if (+git(dir, 'cat-file', '-s', oid) > 1_000_000) continue;
        for (const dep of dependencies(name, git(dir, 'cat-file', 'blob', oid))) {
          const key = dep.toLowerCase();
          if (Object.hasOwn(frameworks, key)) stack.add(frameworks[key]);
        }
      } catch {
        /* A malformed manifest is not evidence. */
      }
    }
  }
  const relevant = [
    'API layer',
    'Background jobs',
    'Schema migrations',
    'Service boundaries',
    'Automated tests',
    'Agent workflows',
  ];
  const ix = relevant.findIndex((a) => arch.has(a));
  const date = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
  return {
    commits: log.length,
    share: email ? Math.round((mine * 1000) / log.length) / 10 : null,
    start: date(min),
    end: date(max),
    stack: [...stack].sort(),
    architecture: [...arch].sort(),
    documentation: [...docs].sort(),
    challenge: ix < 0 ? 'Project maintenance' : claims[ix],
  };
}
