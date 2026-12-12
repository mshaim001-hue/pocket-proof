// Vercel Node 24 Fetch entry. Only the production allowlist is compiled into build/.
import { createHandler } from '../build/mcp-server/serverless.js';
import assets from '../build/assets.mjs';

export default { fetch: createHandler(assets) };
