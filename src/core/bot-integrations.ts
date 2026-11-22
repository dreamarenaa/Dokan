import { pool } from '../db/db.js';
import { decryptSecret, encryptSecret } from './security.js';

export type BotChannel = 'TELEGRAM' | 'BALE';

const TELEGRAM_BASE = 'https://api.telegram.org';
const BALE_BASE = (process.env.BALE_API_BASE_URL || 'https://tapi.bale.ai').replace(/\/$/, '');

function endpoint(channel: BotChannel, token: string, method: string) {
  const base = channel === 'TELEGRAM' ? TELEGRAM_BASE : BALE_BASE;
  return `${base}/bot${token}/${method}`;
}

async function callBotApi(channel: BotChannel, token: string, method: string, body?: Record<string, unknown>) {
  const response = await fetch(endpoint(channel, token, method), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const data: any = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(`${channel}_BOT_API_ERROR`);
  return data.result;
}

export async function validateBotToken(channel: BotChannel, token: string) {
  if (!token || token.length < 12) throw new Error('INVALID_BOT_TOKEN');
  const bot = await callBotApi(channel, token, 'getMe');
  return { id: String(bot.id), username: bot.username ? String(bot.username) : null, firstName: bot.first_name ? String(bot.first_name) : null };
}

export async function upsertBotIntegration(storeId: number, channel: BotChannel, token: string) {
  const identity = await validateBotToken(channel, token);
  const duplicate = await pool.query(
    `SELECT id,store_id FROM bot_integrations WHERE channel=$1 AND bot_username=$2 AND store_id<>$3 LIMIT 1`,
    [channel, identity.username, storeId],
  );
  if (identity.username && duplicate.rowCount) throw new Error('BOT_ALREADY_CONNECTED');
  const q = await pool.query(
    `INSERT INTO bot_integrations(store_id,channel,token_ciphertext,bot_username,is_active,updated_at)
     VALUES($1,$2,$3,$4,true,NOW())
     ON CONFLICT(store_id,channel) DO UPDATE SET token_ciphertext=EXCLUDED.token_ciphertext,bot_username=EXCLUDED.bot_username,is_active=true,updated_at=NOW()
     RETURNING id,store_id,channel,bot_username,is_active,created_at,updated_at`,
    [storeId, channel, encryptSecret(token), identity.username],
  );
  return { ...q.rows[0], bot: identity };
}

export async function listBotIntegrations(storeId: number) {
  const q = await pool.query(`SELECT id,channel,bot_username,is_active,created_at,updated_at FROM bot_integrations WHERE store_id=$1 ORDER BY channel`, [storeId]);
  return q.rows;
}

export async function disconnectBotIntegration(storeId: number, channel: BotChannel) {
  const q = await pool.query(`UPDATE bot_integrations SET is_active=false,updated_at=NOW() WHERE store_id=$1 AND channel=$2 RETURNING id,channel,bot_username,is_active`, [storeId, channel]);
  return q.rows[0] || null;
}

export async function getActiveBotIntegrations() {
  const q = await pool.query(`SELECT id,store_id,channel,token_ciphertext,bot_username FROM bot_integrations WHERE is_active=true ORDER BY id`);
  return q.rows.map((r:any) => ({ ...r, token: decryptSecret(r.token_ciphertext), token_ciphertext: undefined }));
}

export async function sendChannelMessage(channel: BotChannel, token: string, chatId: string | number, text: string, replyMarkup?: unknown) {
  return callBotApi(channel, token, 'sendMessage', { chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
}
