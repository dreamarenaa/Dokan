import { TonClient, WalletContractV4, WalletContractV5R1, internal, toNano } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const CONFIG_PATH = path.join(process.env.DREAMARENA_STATE_DIR || process.cwd(), 'system_config.json');

function loadPersistedConfig(): any {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const content = fs.readFileSync(CONFIG_PATH, 'utf-8');
      return JSON.parse(content);
    }
  } catch (e) {
    console.error('[HotWallet] Failed to load persisted config:', e);
  }
  return {};
}

function savePersistedConfig(updatedFields: Record<string, any>) {
  try {
    const existing = loadPersistedConfig();
    const merged = { ...existing, ...updatedFields };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (e) {
    console.error('[HotWallet] Failed to save persisted config:', e);
  }
}

export type TonNetwork = 'testnet' | 'mainnet';

export function isTonTestnetConfigured(treasuryAddress?: string): boolean {
  const rawNet = (process.env.TON_NETWORK || process.env.VITE_TON_NETWORK || '').trim().toLowerCase();
  if (rawNet === 'testnet') return true;
  if (rawNet === 'mainnet') return false;
  const addr = (treasuryAddress || process.env.TREASURY_ADDRESS || '').trim();
  return addr.startsWith('kQ') || addr.startsWith('0Q') || addr.startsWith('0:');
}

export interface HotWalletConfig {
  mnemonic: string | null;
  autoEnabled: boolean;
  maxAutoLimit: number;
  rpcUrl: string;
  apiKey: string;
  walletVersion: 'w5' | 'v4';
  network: TonNetwork;
  isTestnet: boolean;
}

export interface HotWalletStatus {
  isConfigured: boolean;
  autoEnabled: boolean;
  walletAddress: string | null;
  balanceTon: number | null;
  maxAutoLimit: number;
  walletVersion: string;
  network: TonNetwork;
  isTestnet: boolean;
  rpcEndpoint: string;
}

// Global Mutex Queue for Hot Wallet transfers to prevent seqno race conditions on TON
let transferQueuePromise: Promise<any> = Promise.resolve();

let runtimeMaxAutoLimit: number | null = null;
let runtimeAutoEnabled: boolean | null = null;
let runtimeMnemonic: string | null = null;
let runtimeWalletVersion: 'w5' | 'v4' | null = null;
let runtimeApiKey: string | null = null;

export function updateHotWalletRuntimeConfig(
  newMaxLimit?: number, 
  newAutoEnabled?: boolean,
  newMnemonic?: string,
  newVersion?: 'w5' | 'v4',
  newApiKey?: string
) {
  if (newMnemonic || newApiKey || newAutoEnabled) throw new Error('Financial operations disabled and secrets are environment-only');
  const updatesToPersist: Record<string, any> = {};

  if (typeof newMaxLimit === 'number' && !isNaN(newMaxLimit) && newMaxLimit >= 0) {
    runtimeMaxAutoLimit = newMaxLimit;
    updatesToPersist.hotWalletMaxAutoLimit = newMaxLimit;
  }
  if (typeof newAutoEnabled === 'boolean') {
    runtimeAutoEnabled = newAutoEnabled;
    updatesToPersist.hotWalletAutoEnabled = newAutoEnabled;
  }
  if (newVersion === 'w5' || newVersion === 'v4') {
    runtimeWalletVersion = newVersion;
    updatesToPersist.hotWalletVersion = newVersion;
  }

  if (Object.keys(updatesToPersist).length > 0) {
    savePersistedConfig(updatesToPersist);
  }

  // Reset TonClient cached instance so new RPC API Key is applied
  clientInstance = null;
}

export function getHotWalletConfig(): HotWalletConfig {
  const fileConfig = loadPersistedConfig();

  const envMnemonic = process.env.HOT_WALLET_MNEMONIC || process.env.TON_HOT_WALLET_MNEMONIC || '';
  const cleanedEnvMnemonic = envMnemonic.replace(/["']/g, '').replace(/,/g, ' ').replace(/[\r\n]+/g, ' ').trim() || null;
  const mnemonic = runtimeMnemonic || cleanedEnvMnemonic;
  
  const envAutoEnabled = fileConfig.hotWalletAutoEnabled !== undefined ? fileConfig.hotWalletAutoEnabled : ((process.env.AUTO_WITHDRAW_ENABLED !== 'false') && !!mnemonic);
  const envMaxLimit = fileConfig.hotWalletMaxAutoLimit !== undefined ? fileConfig.hotWalletMaxAutoLimit : (parseFloat(process.env.AUTO_WITHDRAW_MAX_LIMIT || '1000') || 1000);

  const autoEnabled = false; // Phase 01/02: payment activation is not available.
  const maxAutoLimit = runtimeMaxAutoLimit !== null ? runtimeMaxAutoLimit : envMaxLimit;

  const isTestnet = isTonTestnetConfigured();
  const network: TonNetwork = isTestnet ? 'testnet' : 'mainnet';
  // Strictly separate withdrawal RPC key from deposit scanner key (no cross-fallback)
  const envApiKey = process.env.WITHDRAW_TONCENTER_API_KEY || '';
  const apiKey = runtimeApiKey || envApiKey;
  const defaultRpcUrl = isTestnet
    ? 'https://testnet.toncenter.com/api/v2/jsonRPC'
    : 'https://toncenter.com/api/v2/jsonRPC';
  const rawRpcUrl = (process.env.TON_RPC_URL || '').trim();
  const isValidTonRpc =
    rawRpcUrl.startsWith('https://') &&
    !rawRpcUrl.toLowerCase().includes('supabase.co') &&
    (rawRpcUrl.toLowerCase().includes('toncenter') ||
      rawRpcUrl.toLowerCase().includes('tonapi') ||
      rawRpcUrl.toLowerCase().includes('orbs.network') ||
      rawRpcUrl.toLowerCase().includes('ton'));
  const rpcUrl = isValidTonRpc ? rawRpcUrl : defaultRpcUrl;

  const rawVer = (fileConfig.hotWalletVersion || process.env.HOT_WALLET_VERSION || 'w5').toLowerCase().trim();
  const envWalletVersion: 'w5' | 'v4' = (rawVer === 'v4' || rawVer === 'v4r2') ? 'v4' : 'w5';
  const walletVersion = runtimeWalletVersion || envWalletVersion;

  return {
    mnemonic,
    autoEnabled,
    maxAutoLimit,
    rpcUrl,
    apiKey,
    walletVersion,
    network,
    isTestnet
  };
}

let clientInstance: TonClient | null = null;

function getTonClient(): TonClient {
  if (!clientInstance) {
    const config = getHotWalletConfig();
    clientInstance = new TonClient({
      endpoint: config.rpcUrl,
      apiKey: config.apiKey || undefined
    });
  }
  return clientInstance;
}

function createWalletContract(publicKey: Buffer, version: 'w5' | 'v4'): any {
  if (version === 'v4') {
    return WalletContractV4.create({
      publicKey: publicKey,
      workchain: 0
    });
  }
  // Default W5 WalletContractV5R1
  return WalletContractV5R1.create({
    publicKey: publicKey,
    workchain: 0
  });
}

export async function getHotWalletStatus(): Promise<HotWalletStatus> {
  const config = getHotWalletConfig();
  if (!config.mnemonic) {
    return {
      isConfigured: false,
      autoEnabled: false,
      walletAddress: null,
      balanceTon: null,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion.toUpperCase(),
      network: config.network,
      isTestnet: config.isTestnet,
      rpcEndpoint: new URL(config.rpcUrl).origin
    };
  }

  try {
    const mnemonicWords = config.mnemonic.split(/\s+/);
    if (mnemonicWords.length !== 24 && mnemonicWords.length !== 12) {
      throw new Error(`Invalid mnemonic word count: expected 24 or 12 words, got ${mnemonicWords.length}`);
    }

    const keyPair = await mnemonicToPrivateKey(mnemonicWords);
    const wallet = createWalletContract(keyPair.publicKey, config.walletVersion);

    const client = getTonClient();
    const contract = client.open(wallet);
    const addressStr = wallet.address.toString({ bounceable: false, urlSafe: true, testOnly: config.isTestnet });

    let balanceTon = 0;
    try {
      const balanceNano = await contract.getBalance();
      balanceTon = Number(balanceNano) / 1e9;
    } catch (e) {
      console.warn('[HotWallet] Failed to fetch on-chain balance:', e);
      balanceTon = 0;
    }

    return {
      isConfigured: true,
      autoEnabled: config.autoEnabled,
      walletAddress: addressStr,
      balanceTon: balanceTon,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion === 'w5' ? 'W5 (V5R1)' : 'V4R2',
      network: config.network,
      isTestnet: config.isTestnet,
      rpcEndpoint: new URL(config.rpcUrl).origin
    };
  } catch (err: any) {
    console.error('[HotWallet] Error building status:', err?.message || err);
    return {
      isConfigured: false,
      autoEnabled: false,
      walletAddress: null,
      balanceTon: null,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion.toUpperCase(),
      network: config.network,
      isTestnet: config.isTestnet,
      rpcEndpoint: new URL(config.rpcUrl).origin
    };
  }
}

export async function executeHotWalletTransfer(
  recipientAddress: string,
  amountTon: number,
  comment: string
): Promise<{ ok: boolean; txHash?: string; message?: string }> {
  // Phase 01/02 must never send any transaction.
  if (!getHotWalletConfig().autoEnabled) return { ok: false, message: 'Financial operations are disabled.' };
  // Chain to execution queue so multiple withdrawals don't collide on seqno
  const currentTask = transferQueuePromise.then(async () => {
    const config = getHotWalletConfig();
    if (!config.mnemonic) {
      throw new Error('HOT_WALLET_MNEMONIC environment variable is not configured');
    }

    const mnemonicWords = config.mnemonic.trim().split(/\s+/);
    if (mnemonicWords.length !== 24 && mnemonicWords.length !== 12) {
      throw new Error('Invalid mnemonic word count. Must be 24 or 12 words.');
    }

    const keyPair = await mnemonicToPrivateKey(mnemonicWords);
    const wallet = createWalletContract(keyPair.publicKey, config.walletVersion);

    const client = getTonClient();
    const contract = client.open(wallet);

    // Check balance before sending - require at least 1.0 TON gas reserve for absolute network safety!
    const balanceNano = await contract.getBalance();
    const balanceTon = Number(balanceNano) / 1e9;
    const gasReserveTon = 1.0; // 1 TON reserved for network gas safety

    if (balanceTon < (amountTon + gasReserveTon)) {
      throw new Error(`Insufficient hot wallet balance: ${balanceTon.toFixed(3)} TON available, needed ${(amountTon + gasReserveTon).toFixed(3)} TON (includes 1 TON gas reserve)`);
    }

    // Fetch current seqno
    const seqno = await contract.getSeqno();

    // Create transfer payload
    const transferMsg = internal({
      to: recipientAddress,
      value: toNano(amountTon.toFixed(9)),
      bounce: false,
      body: comment
    });

    // Send transfer
    await contract.sendTransfer({
      secretKey: keyPair.secretKey,
      seqno: seqno,
      messages: [transferMsg]
    });

    // Wait for seqno increment (up to 30s)
    let currentSeqno = seqno;
    const startTime = Date.now();
    while (Date.now() - startTime < 30000) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      try {
        currentSeqno = await contract.getSeqno();
        if (currentSeqno > seqno) {
          break;
        }
      } catch (e) {
        // transient RPC read error, retry
      }
    }

    if (currentSeqno === seqno) {
      console.warn(`[HotWallet] Transfer broadcasted but seqno did not increment within 30s. Seqno: ${seqno}`);
    }

    return {
      ok: true,
      message: `Successfully broadcasted transfer of ${amountTon} TON to ${recipientAddress}`
    };
  });

  // Catch errors so the queue doesn't lock forever on failure
  transferQueuePromise = currentTask.catch((err) => {
    console.error("[HotWallet Queue] Task error:", err?.message || err);
  });

  return currentTask;
}

export async function processAutomaticWithdrawal(
  supabase: SupabaseClient,
  withdrawalId: number,
  userAddress: string,
  netPayoutTon: number,
  botInstance?: any,
  telegramChatId?: string
): Promise<{ ok: boolean; message: string; error?: string }> {
  const config = getHotWalletConfig();

  if (!config.mnemonic || !config.autoEnabled) {
    return {
      ok: false,
      message: 'Automatic withdrawals not enabled or mnemonic not configured. Staying in pending queue for admin review.'
    };
  }

  if (netPayoutTon > config.maxAutoLimit) {
    return {
      ok: false,
      message: `Amount (${netPayoutTon} TON) exceeds automatic withdrawal limit (${config.maxAutoLimit} TON). Flagged for admin review.`
    };
  }

  try {
    // 1. Mark withdrawal status as processing
    await supabase
      .from('withdrawals')
      .update({ status: 'processing' })
      .eq('id', withdrawalId);

    // 2. Execute transfer on TON blockchain
    const transferResult = await executeHotWalletTransfer(
      userAddress,
      netPayoutTon,
      `GramPvP Withdrawal #${withdrawalId}`
    );

    // 3. Mark withdrawal status as paid/completed in DB
    const { error: updateErr } = await supabase
      .from('withdrawals')
      .update({ status: 'paid' })
      .eq('id', withdrawalId);

    if (updateErr) {
      console.error('[HotWallet] Error updating withdrawal record status:', updateErr);
    }

    // 4. Sync user transaction history status from 'Pending' to 'Completed'
    const { data: userRec } = await supabase
      .from('users')
      .select('photo_url')
      .eq('uid', userAddress)
      .single();

    if (userRec) {
      let meta: any = {};
      if (userRec.photo_url && userRec.photo_url.startsWith('{')) {
        try { meta = JSON.parse(userRec.photo_url); } catch (e) {}
      }

      const existingTxs = meta.transactions || [];
      let updated = false;
      const newTxs = existingTxs.map((tx: any) => {
        const lowerT = (tx.type || '').toLowerCase();
        const lowerS = (tx.status || '').toLowerCase();
        if (!updated && (lowerT.includes('withdraw') || lowerT.includes('برداشت')) && lowerS === 'pending') {
          updated = true;
          return {
            ...tx,
            status: 'Completed'
          };
        }
        return tx;
      });

      meta.transactions = newTxs;
      await supabase
        .from('users')
        .update({ photo_url: JSON.stringify(meta) })
        .eq('uid', userAddress);
    }

    // 5. Telegram Notification
    if (botInstance && telegramChatId) {
      const msg = `⚡ *Automatic Withdrawal Completed!* ⚡\n\n` +
                  `*ID:* #${withdrawalId}\n` +
                  `*Address:* \`${userAddress}\`\n` +
                  `*Amount Paid:* *${netPayoutTon.toFixed(3)} TON*\n` +
                  `*Status:* ✅ Instant On-Chain Payout Delivered`;
      botInstance.sendMessage(telegramChatId, msg, { parse_mode: 'Markdown' }).catch(() => {});
    }

    return {
      ok: true,
      message: `Automatic payout of ${netPayoutTon} TON completed successfully!`
    };

  } catch (err: any) {
    console.error(`[HotWallet] Automatic withdrawal error for #${withdrawalId}:`, err);

    // Revert status to pending so admin can manually retry or inspect
    await supabase
      .from('withdrawals')
      .update({ status: 'pending' })
      .eq('id', withdrawalId);

    if (botInstance && telegramChatId) {
      const errorMsg = `⚠️ *Automatic Withdrawal Failed* ⚠️\n\n` +
                       `*ID:* #${withdrawalId}\n` +
                       `*Address:* \`${userAddress}\`\n` +
                       `*Amount:* ${netPayoutTon.toFixed(3)} TON\n` +
                       `*Reason:* \`${err?.message || 'Unknown blockchain RPC error'}\`\n\n` +
                       `*Action:* Request reverted to Pending for manual admin review.`;
      botInstance.sendMessage(telegramChatId, errorMsg, { parse_mode: 'Markdown' }).catch(() => {});
    }

    return {
      ok: false,
      error: err?.message || 'Blockchain transaction failed',
      message: 'Automatic payout failed, reverted to pending for admin approval'
    };
  }
}
