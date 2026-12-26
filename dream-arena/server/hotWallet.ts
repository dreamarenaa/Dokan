import { toncenterAdapter } from './toncenterTransport.js';
import { assertLegacyTestnetSigner } from './arenaNetwork.js';
import { TonClient, WalletContractV4, WalletContractV5R1, internal, toNano } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const CONFIG_PATH = path.join(process.cwd(), 'system_config.json');

function loadNonSecretConfig(): Record<string, any> {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const content = fs.readFileSync(CONFIG_PATH, 'utf-8');
      return JSON.parse(content);
    }
  } catch (e) {
    console.error('[HotWallet] Failed to load non-secret config:', e);
  }
  return {};
}

function saveNonSecretConfig(updatedFields: Record<string, any>) {
  try {
    const existing = loadNonSecretConfig();
    // Explicitly strip any legacy plaintext secrets from disk on every save
    const {
      hotWalletMnemonic: _drop1,
      hotWalletApiKey: _drop2,
      ...cleanExisting
    } = existing;
    const {
      hotWalletMnemonic: _drop3,
      hotWalletApiKey: _drop4,
      ...cleanUpdates
    } = updatedFields;
    const merged = { ...cleanExisting, ...cleanUpdates };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (e) {
    console.error('[HotWallet] Failed to save non-secret config:', e);
  }
}

export interface HotWalletConfig {
  mnemonic: string | null;
  autoEnabled: boolean;
  emergencyPaused: boolean;
  maxAutoLimit: number;
  rpcUrl: string;
  apiKey: string;
  walletVersion: 'w5' | 'v4';
}

export interface HotWalletStatus {
  isConfigured: boolean;
  autoEnabled: boolean;
  emergencyPaused: boolean;
  walletAddress: string | null;
  balanceTon: number | null;
  maxAutoLimit: number;
  walletVersion: string;
  hasApiKey: boolean;
  hasMnemonic: boolean;
}

// Global Mutex Queue for Hot Wallet transfers to prevent seqno race conditions on TON
let transferQueuePromise: Promise<any> = Promise.resolve();

let runtimeMaxAutoLimit: number | null = null;
let runtimeAutoEnabled: boolean | null = null;
let runtimeEmergencyPaused: boolean = false;
// In-memory only: NEVER persisted to disk and NEVER returned to clients
let runtimeMnemonic: string | null = null;
let runtimeWalletVersion: 'w5' | 'v4' | null = null;
let runtimeApiKey: string | null = null;

export function setEmergencyPaused(paused: boolean) {
  runtimeEmergencyPaused = paused;
  saveNonSecretConfig({ emergencyPaused: paused });
}

export function isEmergencyPaused(): boolean {
  const fileConfig = loadNonSecretConfig();
  return runtimeEmergencyPaused || Boolean(fileConfig.emergencyPaused);
}

export function updateHotWalletRuntimeConfig(
  newMaxLimit?: number,
  newAutoEnabled?: boolean,
  newMnemonic?: string,
  newVersion?: 'w5' | 'v4',
  newApiKey?: string
) {
  const updatesToPersist: Record<string, any> = {};

  if (typeof newMaxLimit === 'number' && !isNaN(newMaxLimit) && newMaxLimit >= 0) {
    runtimeMaxAutoLimit = newMaxLimit;
    updatesToPersist.hotWalletMaxAutoLimit = newMaxLimit;
  }
  if (typeof newAutoEnabled === 'boolean') {
    runtimeAutoEnabled = newAutoEnabled;
    updatesToPersist.hotWalletAutoEnabled = newAutoEnabled;
  }
  if (typeof newMnemonic === 'string' && newMnemonic.trim().length > 0) {
    // Keep strictly in process RAM only — never write seed phrases to disk
    const cleaned = newMnemonic.replace(/["']/g, '').replace(/,/g, ' ').replace(/[\r\n]+/g, ' ').trim();
    runtimeMnemonic = cleaned;
  }
  if (newVersion === 'w5' || newVersion === 'v4') {
    runtimeWalletVersion = newVersion;
    updatesToPersist.hotWalletVersion = newVersion;
  }
  if (typeof newApiKey === 'string' && newApiKey.trim().length > 0) {
    // Keep strictly in process RAM only — prefer process.env
    runtimeApiKey = newApiKey.trim();
  }

  if (Object.keys(updatesToPersist).length > 0) {
    saveNonSecretConfig(updatesToPersist);
  }

  clientInstance = null;
}

export function getHotWalletConfig(): HotWalletConfig {
  const fileConfig = loadNonSecretConfig();

  const envMnemonic =
    process.env.HOT_WALLET_MNEMONIC || process.env.TON_HOT_WALLET_MNEMONIC || '';
  const cleanedEnvMnemonic =
    envMnemonic.replace(/["']/g, '').replace(/,/g, ' ').replace(/[\r\n]+/g, ' ').trim() || null;
  const mnemonic = runtimeMnemonic || cleanedEnvMnemonic;

  const emergencyPaused = isEmergencyPaused();
  const envAutoEnabled =
    fileConfig.hotWalletAutoEnabled !== undefined
      ? Boolean(fileConfig.hotWalletAutoEnabled)
      : process.env.AUTO_WITHDRAW_ENABLED === 'true' && !!mnemonic;
  const envMaxLimit =
    fileConfig.hotWalletMaxAutoLimit !== undefined
      ? Number(fileConfig.hotWalletMaxAutoLimit)
      : parseFloat(process.env.AUTO_WITHDRAW_MAX_LIMIT || '100') || 100;

  const autoEnabled = runtimeAutoEnabled !== null ? runtimeAutoEnabled : envAutoEnabled;
  const maxAutoLimit = runtimeMaxAutoLimit !== null ? runtimeMaxAutoLimit : envMaxLimit;

  const envApiKey =
    process.env.WITHDRAW_TONCENTER_API_KEY ||
    process.env.TONCENTER_API_KEY ||
    '';
  const apiKey = runtimeApiKey || envApiKey;
  const rpcUrl = process.env.TON_RPC_URL || 'https://toncenter.com/api/v2/jsonRPC';

  const rawVer = String(fileConfig.hotWalletVersion || process.env.HOT_WALLET_VERSION || 'w5')
    .toLowerCase()
    .trim();
  const envWalletVersion: 'w5' | 'v4' = rawVer === 'v4' || rawVer === 'v4r2' ? 'v4' : 'w5';
  const walletVersion = runtimeWalletVersion || envWalletVersion;

  return {
    mnemonic,
    autoEnabled,
    emergencyPaused,
    maxAutoLimit,
    rpcUrl,
    apiKey,
    walletVersion,
  };
}

let clientInstance: TonClient | null = null;

function getTonClient(): TonClient {
  if (!clientInstance) {
    const config = getHotWalletConfig();
    clientInstance = new TonClient({
      endpoint: config.rpcUrl,
      httpAdapter: toncenterAdapter,
    });
  }
  return clientInstance;
}

function createWalletContract(publicKey: Buffer, version: 'w5' | 'v4'): any {
  if (version === 'v4') {
    return WalletContractV4.create({
      publicKey,
      workchain: 0,
    });
  }
  return WalletContractV5R1.create({
    publicKey,
    workchain: 0,
  });
}

export async function getHotWalletStatus(): Promise<HotWalletStatus> {
  const config = getHotWalletConfig();
  if (!config.mnemonic) {
    return {
      isConfigured: false,
      autoEnabled: false,
      emergencyPaused: config.emergencyPaused,
      walletAddress: null,
      balanceTon: null,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion.toUpperCase(),
      hasApiKey: Boolean(config.apiKey),
      hasMnemonic: false,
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
    const addressStr = wallet.address.toString({ bounceable: false, urlSafe: true });

    let balanceTon = 0;
    try {
      const balanceNano = await contract.getBalance();
      balanceTon = Number(balanceNano) / 1e9;
    } catch {
      balanceTon = 0;
    }

    return {
      isConfigured: true,
      autoEnabled: config.autoEnabled && !config.emergencyPaused,
      emergencyPaused: config.emergencyPaused,
      walletAddress: addressStr,
      balanceTon,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion === 'w5' ? 'W5 (V5R1)' : 'V4R2',
      hasApiKey: Boolean(config.apiKey),
      hasMnemonic: true,
    };
  } catch (err: any) {
    console.error('[HotWallet] Error building status:', err?.message || err);
    return {
      isConfigured: false,
      autoEnabled: false,
      emergencyPaused: config.emergencyPaused,
      walletAddress: null,
      balanceTon: null,
      maxAutoLimit: config.maxAutoLimit,
      walletVersion: config.walletVersion.toUpperCase(),
      hasApiKey: Boolean(config.apiKey),
      hasMnemonic: true,
    };
  }
}

export async function executeHotWalletTransfer(
  recipientAddress: string,
  amountTon: number,
  comment: string
): Promise<{ ok: boolean; txHash?: string; message?: string }> {
  const currentTask = transferQueuePromise.then(async () => {
    const config = getHotWalletConfig();
    assertLegacyTestnetSigner(process.env, config.rpcUrl);
    if (config.emergencyPaused) {
      throw new Error('Emergency kill switch is active. Automatic payouts are paused.');
    }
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

    // Require at least 1.0 TON gas reserve for network safety
    const balanceNano = await contract.getBalance();
    const balanceTon = Number(balanceNano) / 1e9;
    const gasReserveTon = 1.0;

    if (balanceTon < amountTon + gasReserveTon) {
      throw new Error(
        `Insufficient hot wallet balance: ${balanceTon.toFixed(3)} TON available, needed ${(amountTon + gasReserveTon).toFixed(3)} TON (includes 1 TON gas reserve)`
      );
    }

    const seqno = await contract.getSeqno();

    const transferMsg = internal({
      to: recipientAddress,
      value: toNano(amountTon.toFixed(9)),
      bounce: false,
      body: comment,
    });

    await contract.sendTransfer({
      secretKey: keyPair.secretKey,
      seqno,
      messages: [transferMsg],
    });

    let currentSeqno = seqno;
    const startTime = Date.now();
    while (Date.now() - startTime < 30000) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      try {
        currentSeqno = await contract.getSeqno();
        if (currentSeqno > seqno) break;
      } catch {
        // Transient RPC read error, retry
      }
    }

    if (currentSeqno === seqno) {
      console.warn(`[HotWallet] Transfer broadcasted; seqno confirmation still pending (${seqno}).`);
    }

    return {
      ok: true,
      message: `Successfully broadcasted transfer of ${amountTon} TON to ${recipientAddress}`,
    };
  });

  transferQueuePromise = currentTask.catch((err) => {
    console.error('[HotWallet Queue] Task error:', err?.message || err);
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

  if (config.emergencyPaused) {
    return {
      ok: false,
      message: 'Emergency pause is active. Withdrawal stays in pending queue for manual admin review.',
    };
  }

  if (!config.mnemonic || !config.autoEnabled) {
    return {
      ok: false,
      message: 'Automatic withdrawals not enabled or mnemonic not configured. Staying in pending queue for admin review.',
    };
  }

  if (netPayoutTon > config.maxAutoLimit) {
    return {
      ok: false,
      message: `Amount (${netPayoutTon} Gram) exceeds automatic withdrawal limit (${config.maxAutoLimit} Gram). Flagged for admin review.`,
    };
  }

  try {
    await supabase.from('withdrawals').update({ status: 'processing' }).eq('id', withdrawalId);

    await executeHotWalletTransfer(
      userAddress,
      netPayoutTon,
      `DreamArena Withdrawal #${withdrawalId}`
    );

    const { error: updateErr } = await supabase
      .from('withdrawals')
      .update({ status: 'paid' })
      .eq('id', withdrawalId);

    if (updateErr) {
      console.error('[HotWallet] Error updating withdrawal record status:', updateErr);
    }

    const { data: userRec } = await supabase
      .from('users')
      .select('photo_url')
      .eq('uid', userAddress)
      .single();

    if (userRec) {
      let meta: any = {};
      if (userRec.photo_url && userRec.photo_url.startsWith('{')) {
        try {
          meta = JSON.parse(userRec.photo_url);
        } catch {}
      }

      const existingTxs = meta.transactions || [];
      let updated = false;
      const newTxs = existingTxs.map((tx: any) => {
        const lowerT = (tx.type || '').toLowerCase();
        const lowerS = (tx.status || '').toLowerCase();
        if (!updated && lowerT.includes('withdraw') && lowerS === 'pending') {
          updated = true;
          return { ...tx, status: 'Completed' };
        }
        return tx;
      });

      meta.transactions = newTxs;
      await supabase
        .from('users')
        .update({ photo_url: JSON.stringify(meta) })
        .eq('uid', userAddress);
    }

    if (botInstance && telegramChatId) {
      const msg =
        `Automatic Withdrawal Completed\n\n` +
        `ID: #${withdrawalId}\n` +
        `Amount Paid: ${netPayoutTon.toFixed(3)} Gram\n` +
        `Status: On-Chain Payout Delivered`;
      botInstance.sendMessage(telegramChatId, msg).catch(() => {});
    }

    return {
      ok: true,
      message: `Automatic payout of ${netPayoutTon} Gram completed successfully!`,
    };
  } catch (err: any) {
    console.error(`[HotWallet] Automatic withdrawal error for #${withdrawalId}:`, err);

    await supabase.from('withdrawals').update({ status: 'pending' }).eq('id', withdrawalId);

    if (botInstance && telegramChatId) {
      const errorMsg =
        `Automatic Withdrawal Failed\n\n` +
        `ID: #${withdrawalId}\n` +
        `Amount: ${netPayoutTon.toFixed(3)} Gram\n` +
        `Action: Reverted to Pending for manual admin review.`;
      botInstance.sendMessage(telegramChatId, errorMsg).catch(() => {});
    }

    return {
      ok: false,
      error: err?.message || 'Blockchain transaction failed',
      message: 'Automatic payout failed, reverted to pending for admin approval',
    };
  }
}
