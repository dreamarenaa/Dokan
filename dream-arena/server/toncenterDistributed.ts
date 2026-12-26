import { createClient } from 'redis';

export type RedisClient = ReturnType<typeof createClient>;
let connection: Promise<RedisClient> | undefined;
export async function sharedRedis(): Promise<RedisClient> {
  const url = process.env.TONCENTER_REDIS_URL;
  if (!url) throw new Error('Distributed TON Center limiter requires Redis');
  if (!connection) {
    const client = createClient({
      url, disableOfflineQueue: true,
      socket: { connectTimeout: 5000, reconnectStrategy: false }
    });
    client.on('error', () => { connection = undefined; });
    connection = client.connect().then(() => client as RedisClient).catch(() => {
      connection = undefined;
      throw new Error('Distributed Redis connection unavailable');
    });
  }
  return connection;
}

const acquireScript = `
local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
local next=tonumber(redis.call('GET',KEYS[1]) or '0')
if next>now then return next-now end
redis.call('SET',KEYS[1],now+1100,'PX',61000)
return 0
`;
const deferScript = `
local t=redis.call('TIME')
local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
local target=now+tonumber(ARGV[1])
local old=tonumber(redis.call('GET',KEYS[1]) or '0')
if target>old then redis.call('SET',KEYS[1],target,'PX',math.max(61000,tonumber(ARGV[1])+1000)) end
return 1
`;
export const TON_QUOTA_KEY = 'dreamarena:toncenter:shared-quota:v1';
export async function acquireTonSlot(redis: RedisClient, key = TON_QUOTA_KEY) {
  for (;;) {
    const wait = Number(await redis.eval(acquireScript, { keys: [key], arguments: [] }));
    if (!Number.isFinite(wait) || wait < 0) throw new Error('Invalid rate limiter response');
    if (!wait) return;
    await new Promise(resolve => setTimeout(resolve, Math.min(wait, 61000)));
  }
}
export async function deferTonSlot(redis: RedisClient, ms: number, key = TON_QUOTA_KEY) {
  await redis.eval(deferScript, { keys: [key], arguments: [String(Math.max(1100, Math.min(60000, ms)))] });
}
export async function requireTonSlot() {
  await acquireTonSlot(await sharedRedis());
}
export async function deferSharedTonSlot(ms: number) {
  await deferTonSlot(await sharedRedis(), ms);
}
export function distributedRequired() {
  return process.env.TONCENTER_REDIS_REQUIRED === 'true' ||
    process.env.DEPOSIT_SCANNER_ENABLED === 'true' ||
    process.env.TON_NETWORK === 'mainnet' || Boolean(process.env.TONCENTER_REDIS_URL);
}

const renewScript = `
if redis.call('GET',KEYS[1])==ARGV[1] then
  return redis.call('PEXPIRE',KEYS[1],ARGV[2])
end
return 0
`;
const releaseScript = `
if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end
return 0
`;
export async function renewScannerLease(redis: RedisClient, key: string, token: string, ttl: number) {
  return Number(await redis.eval(renewScript, { keys: [key], arguments: [token, String(ttl)] })) === 1;
}
export async function releaseScannerLease(redis: RedisClient, key: string, token: string) {
  await redis.eval(releaseScript, { keys: [key], arguments: [token] });
}
