export type ArenaNetwork = 'testnet' | 'mainnet';

export const NETWORKS = {
  testnet: { chain: '-3', toncenter: 'https://testnet.toncenter.com/api/v2', currency: 'GRAM', decimals: 9 },
  mainnet: { chain: '-239', toncenter: 'https://toncenter.com/api/v2', currency: 'GRAM', decimals: 9 }
} as const;

// Configuration namespaces never fall back to the other network.
export function networkOrigin(network: ArenaNetwork, env: NodeJS.ProcessEnv): string {
  const value = env[network === 'mainnet' ? 'MAINNET_ARENA_ORIGIN' : 'TESTNET_ARENA_ORIGIN'];
  if (!value) throw new Error('Network origin is required');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/') throw new Error('An HTTPS origin is required');
  return url.origin;
}

// Mainnet has no transaction-capable runtime until independent review and approval.
export function mainnetPreviewConfig(env: NodeJS.ProcessEnv) {
  if (env.TON_NETWORK !== 'mainnet') throw new Error('Explicit mainnet network required');
  if (env.PAYMENT_WORKER_ENABLED === 'true' || env.BICYCLE_WITHDRAWALS_ENABLED === 'true')
    throw new Error('Mainnet preview cannot enable payments');
  return { network: 'mainnet' as const, origin: networkOrigin('mainnet', env), paymentsEnabled: false as const };
}

// The legacy signer cannot submit mainnet transactions. A reviewed, durable
// signer and reconciliation implementation is required for a future launch.
export function assertLegacyTestnetSigner(env: NodeJS.ProcessEnv, rpcUrl: string) {
  let endpoint: URL;
  try { endpoint = new URL(rpcUrl); } catch { throw new Error('Invalid signer endpoint'); }
  if (env.TON_NETWORK !== 'testnet' || env.LEGACY_TESTNET_SIGNER_ENABLED !== 'true' ||
      endpoint.origin !== 'https://testnet.toncenter.com' || endpoint.pathname !== '/api/v2/jsonRPC' ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
    throw new Error('Legacy signer is disabled outside explicitly enabled testnet');
}
