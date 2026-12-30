import { distributedRequired, requireTonSlot, deferSharedTonSlot } from './toncenterDistributed.js';
import axios, { AxiosAdapter, AxiosHeaders } from 'axios';

type QueueState = { tail: Promise<unknown>; nextAt: number; blockedUntil: number; failures: number; keyIndex: number };
export function createToncenterTransport(options: {
  keys: (url?: URL) => string[];
  requestsPerSecond: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  send?: AxiosAdapter;
  beforeSend?: () => Promise<void>;
  onBackoff?: (ms: number) => Promise<void>;
}) {
  const now = options.now || Date.now;
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const spacing = Math.ceil(1000 / Math.max(1, Math.min(1000, options.requestsPerSecond || 1)));
  const state: QueueState = { tail: Promise.resolve(), nextAt: 0, blockedUntil: 0, failures: 0, keyIndex: 0 };
  const send = options.send || axios.getAdapter('http');
  const adapter: AxiosAdapter = config => {
    const task = state.tail.then(async () => {
      const url = new URL(config.url || '', config.baseURL);
      // Never forward credentials to a custom RPC endpoint or an unexpected host.
      const fallback = configuredFailover();
      const approved = ['https://toncenter.com', 'https://testnet.toncenter.com'].includes(url.origin) ||
        Boolean(fallback && url.origin === fallback.origin && url.pathname === '/api/v3/transactions');
      if (!approved || url.protocol !== 'https:' || url.username || url.password)
        throw new Error('Unsupported TON Center endpoint.');
      const wait = Math.max(state.nextAt, state.blockedUntil) - now();
      if (wait > 0) await sleep(wait);
      const keys = [...new Set(options.keys(url).map(k => k.trim()).filter(Boolean))];
      const key = keys.length ? keys[state.keyIndex++ % keys.length] : '';
      const headers = AxiosHeaders.from(config.headers);
      headers.delete('X-API-Key');
      if (key) headers.set('X-API-Key', key);
      if (options.beforeSend) await options.beforeSend();
      state.nextAt = now() + spacing;
      try {
        const response = await send({ ...config, headers, maxRedirects: 0 });
        if (response.status === 429 || Number(response.data?.code) === 429) {
          const error = new Error('TON Center rate limit exceeded.');
          Object.assign(error, { response });
          throw error;
        }
        state.failures = 0;
        return response;
      } catch (error: any) {
        if (error?.response?.status === 429 || Number(error?.response?.data?.code) === 429 ||
            (error?.response?.status >= 500 && error?.response?.status <= 599) ||
            ['ECONNABORTED','ETIMEDOUT','ECONNRESET','EAI_AGAIN'].includes(error?.code)) {
          state.failures++;
          const retryAfter = Number(error.response?.headers?.['retry-after']);
          const backoff = Math.min(60000, Math.max(
            1000 * 2 ** Math.min(state.failures, 5),
            Number.isFinite(retryAfter) ? retryAfter * 1000 : 0
          ));
          state.blockedUntil = now() + backoff;
          if (options.onBackoff) await options.onBackoff(backoff);
        }
        throw error;
      }
    });
    state.tail = task.catch(() => undefined);
    return task;
  };
  return adapter;
}

// Keys must belong to the same configured network and share its plan quota.
export function configuredFailover(): URL | null {
  const value = process.env.TONCENTER_FAILOVER_BASE_URL;
  if (!value) return null;
  const url = new URL(value);
  if (['https://toncenter.com','https://testnet.toncenter.com'].includes(url.origin) || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname.replace(/\/$/, '') !== '/api/v3' || !process.env.TONCENTER_FAILOVER_API_KEY)
    throw new Error('Invalid configured TON Center failover');
  return url;
}

export const toncenterAdapter = createToncenterTransport({
  keys: (url) => configuredFailover()?.origin === url?.origin
    ? [process.env.TONCENTER_FAILOVER_API_KEY || '']
    : [process.env.TONCENTER_API_KEY || process.env.WITHDRAW_TONCENTER_API_KEY || '',
    process.env.TONCENTER_API_KEY_SECONDARY || ''],
  requestsPerSecond: 1,
  beforeSend: async () => { if (distributedRequired()) await requireTonSlot(); },
  onBackoff: async ms => { if (distributedRequired()) await deferSharedTonSlot(ms); }
});

export async function toncenterRead(url: string) {
  // Retry only read requests. Transaction submissions must be reconciled before retry.
  for (let attempt = 0; ; attempt++) {
    try {
      return (await axios.get(url, { adapter: toncenterAdapter, timeout: 15000 })).data;
    } catch (error: any) {
      const limited = error?.response?.status === 429 || Number(error?.response?.data?.code) === 429;
      const transient = limited || (error?.response?.status >= 500 && error?.response?.status <= 599) ||
        ['ECONNABORTED','ETIMEDOUT','ECONNRESET','EAI_AGAIN'].includes(error?.code);
      if (!transient || attempt >= 3) throw error;
    }
  }
}
