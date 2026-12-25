import { describe, expect, it } from 'vitest';
import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { createToncenterTransport } from '../../server/toncenterTransport';

describe('TON Center transport', () => {
  it('shares a rate limit across keys and refuses other hosts', async () => {
    let time = 0;
    const keys: string[] = [];
    const send: AxiosAdapter = async config => {
      keys.push(String(AxiosHeaders.from(config.headers).get('X-API-Key')));
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    };
    const adapter = createToncenterTransport({
      keys: () => ['first', 'second'], requestsPerSecond: 2,
      now: () => time, sleep: async ms => { time += ms; }, send
    });
    const config = { url: 'https://toncenter.com/api/v2/getTransactions', headers: new AxiosHeaders() };
    await adapter(config);
    await adapter(config);
    expect(keys).toEqual(['first', 'second']);
    expect(time).toBe(500);
    await expect(adapter({ ...config, url: 'https://example.com' })).rejects.toThrow();
  });
});
