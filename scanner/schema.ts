import { createHash } from 'node:crypto';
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
