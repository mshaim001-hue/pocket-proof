import { createHash } from 'node:crypto';

export type Command = (command: string[]) => Promise<unknown>;
export function upstash(env: NodeJS.ProcessEnv): Command {
  const explicit = !!(env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN);
  const url = explicit ? env.UPSTASH_REDIS_REST_URL : env.KV_REST_API_URL;
  const token = explicit ? env.UPSTASH_REDIS_REST_TOKEN : env.KV_REST_API_TOKEN;
  if (!url || !token || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.upstash\.io\/?$/i.test(url))
    throw Error('Missing Upstash configuration');
  return async (command) => {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3500),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    });
    if (!response.ok) throw Error('Redis unavailable');
    const reply = (await response.json()) as { error?: unknown; result?: unknown };
    if (reply.error || reply.result == null) throw Error('Invalid Redis response');
    return reply.result;
  };
}

// Both scripts perform writes and run at the primary. All keys share one cluster hash slot.
// Limit sessions, per-session and global request counts before loading the bounded document.
export const loadScript = [
  'local function count(k)',
  " local n=redis.call('INCR',k)",
  " if n==1 then redis.call('EXPIRE',k,60) end",
  ' return n',
  'end',
  "if count(KEYS[1])>2400 then return {'busy'} end",
  'local now=tonumber(ARGV[1])',
  "local version=redis.call('HGET',KEYS[3],'v')",
  'if not version then',
  " if ARGV[2]~='new' then return {'missing'} end",
  " redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)",
  " if redis.call('ZCARD',KEYS[2])>=128 then return {'busy'} end",
  " version='1'",
  " redis.call('HSET',KEYS[3],'v',version,'state','')",
  "elseif ARGV[2]=='new' then return {'busy'} end",
  "if count(KEYS[4])>120 then return {'busy'} end",
  "redis.call('EXPIRE',KEYS[3],3600)",
  "redis.call('ZADD',KEYS[2],now+3600,KEYS[3])",
  "redis.call('EXPIRE',KEYS[2],3660)",
  "return {'ok',version,redis.call('HGET',KEYS[3],'state')}",
].join('\n');

// A delayed tool result must never overwrite a concurrent revoke or disclose a stale success.
export const saveScript = [
  "if redis.call('HGET',KEYS[1],'v')~=ARGV[1] then return 0 end",
  "redis.call('HSET',KEYS[1],'state',ARGV[2])",
  "redis.call('HINCRBY',KEYS[1],'v',1)",
  'return 1',
].join('\n');

export function sessionStore(command: Command, host: string, sid: string) {
  const digest = (v: string) => createHash('sha256').update(v).digest('hex');
  const prefix = 'pp:v1:{' + digest(host).slice(0, 20) + '}:';
  const key = prefix + digest(sid);
  return {
    async load(create: boolean) {
      const data = await command([
        'EVAL',
        loadScript,
        '4',
        prefix + 'traffic',
        prefix + 'sessions',
        key,
        key + ':hits',
        String(Math.floor(Date.now() / 1000)),
        create ? 'new' : 'read',
      ]);
      if (Array.isArray(data)) {
        const [status, version, state] = data;
        if (status === 'missing' || status === 'busy') return status;
        if (
          status === 'ok' &&
          typeof version === 'string' &&
          /^[1-9]\d*$/.test(version) &&
          typeof state === 'string' &&
          state.length <= 65536
        )
          return { version, state };
      }
      throw Error('Invalid session');
    },
    async save(version: string, state: string) {
      if (Buffer.byteLength(state) > 65536) throw Error('State over budget');
      const result = await command(['EVAL', saveScript, '1', key, version, state]);
      if (result !== 0 && result !== 1) throw Error('Invalid write response');
      return result === 1;
    },
  };
}
