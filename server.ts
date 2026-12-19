import { verifyAdminKey } from './src/core/security.js';
import { createLocalMediaStorage } from './src/core/media-storage.js';
import http from "node:http";
import { assertOrderSubmissionAllowed } from './src/core/order-spam-guard.js';
import https from "node:https";
import fs from "node:fs";
import { createSellerRouter } from './src/api/seller.js';
import { createStorefrontRouter } from './src/api/storefront.js';
import { createAdminRouter } from './src/api/admin.js';
import { createAffiliateRouter } from './src/api/affiliate.js';
import express from "express";
import crypto from "node:crypto";
import path from "path";
import { createServer as createViteServer } from "vite";
import TelegramBot from "node-telegram-bot-api";
import { pool, runMigrations } from "./src/db/db.js";
import { syncCustomBotRuntimes, stopCustomBotRuntimes } from './src/channels-runtime.js';

const app = express();
app.disable('x-powered-by');
app.use((req,res,next)=>{
  res.set({
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'X-Frame-Options':'SAMEORIGIN',
    'Content-Security-Policy':"frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    'Permissions-Policy':'camera=(), microphone=()',
  });
  // Default-deny caching for APIs, HTML and private data. Public product media
  // is opted in explicitly by its static mount or image endpoint.
  if (!req.path.startsWith('/media/products/')) {
    res.set('Cache-Control', 'no-store, max-age=0');
  }
  next();
});
if(process.env.NODE_ENV==='production'){
  app.use(/^\/(?:demo(?:\/|$)|(?:reviews|questions|checkout|cart)-preview(?:\/|$))/,(_req,res)=>res.sendStatus(404));
}
app.get("/chooneh.svg", (_req, res) => res.redirect(301, "/dokan.svg"));
let databaseReady = false;
const PORT = Number(process.env.PORT || 3000);
const productMediaStorage=createLocalMediaStorage('product-images','/media/products');
const PRODUCT_IMAGE_DIR=productMediaStorage.root!;
fs.mkdirSync(PRODUCT_IMAGE_DIR,{recursive:true});
app.use('/media/products',express.static(PRODUCT_IMAGE_DIR,{
  fallthrough:false,
  maxAge:0,
  setHeaders:(res)=>res.setHeader('Cache-Control','no-store')
}));

app.use('/api/storefront/orders',express.json({limit:'8mb'}));
app.use(express.json({ limit: '25mb' }));

// Database migrations and bot runtimes are bootstrapped after routes are registered.

// Telegram Bot Configuration (SellerBot & OrderBot)
const SELLER_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const ORDER_TOKEN = process.env.TELEGRAM_ORDER_BOT_TOKEN || "";

const SELLER_BOT_USERNAME_ENV = process.env.TELEGRAM_BOT_USERNAME || process.env.BOT_USERNAME || "@SocialCommercerobot";
const sellerBotHandle = SELLER_BOT_USERNAME_ENV.startsWith('@') ? SELLER_BOT_USERNAME_ENV.substring(1) : SELLER_BOT_USERNAME_ENV;
const SELLER_BOT_USERNAME = SELLER_BOT_USERNAME_ENV.startsWith('@') ? SELLER_BOT_USERNAME_ENV : `@${SELLER_BOT_USERNAME_ENV}`;

const ORDER_BOT_USERNAME_ENV = process.env.TELEGRAM_ORDER_BOT_USERNAME || process.env.ORDER_BOT_USERNAME || "";
const orderBotHandle = ORDER_BOT_USERNAME_ENV.startsWith('@') ? ORDER_BOT_USERNAME_ENV.substring(1) : ORDER_BOT_USERNAME_ENV;
const ORDER_BOT_USERNAME = ORDER_BOT_USERNAME_ENV.startsWith('@') ? ORDER_BOT_USERNAME_ENV : (ORDER_BOT_USERNAME_ENV ? `@${ORDER_BOT_USERNAME_ENV}` : "");

let sellerBot: TelegramBot | null = null;
let orderBot: TelegramBot | null = null;
let isSellerPolling = false;
let isOrderPolling = false;

const bot = {
  sendMessage: (...args: any[]) => (sellerBot as any)?.sendMessage(...args),
  sendPhoto: (...args: any[]) => (sellerBot as any)?.sendPhoto(...args),
  sendMediaGroup: (...args: any[]) => (sellerBot as any)?.sendMediaGroup(...args),
  deleteMessage: (...args: any[]) => (sellerBot as any)?.deleteMessage(...args),
  answerCallbackQuery: (...args: any[]) => (sellerBot as any)?.answerCallbackQuery(...args),
};


type UserStep = string;

interface UserState {
  step: UserStep;
  storeName?: string;
  storeId?: number;
  productId?: number;
  publicId?: string;
  purchaseQuantity?: number;
  productName?: string;
  productTag?: string;
  productPurchasePrice?: number;
  productSalePrice?: number;
  productDescription?: string | null;
  productStock?: number;
  productPhotoFileId?: string | null;
  productPhotoFileUniqueId?: string | null;
  productImages?: Array<{ fileId: string; fileUniqueId: string }>;
  productShippingReturnTarget?: 'PRODUCT_CREATION' | 'PRODUCT_PREVIEW';
  productShippingMode?: 'ALL_ACTIVE' | 'SELECTED';
  productShippingMethodIds?: number[];
  previewMessageIds?: number[];
  productMessageIds?: number[];
  shippingMethodName?: string;
  shippingMethodPrice?: number;
  shippingMethodDeliveryTime?: string;
  selectedShippingMethodId?: number;
  shippingMethodOptions?: Array<{ id: number; name: string }>;
  selectedShippingMethodIds?: number[];
  activeShippingMethods?: Array<{ id: number; name: string }>;
  lastRemovedShippingMethodId?: number | null;
  returnToProductCreation?: boolean;
  returnContext?: string;
  isPublishing?: boolean;
  productPublished?: boolean;
  productDraft?: Partial<UserState>;
  shippingDraft?: {
    shippingMethodName?: string;
    shippingMethodPrice?: number;
    shippingMethodDeliveryTime?: string;
  };
  cartId?: number;
  cartManagementItems?: any[];
  selectedCartItemId?: number;
  cartDeleteItems?: any[];
  selectedDeleteCartItemId?: number;
  selectedDeleteProductName?: string;
  selectedCartItemName?: string;
  selectedCartItemTag?: string;
  selectedCartItemQty?: number;
  selectedCartItemProductId?: number;
  customerAddressesList?: any[];
  customerStoresList?: any[];
  profileDraft?: {
    fullName?: string;
    full_name?: string;
    mobile?: string;
    birthday?: string;
    birthday_day?: number;
    birthday_month?: number;
    birthday_year?: number;
  };
  addressDraft?: {
    entryContext?: string;
    title?: string;
    recipientName?: string;
    mobile?: string;
    province?: string;
    city?: string;
    postalAddress?: string;
    postalCode?: string;
  };
  selectedAddressId?: number;
  currentCartQty?: number;
  orderId?: number;
  selectedVariantId?: number;
  optionSelections?: Record<string, number>;
  optionStepIndex?: number;
  productOptions?: Array<{ id:number; name:string; values:Array<{id:number;value:string}> }>;
}


const botStateWriteQueue=new Set<Promise<unknown>>();
const legacyStatePrefix=(namespace:string)=>`dokan:bot-state:${namespace}:`;
function queueBotStateWrite(promise:Promise<unknown>){
  botStateWriteQueue.add(promise);
  void promise.finally(()=>botStateWriteQueue.delete(promise));
}
class DurableUserStateMap extends Map<number|string,UserState>{
  constructor(private namespace:string){super()}
  set(key:number|string,value:UserState){
    super.set(key,value);
    if(databaseReady){
      const dbKey=legacyStatePrefix(this.namespace)+String(key);
      const pending=pool.query(`INSERT INTO bot_conversation_state(session_key,state,updated_at,expires_at)
        VALUES($1,$2::jsonb,NOW(),NOW()+INTERVAL '30 days')
        ON CONFLICT(session_key) DO UPDATE SET state=EXCLUDED.state,updated_at=NOW(),expires_at=EXCLUDED.expires_at`,
        [dbKey,JSON.stringify(value)]).catch(error=>console.error('[BOT-STATE] persist failed',error?.code||error?.name));
      queueBotStateWrite(pending);
    }
    return this;
  }
  delete(key:number|string){
    const removed=super.delete(key);
    if(databaseReady){
      const pending=pool.query('DELETE FROM bot_conversation_state WHERE session_key=$1',[legacyStatePrefix(this.namespace)+String(key)])
        .catch(error=>console.error('[BOT-STATE] delete failed',error?.code||error?.name));
      queueBotStateWrite(pending);
    }
    return removed;
  }
  restore(key:number|string,value:UserState){super.set(key,value)}
}
const sellerStates=new DurableUserStateMap('legacy-seller');
const orderStates=new DurableUserStateMap('legacy-order');
const userStates=new DurableUserStateMap('legacy-user');
async function restoreLegacyBotStates(){
  await pool.query('DELETE FROM bot_conversation_state WHERE expires_at<=NOW()');
  for(const [namespace,target] of [['legacy-seller',sellerStates],['legacy-order',orderStates],['legacy-user',userStates]] as const){
    const prefix=legacyStatePrefix(namespace);
    const rows=await pool.query('SELECT session_key,state FROM bot_conversation_state WHERE session_key LIKE $1 AND expires_at>NOW()',[prefix+'%']);
    for(const row of rows.rows){
      const raw=String(row.session_key).slice(prefix.length);
      const key=/^-?\d+$/.test(raw)?Number(raw):raw;
      target.restore(key,row.state as UserState);
    }
  }
}
async function flushBotStateWrites(){
  while(botStateWriteQueue.size)await Promise.allSettled([...botStateWriteQueue]);
}

const interactionLogs: Array<{
  id: string;
  timestamp: string;
  type: 'incoming' | 'outgoing' | 'system';
  user?: string;
  text: string;
}> = [];

function addLog(type: 'incoming' | 'outgoing' | 'system', text: string, user?: string) {
  interactionLogs.unshift({
    id: Math.random().toString(36).substring(2, 9),
    timestamp: new Date().toLocaleTimeString(),
    type,
    user,
    text
  });
  if (interactionLogs.length > 100) interactionLogs.pop();
}

function normalizeAndValidatePrice(input: string, allowZero = true, example = '350000'): { valid: boolean; value?: number; error?: string } {
  const defaultError = joinParagraphs('⚠️ قیمت معتبر نیست.', 'لطفاً مبلغ را به تومان و فقط به‌صورت عدد وارد کنید.', `مثال: ${example}`);
  if (!input || typeof input !== 'string') {
    return { valid: false, error: defaultError };
  }

  let cleaned = input.trim();
  if (cleaned === '') {
    return { valid: false, error: defaultError };
  }

  // Convert Persian and Arabic digits to English digits
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replace(new RegExp(persianDigits[i], 'g'), i.toString());
    cleaned = cleaned.replace(new RegExp(arabicDigits[i], 'g'), i.toString());
  }

  // Remove commas (English comma ',' and Persian/Arabic comma '،') and spaces
  cleaned = cleaned.replace(/[,،\s]/g, '');

  // Must be a valid integer (digits only)
  if (!/^\d+$/.test(cleaned)) {
    return { valid: false, error: defaultError };
  }

  const num = parseInt(cleaned, 10);
  if (isNaN(num)) {
    return { valid: false, error: defaultError };
  }

  if (num < 0) {
    return { 
      valid: false, 
      error: joinParagraphs('⚠️ قیمت نمی‌تواند منفی باشد.', 'لطفاً مبلغ را به تومان وارد کنید.') 
    };
  }

  if (!allowZero && num === 0) {
    return { 
      valid: false, 
      error: joinParagraphs('⚠️ قیمت فروش باید بزرگ‌تر از صفر باشد.', 'لطفاً مبلغ را به تومان وارد کنید.', `مثال: ${example}`) 
    };
  }

  if (num > Number.MAX_SAFE_INTEGER) {
    return { 
      valid: false, 
      error: '⚠️ مبلغ وارد شده بسیار بزرگ است.' 
    };
  }

  return { valid: true, value: num };
}

function normalizeAndValidateStock(input: string): { valid: boolean; value?: number; error?: string } {
  const defaultError = joinParagraphs('⚠️ موجودی معتبر نیست.', 'لطفاً تعداد موجودی را فقط به‌صورت عدد صحیح وارد کنید.', 'مثال: ۲۵');
  if (!input || typeof input !== 'string') {
    return { valid: false, error: defaultError };
  }

  let cleaned = input.trim();
  if (cleaned === '') {
    return { valid: false, error: defaultError };
  }

  // Convert Persian and Arabic digits to English digits
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replace(new RegExp(persianDigits[i], 'g'), i.toString());
    cleaned = cleaned.replace(new RegExp(arabicDigits[i], 'g'), i.toString());
  }

  // Remove commas and spaces
  cleaned = cleaned.replace(/[,،\s]/g, '');

  if (!/^\d+$/.test(cleaned)) {
    return { valid: false, error: defaultError };
  }

  const num = parseInt(cleaned, 10);
  if (isNaN(num)) {
    return { valid: false, error: defaultError };
  }

  if (num < 0) {
    return { valid: false, error: '⚠️ موجودی نمی‌تواند منفی باشد.' };
  }

  if (num > 1000000000) {
    return { valid: false, error: '⚠️ موجودی نمی‌تواند بیشتر از ۱,۰۰۰,۰۰۰,۰۰۰ باشد.' };
  }

  return { valid: true, value: num };
}

// Seller Main Menu Keyboard (Reply Keyboard, 2-column layout)
const sellerMenuKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ ساخت محصول' }, { text: '📦 سفارش‌ها' }],
      [{ text: '💳 اطلاعات پرداخت' }, { text: '🚚 روش‌های ارسال' }],
      [{ text: '🎁 باشگاه مشتریان' }, { text: '📊 داشبورد مدیریتی' }],
      [{ text: '✏️ اطلاعات فروشگاه' }, { text: '❓ سوالات متداول' }]
    ],
    resize_keyboard: true
  }
};

// Canonical Cart Reply Keyboard
// Helper for product title formatting ({productName} {productTag} with exactly one space)
function formatProductTitle(name: string, tag?: string): string {
  const cName = (name || '').trim();
  const cTag = (tag || '').trim();
  return cTag ? `${cName} ${cTag}` : cName;
}

const cartReplyKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '💳 ادامه خرید' }, { text: '⚙️ مدیریت سبد خرید' }],
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

const emptyCartKeyboard = {
  reply_markup: {
    remove_keyboard: true as const
  }
};

// Shipping Methods Keyboards
const shippingMethodsEmptyKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ افزودن روش ارسال' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodsWithManagementKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ افزودن روش ارسال' }, { text: '⚙️ مدیریت روش‌های ارسال' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodsEmptyProductPublishKeyboard = shippingMethodsEmptyKeyboard;

const shippingMethodsWithManagementProductPublishKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ افزودن روش ارسال' }, { text: '⚙️ مدیریت روش‌های ارسال' }],
      [{ text: '✅ ادامه انتشار محصول' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};




const shippingMethodEditMenuKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '📝 نام روش ارسال' }, { text: '💰 هزینه ارسال' }],
      [{ text: '⏱ زمان تحویل' }],
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodEditFieldKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodDeleteConfirmKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✅ بله، حذف شود' }],
      [{ text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodActiveDetailKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✏️ ویرایش' }, { text: '🗑 حذف' }],
      [{ text: '⏸ غیرفعال کردن' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodInactiveDetailKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✏️ ویرایش' }, { text: '🗑 حذف' }],
      [{ text: '▶️ فعال کردن' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const shippingMethodDisableConfirmKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✅ بله، غیرفعال شود' }],
      [{ text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

function getShippingMethodsManagementKeyboard(methods: Array<{ id: number; name: string }>) {
  const rows: Array<Array<{ text: string }>> = [];
  methods.forEach(m => {
    rows.push([{ text: `📦 ${m.name}` }]);
  });
  rows.push([{ text: '🔙 بازگشت' }]);
  return {
    reply_markup: {
      keyboard: rows,
      resize_keyboard: true
    }
  };
}

// Product Start Keyboard (Cancel only for first step)
const productStartKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

// Product Creation Keyboard (Back and Cancel options)
const productCreationKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

// Product Description Keyboard (Skip, Back and Cancel options)
const productDescriptionKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '⏭️ رد کردن' }],
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

// Product Photo Zero Images Keyboard (Skip, Back, Cancel)
const productPhotoZeroKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '⏭️ رد کردن' }],
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

// Product Photo With Images Keyboard (Continue, Back, Cancel)
const productPhotoWithImagesKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✅ ادامه' }],
      [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

function getProductInputKeyboard(hasValue: boolean, isDescription: boolean = false) {
  const rows: Array<Array<{ text: string }>> = [];
  if (hasValue) {
    rows.push([{ text: '✅ ادامه' }]);
  }
  if (isDescription) {
    rows.push([{ text: '⏭️ رد کردن' }]);
  }
  rows.push([{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]);
  return {
    reply_markup: {
      keyboard: rows,
      resize_keyboard: true
    }
  };
}

function sendProductEditImagesMenu(chatId: number, state: UserState, username?: string) {
  const imgCount = state.productImages?.length || 0;
  const rows: Array<Array<{ text: string }>> = [];
  if (imgCount > 0) {
    rows.push([{ text: '➕ افزودن تصویر' }, { text: '🗑 حذف همه تصاویر' }]);
  } else {
    rows.push([{ text: '➕ افزودن تصویر' }]);
  }
  rows.push([{ text: '🔙 بازگشت' }]);
  rows.push([{ text: '❌ انصراف' }]);

  bot?.sendMessage(
    chatId,
    joinParagraphs('📸 تصاویر محصول', `${imgCount} تصویر ثبت شده است.`),
    {
      reply_markup: {
        keyboard: rows,
        resize_keyboard: true
      }
    }
  );
}

const sellerButtons = [
  '➕ ساخت محصول',
  '📦 سفارش‌ها',
  '💳 اطلاعات پرداخت',
  '🚚 روش‌های ارسال',
  '🎁 باشگاه مشتریان',
  '📊 داشبورد مدیریتی',
  '✏️ اطلاعات فروشگاه',
  '❓ سوالات متداول'
];

// Helper to check stores owned by telegram user with safe error handling
async function getStoresForTelegramUser(telegramId: string): Promise<Array<{ id: number; name: string; slug: string }>> {
  console.log('[STORE_LOOKUP] telegramId:', telegramId);
  try {
    const res = await pool.query(
      `SELECT s.id, s.name, s.slug FROM stores s JOIN users u ON s.owner_id = u.id WHERE u.telegram_id = $1`,
      [telegramId]
    );
    console.log(
      '[STORE_LOOKUP] success:',
      'telegramId=', telegramId,
      'count=', res.rows.length,
      'stores=', res.rows.map(store => ({
        id: store.id,
        slug: store.slug
      }))
    );
    return res.rows as any[];
  } catch (err: any) {
    console.error(
      '[STORE_LOOKUP] ERROR:',
      'telegramId=', telegramId,
      err
    );
    console.error('Error fetching stores for user:', err.message);
    return [];
  }
}

// Helper to fetch shipping methods for a store
async function getShippingMethodsForStore(storeId: number): Promise<Array<{ id: number; name: string; price: number; delivery_time: string; is_active: boolean }>> {
  try {
    const res = await pool.query(
      `SELECT id, name, price, delivery_time, is_active FROM shipping_methods WHERE store_id = $1 ORDER BY created_at ASC, id ASC`,
      [storeId]
    );
    return res.rows as any[];
  } catch (err: any) {
    console.error('Error fetching shipping methods for store:', err.message);
    return [];
  }
}

// Helper to verify shipping method ownership and fetch method details securely
async function verifyShippingOwnership(telegramId: string, storeId: number, methodId: number): Promise<{ valid: boolean; method?: any; store?: any }> {
  try {
    const userStores = await getStoresForTelegramUser(telegramId);
    const store = userStores.find(s => s.id === storeId);
    if (!store) {
      return { valid: false };
    }
    const res = await pool.query(
      `SELECT id, store_id, name, price, delivery_time, is_active FROM shipping_methods WHERE id = $1 AND store_id = $2`,
      [methodId, store.id]
    );
    if (res.rows.length === 0) {
      return { valid: false };
    }
    return { valid: true, method: res.rows[0], store };
  } catch (err: any) {
    console.error('Error verifying shipping ownership:', err.message);
    return { valid: false };
  }
}

// Helper to send shipping method detail view with dynamic active/inactive keyboard
function sendShippingMethodDetail(chatId: number, method: any, username?: string, customHeader?: string) {
  const priceText = method.price === 0 ? 'رایگان' : `${formatNumber(method.price)} تومان`;
  const activeText = method.is_active ? '🟢 وضعیت: فعال' : '🔴 وضعیت: غیرفعال';
  const header = customHeader ? `${customHeader}\n\n` : '';
  const detailMsg = `${header}🚚 ${method.name}\n\n💰 هزینه: ${priceText}\n⏱ زمان تحویل: ${method.delivery_time}\n${activeText}`;
  const kb = method.is_active ? shippingMethodActiveDetailKeyboard : shippingMethodInactiveDetailKeyboard;
  bot?.sendMessage(chatId, detailMsg, kb).then(() => {
    addLog('outgoing', `Displayed details for shipping method ID ${method.id}`, `@${username || 'user'}`);
  }).catch((err) => {
    addLog('system', `Error sending message: ${err.message}`);
  });
}

// Canonical helper to complete product photo step and transition directly to shipping selection without extra success messages
function completeProductPhotoStep(chatId: number, telegramId: string, storeId: number, state: UserState, username?: string) {
  userStates.set(chatId, state);
  sendProductShippingSelection(chatId, telegramId, storeId, state, username);
}

// Helper to send product shipping choice view
async function sendProductShippingChoice(chatId: number, telegramId: string, storeId: number, state: UserState, username?: string) {
  const userStores = await getStoresForTelegramUser(telegramId);
  const store = userStores.find(s => s.id === storeId);
  if (!store) {
    bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
    return;
  }

  const methods = await pool.query(
    `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
    [store.id]
  );
  const activeMethods = methods.rows as Array<{ id: number; name: string; price: number; delivery_time: string }>;

  state.storeId = store.id;
  state.storeName = store.name;
  state.step = 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE';
  userStates.set(chatId, state);

  if (activeMethods.length === 0) {
    const promptMsg = joinParagraphs(
      '🚚 روش ارسالی ثبت نشده',
      'برای ادامه ساخت محصول، حداقل یک روش ارسال فعال ثبت کن.'
    );
    const noMethodsKb = {
      reply_markup: {
        keyboard: [
          [{ text: '➕ ثبت روش ارسال' }],
          [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
        ],
        resize_keyboard: true
      }
    };
    bot?.sendMessage(chatId, promptMsg, noMethodsKb).then(() => {
      addLog('outgoing', `Sent zero active shipping methods view for product creation`, `@${username || 'user'}`);
    }).catch(err => addLog('system', `Error sending message: ${err.message}`));
    return;
  }

  const promptMsg = joinParagraphs(
    '🚚 روش ارسال این محصول',
    'تمام روش‌های فعال فروشگاه برای این محصول قابل استفاده باشند؟'
  );

  const choiceKb = {
    reply_markup: {
      keyboard: [
        [{ text: 'تمام روش‌ها' }, { text: 'انتخاب روش خاص' }],
        [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
      ],
      resize_keyboard: true
    }
  };

  bot?.sendMessage(chatId, promptMsg, choiceKb).then(() => {
    addLog('outgoing', `Sent product shipping choice view`, `@${username || 'user'}`);
  }).catch(err => addLog('system', `Error sending message: ${err.message}`));
}

// Helper to send product shipping selection view
async function sendProductShippingSelection(chatId: number, telegramId: string, storeId: number, state: UserState, username?: string) {
  const userStores = await getStoresForTelegramUser(telegramId);
  const store = userStores.find(s => s.id === storeId);
  if (!store) {
    bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
    return;
  }

  const methods = await pool.query(
    `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
    [store.id]
  );
  const activeMethods = methods.rows as Array<{ id: number; name: string; price: number; delivery_time: string }>;

  state.storeId = store.id;
  state.storeName = store.name;
  state.step = 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION';

  const activeIds = activeMethods.map(m => m.id);
  if (state.productShippingMode === 'SELECTED') {
    if (!state.productShippingMethodIds) {
      state.productShippingMethodIds = [];
    } else {
      state.productShippingMethodIds = state.productShippingMethodIds.filter(id => activeIds.includes(id));
    }
  } else {
    state.productShippingMode = 'SELECTED';
    state.productShippingMethodIds = [];
  }

  userStates.set(chatId, state);

  if (activeMethods.length === 0) {
    const noMethodsMsg = joinParagraphs(
      '🚚 روش ارسال لازم است',
      'برای ثبت این محصول، اول حداقل یک روش ارسال فعال برای فروشگاهت بساز.'
    );
    const kb = {
      reply_markup: {
        keyboard: [
          [{ text: '➕ افزودن روش ارسال' }, { text: '🔙 بازگشت' }],
          [{ text: '❌ انصراف' }]
        ],
        resize_keyboard: true
      }
    };
    bot?.sendMessage(chatId, noMethodsMsg, kb).then(() => {
      addLog('outgoing', `Sent no active shipping methods warning for product creation`, `@${username || 'user'}`);
    }).catch(err => addLog('system', `Error sending message: ${err.message}`));
    return;
  }

  const selectedMethods = activeMethods.filter(m => state.productShippingMethodIds!.includes(m.id));
  const selectedNames = selectedMethods.map(m => m.name).join('، ');
  const summaryText = selectedMethods.length === 0
    ? 'هنوز روشی انتخاب نشده.'
    : `روش‌های انتخاب‌شده:\n${selectedNames}`;

  const promptMsg = joinParagraphs(
    '🚚 روش‌های خاص این محصول',
    summaryText,
    'برای تغییر انتخاب، روی هر روش کلیک کنید تا انتخاب/لغو شود:'
  );

  const rows: Array<Array<{ text: string }>> = [];
  activeMethods.forEach(m => {
    rows.push([{ text: m.name }]);
  });
  rows.push([{ text: '✅ ادامه' }]);
  rows.push([{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]);

  const selectionKb = {
    reply_markup: {
      keyboard: rows,
      resize_keyboard: true
    }
  };

  bot?.sendMessage(chatId, promptMsg, selectionKb).then(() => {
    addLog('outgoing', `Sent product shipping selection view with ${activeMethods.length} active methods`, `@${username || 'user'}`);
  }).catch(err => addLog('system', `Error sending message: ${err.message}`));
}

const productEditMenuKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '📦 نام' }, { text: '🏷️ تگ' }],
      [{ text: '💰 قیمت خرید' }, { text: '💵 قیمت فروش' }],
      [{ text: '📝 توضیحات' }, { text: '📊 موجودی' }],
      [{ text: '📸 عکس' }],
      [{ text: '🔙 بازگشت به پیش‌نمایش' }],
      [{ text: '❌ انصراف' }]
    ],
    resize_keyboard: true
  }
};

function formatNumber(num: number | undefined | null): string {
  if (num === undefined || num === null || isNaN(num)) return '0';
  return num.toLocaleString('en-US');
}

function formatPersianCount(num: number): string {
  return formatNumber(num);
}

function getProductPhotoPrompt(imgCount: number): string {
  if (imgCount === 0) {
    return joinParagraphs(
      '🖼️ تصاویر محصول',
      'تصاویر محصول را ارسال کنید.',
      'حداکثر ۵ تصویر می‌توانید اضافه کنید.'
    );
  } else {
    const countText = formatNumber(imgCount);
    return joinParagraphs(
      '🖼️ تصاویر محصول',
      `${countText} تصویر اضافه شده است.`,
      'تصاویر محصول را ارسال کنید.',
      'حداکثر ۵ تصویر می‌توانید اضافه کنید.'
    );
  }
}

function getProductPhotoKeyboard(imgCount: number) {
  return imgCount === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
}

// Canonical Telegram RTL BiDi paragraph marker helper
function applyTelegramRtl(text: string): string {
  const RLM = '\u200F';
  return text
    .split('\n')
    .map(line => {
      if (!line || line.trim() === '' || line.includes('<a ')) {
        return line;
      }
      return `${RLM}${line}`;
    })
    .join('\n');
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Canonical Customer Product Renderer helper
async function renderCustomerProductView(state: UserState): Promise<string> {
  const salePriceText = `${formatNumber(state.productSalePrice)} تومان`;
  const stockText = `${formatNumber(state.productStock)} عدد`;
  const descText = state.productDescription ? escapeHtml(state.productDescription) : 'ثبت نشده';

  const lines = [
    `📦 نام محصول: ${escapeHtml(state.productName || '')}`,
    '',
    `🏷️ تگ محصول: ${escapeHtml(state.productTag || '')}`,
    '',
    `💵 قیمت: ${salePriceText}`,
    '',
    `📊 موجودی: ${stockText}`,
    '',
    `📝 توضیحات:`,
    '',
    descText
  ];

  return lines.join('\n');
}

function getImageMediaSource(img: any): string | Buffer {
  if (img.image_data) {
    return Buffer.from(img.image_data);
  }
  return img.telegram_file_id;
}

async function getActiveProductByPublicId(publicId: string) {
  try {
    const res = await pool.query(
      `SELECT id, store_id, public_id, name, tag, sale_price, description, stock, shipping_mode, is_active 
       FROM products 
       WHERE public_id = $1 AND is_active = true`,
      [publicId]
    );
    if (res.rows.length === 0) return null;
    const product = res.rows[0];

    const imgRes = await pool.query(
      `SELECT id, telegram_file_id, telegram_file_unique_id, sort_order, image_data 
       FROM product_images 
       WHERE product_id = $1 
       ORDER BY sort_order ASC`,
      [product.id]
    );

    const processedImages = [];
    for (const img of imgRes.rows) {
      let imgData = img.image_data;
      if (!imgData && img.telegram_file_id && sellerBot) {
        try {
          const file = await sellerBot.getFile(img.telegram_file_id);
          if (file && file.file_path) {
            const fileUrl = `https://api.telegram.org/file/bot${SELLER_TOKEN}/${file.file_path}`;
            const resp = await fetch(fileUrl, { signal: AbortSignal.timeout(15_000) });
            if (resp.ok) {
              const arrayBuf = await resp.arrayBuffer();
              imgData = Buffer.from(arrayBuf);
              await pool.query('UPDATE product_images SET image_data = $1 WHERE id = $2', [imgData, img.id]);
            }
          }
        } catch (lazyErr: any) {
          console.error('Error lazy downloading legacy image:', lazyErr.message);
        }
      }
      processedImages.push({
        ...img,
        image_data: imgData
      });
    }

    return {
      ...product,
      images: processedImages
    };
  } catch (err: any) {
    console.error('Error fetching product by public_id:', err);
    return null;
  }
}

function renderPersistedCustomerProductView(product: { public_id?: string; name: string; tag: string; sale_price: number; stock: number; description: string | null }): string {
  const salePriceText = `${formatNumber(product.sale_price)} تومان`;
  const stockText = `${formatNumber(product.stock)} عدد`;
  const descText = product.description ? escapeHtml(product.description) : 'ثبت نشده';

  const lines = [
    `📦 نام محصول: ${escapeHtml(product.name || '')}`,
    '',
    `🏷️ تگ محصول: ${escapeHtml(product.tag || '')}`,
    '',
    `💵 قیمت: ${salePriceText}`,
    '',
    `📊 موجودی: ${stockText}`,
    '',
    `📝 توضیحات:`,
    '',
    descText
  ];

  return lines.join('\n');
}

async function sendCustomerProductView(chatId: number, product: any, extraOptions?: any): Promise<number[]> {
  const sentMessageIds: number[] = [];
  const inStock = product.stock > 0;
  const baseText = renderPersistedCustomerProductView(product);
  const customerViewText = inStock ? baseText : `${baseText}\n\n⚠️ این محصول در حال حاضر ناموجود است.`;
  const formattedText = applyTelegramRtl(customerViewText);
  const images = product.images || [];

  const combinedOptions = {
    parse_mode: 'HTML' as const,
    ...(extraOptions || {})
  };

  try {
    if (images.length === 0) {
      const sent = await orderBot?.sendMessage(chatId, formattedText, combinedOptions);
      if (sent) sentMessageIds.push(sent.message_id);
    } else if (images.length === 1) {
      const img = images[0];
      const mediaSource = getImageMediaSource(img);
      if (formattedText.length <= 1024) {
        const sent = await orderBot?.sendPhoto(chatId, mediaSource, {
          caption: formattedText,
          ...combinedOptions
        });
        if (sent) sentMessageIds.push(sent.message_id);
      } else {
        const sentPhoto = await orderBot?.sendPhoto(chatId, mediaSource);
        if (sentPhoto) sentMessageIds.push(sentPhoto.message_id);
        const sentText = await orderBot?.sendMessage(chatId, formattedText, combinedOptions);
        if (sentText) sentMessageIds.push(sentText.message_id);
      }
    } else {
      const useCaption = formattedText.length <= 1024;
      const mediaGroup = images.slice(0, 5).map((img: any, idx: number) => ({
        type: 'photo' as const,
        media: getImageMediaSource(img),
        ...(idx === 0 && useCaption ? { caption: formattedText } : {})
      }));
      const sentMedia = await orderBot?.sendMediaGroup(chatId, mediaGroup);
      if (sentMedia && Array.isArray(sentMedia)) {
        sentMedia.forEach((m: any) => sentMessageIds.push(m.message_id));
      }
      if (!useCaption) {
        const sentText = await orderBot?.sendMessage(chatId, formattedText, combinedOptions);
        if (sentText) sentMessageIds.push(sentText.message_id);
      }
    }
  } catch (err: any) {
    console.error('Error sending customer product view:', err.message);
    const sentFallback = await orderBot?.sendMessage(chatId, formattedText, combinedOptions);
    if (sentFallback) sentMessageIds.push(sentFallback.message_id);
  }

  if (inStock && product.public_id) {
    const nameEsc = escapeHtml(product.name || '');
    const tagEsc = product.tag ? ` ${escapeHtml(product.tag)}` : '';
    const ctaText = applyTelegramRtl(`${nameEsc}${tagEsc} رو به سبد خرید اضافه کن 🛍️`);
    const ctaKeyboard = {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🛍️ افزودن به سبد خرید 🛍️', callback_data: `buy_${product.public_id}` }
          ]
        ]
      }
    };
    try {
      const sentCta = await orderBot?.sendMessage(chatId, ctaText, { parse_mode: 'HTML', ...ctaKeyboard });
      if (sentCta) sentMessageIds.push(sentCta.message_id);
    } catch (err: any) {
      console.error('Error sending customer CTA message:', err.message);
    }
  }

  return sentMessageIds;
}

// ---------------------------------------------------------------------------
// CUSTOMER PROFILE & ADDRESS HELPERS & JALALI DATES
// ---------------------------------------------------------------------------

async function getCustomerProfileByUserId(userId: number) {
  const res = await pool.query('SELECT full_name, mobile, birthday FROM customer_profiles WHERE user_id = $1', [userId]);
  return res.rows[0] || null;
}

async function upsertCustomerProfile(userId: number, data: { full_name?: string; mobile?: string; birthday?: string | null }) {
  const existing = await getCustomerProfileByUserId(userId);
  if (existing) {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;
    if (data.full_name !== undefined) {
      fields.push(`full_name = $${idx++}`);
      values.push(data.full_name);
    }
    if (data.mobile !== undefined) {
      fields.push(`mobile = $${idx++}`);
      values.push(data.mobile);
    }
    if (data.birthday !== undefined) {
      fields.push(`birthday = $${idx++}`);
      values.push(data.birthday);
    }
    if (fields.length > 0) {
      values.push(userId);
      await pool.query(`UPDATE customer_profiles SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE user_id = $${idx}`, values);
    }
  } else {
    await pool.query(
      `INSERT INTO customer_profiles (user_id, full_name, mobile, birthday) VALUES ($1, $2, $3, $4)`,
      [userId, data.full_name || '', data.mobile || '', data.birthday || null]
    );
  }
}

async function getCustomerAddressesByUserId(userId: number) {
  const res = await pool.query(
    'SELECT id, title, recipient_name, mobile, province, city, postal_address, postal_code, is_default FROM customer_addresses WHERE user_id = $1 ORDER BY is_default DESC, id ASC',
    [userId]
  );
  return res.rows;
}

async function getDefaultAddressForUser(userId: number) {
  const res = await pool.query(
    'SELECT id, title, recipient_name, mobile, province, city, postal_address, postal_code, is_default FROM customer_addresses WHERE user_id = $1 AND is_default = true LIMIT 1',
    [userId]
  );
  return res.rows[0] || null;
}

async function getActiveCartsWithItemsForUser(userId: number) {
  const res = await pool.query(
    `SELECT c.id as cart_id, c.store_id, s.name as store_name 
     FROM carts c 
     JOIN stores s ON c.store_id = s.id 
     WHERE c.user_id = $1 AND c.status = 'ACTIVE' 
     AND EXISTS (SELECT 1 FROM cart_items ci WHERE ci.cart_id = c.id)`,
    [userId]
  );
  return res.rows;
}

function normalizeDigits(input: string): string {
  if (!input) return '';
  let cleaned = input.trim();
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replace(new RegExp(persianDigits[i], 'g'), i.toString());
    cleaned = cleaned.replace(new RegExp(arabicDigits[i], 'g'), i.toString());
  }
  return cleaned;
}

function div(a: number, b: number): number {
  return Math.floor(a / b);
}

function jalaliToGregorian(jy: number, jm: number, jd: number): { gy: number; gm: number; gd: number } {
  let gy = jy <= 979 ? 621 : 1600;
  jy = jy <= 979 ? jy - 79 : jy - 979;
  let days = 365 * jy + div(jy, 33) * 8 + div((jy % 33) + 3, 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (let i = 0; i < 13; i++) {
    let v = sal_a[i];
    if (gd <= v) {
      gm = i;
      break;
    }
    gd -= v;
  }
  return { gy, gm, gd };
}

function gregorianToJalali(gy: number, gm: number, gd: number): { jy: number; jm: number; jd: number } {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy = gy <= 1600 ? gy - 621 : gy - 1600;
  let gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) - 80 + gd + g_d_m[gm - 1];
  let jy_val = 33 * div(days, 12053);
  days %= 12053;
  jy_val += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy_val += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  jy += jy_val;
  let jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  let jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

function parseJalaliDate(input: string): { gy: number; gm: number; gd: number } | null {
  const cleaned = normalizeDigits(input).replace(/[-\.\s]/g, '/');
  const parts = cleaned.split('/');
  if (parts.length !== 3) return null;
  const jy = parseInt(parts[0], 10);
  const jm = parseInt(parts[1], 10);
  const jd = parseInt(parts[2], 10);
  if (isNaN(jy) || isNaN(jm) || isNaN(jd)) return null;
  if (jy < 1300 || jy > 1500 || jm < 1 || jm > 12 || jd < 1 || jd > 31) return null;
  if (jm > 6 && jd > 30) return null;
  return jalaliToGregorian(jy, jm, jd);
}

function isProfileComplete(profile: any): boolean {
  if (!profile) return false;
  const fullName = (profile.full_name || '').trim();
  const mobile = (profile.mobile || '').trim();
  const birthday = profile.birthday;
  return fullName.length > 0 && mobile.length > 0 && birthday !== null && birthday !== undefined;
}

function isJalaliLeapYear(jy: number): boolean {
  const bp = jy - 474;
  const ch = (bp % 2828) + 474;
  return (((ch + 38) * 682) % 2816) < 682;
}

function isValidJalaliDate(jy: number, jm: number, jd: number): boolean {
  if (jy < 1300 || jy > 1410) return false;
  if (jm < 1 || jm > 12) return false;
  if (jd < 1) return false;
  let maxDays = 31;
  if (jm > 6 && jm < 12) maxDays = 30;
  else if (jm === 12) {
    maxDays = isJalaliLeapYear(jy) ? 30 : 29;
  }
  return jd <= maxDays;
}

async function startOrContinueCustomerAddressCheckout(chatId: number, telegramId: string, username: string, firstName: string, cartId: number, storeId: number, selectedShippingMethodId: number) {
  const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
  const addresses = await getCustomerAddressesByUserId(userId);

  orderStates.set(chatId, {
    step: 'CUSTOMER_CHECKOUT_ADDRESS_SELECT',
    cartId,
    storeId,
    selectedShippingMethodId,
    customerAddressesList: addresses
  });

  if (addresses.length === 0) {
    orderStates.set(chatId, {
      step: 'CUSTOMER_ADDRESS_ADD_TITLE',
      cartId,
      storeId,
      selectedShippingMethodId,
      addressDraft: { entryContext: 'FIRST_ADDRESS_CHECKOUT' }
    });
    const titleKb = {
      reply_markup: {
        keyboard: [
          [{ text: '🔙 بازگشت' }]
        ],
        resize_keyboard: true
      }
    };
    await orderBot?.sendMessage(chatId, joinParagraphs(
      '📍 عنوان آدرس',
      '',
      'عنوان آدرس را وارد کنید.'
    ), titleKb);
    return;
  }

  const rows: any[] = [];
  addresses.forEach(addr => {
    rows.push([{ text: addr.title }]);
  });
  rows.push([{ text: '➕ افزودن آدرس' }]);
  rows.push([{ text: '🔙 بازگشت' }]);
  const addressListKb = {
    reply_markup: {
      keyboard: rows,
      resize_keyboard: true
    }
  };
  await orderBot?.sendMessage(chatId, joinParagraphs(
    '📍 انتخاب آدرس تحویل',
    '',
    'لطفاً آدرس تحویل سفارش را انتخاب کنید یا آدرس جدیدی ثبت کنید:'
  ), addressListKb);
}

function formatJalaliFromDate(dateObj: Date | string | null): string {
  if (!dateObj) return 'ثبت نشده';
  const d = new Date(dateObj);
  if (isNaN(d.getTime())) return 'ثبت نشده';
  const gy = d.getFullYear();
  const gm = d.getMonth() + 1;
  const gd = d.getDate();
  const { jy, jm, jd } = gregorianToJalali(gy, gm, gd);
  const mm = jm < 10 ? `0${jm}` : `${jm}`;
  const dd = jd < 10 ? `0${jd}` : `${jd}`;
  return `${jy}/${mm}/${dd}`;
}

const customerHomeKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '👤 پروفایل من' }, { text: '📍 آدرسهای من' }],
      [{ text: '📦 سفارشهای من' }, { text: '🛒 سبد خرید' }]
    ],
    resize_keyboard: true
  }
};

const profileViewKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✏️ ویرایش پروفایل' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const addressEmptyKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ افزودن آدرس' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const backwardKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

const cartClearConfirmKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '✅ بله، سبد خالی شود' }],
      [{ text: '🔙 بازگشت' }]
    ],
    resize_keyboard: true
  }
};

async function getCanonicalUserId(clientOrPool: any, telegramId: string, username?: string, firstName?: string): Promise<number> {
  const userRes = await clientOrPool.query('SELECT id FROM users WHERE telegram_id = $1', [telegramId]);
  if (userRes.rows.length > 0) {
    return userRes.rows[0].id;
  }
  const insRes = await clientOrPool.query(
    'INSERT INTO users (telegram_id, username, first_name) VALUES ($1, $2, $3) RETURNING id',
    [telegramId, username || 'user', firstName || 'User']
  );
  return insRes.rows[0].id;
}

async function getOrCreateActiveCart(userId: number, storeId: number): Promise<number> {
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT id FROM carts WHERE user_id = $1 AND store_id = $2 AND status = 'ACTIVE'`,
      [userId, storeId]
    );
    if (res.rows.length > 0) {
      return res.rows[0].id;
    }
    const insRes = await client.query(
      `INSERT INTO carts (user_id, store_id, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
      [userId, storeId]
    );
    return insRes.rows[0].id;
  } finally {
    client.release();
  }
}

async function getCartItemsWithDetails(cartId: number): Promise<any[]> {
  const res = await pool.query(
    `SELECT ci.id as cart_item_id, ci.quantity, ci.variant_id, p.id as product_id, p.name, COALESCE(pv.sale_price,p.sale_price) sale_price, COALESCE(pv.stock,p.stock) stock, p.public_id, p.store_id, p.tag
     FROM cart_items ci
     JOIN products p ON ci.product_id = p.id
     LEFT JOIN product_variants pv ON pv.id=ci.variant_id
     WHERE ci.cart_id = $1
     ORDER BY ci.created_at ASC, ci.id ASC`,
    [cartId]
  );
  return res.rows;
}

async function createOrderFromCart(userId:number, cartId:number, storeId:number, addressId:number, shippingMethodId:number, paymentMethod:'CARD'|'COD') {
  const c=await pool.connect(); try { await c.query('BEGIN');
    await assertOrderSubmissionAllowed(c,userId,storeId,paymentMethod);
    const items=await c.query(`SELECT ci.*,p.name,COALESCE(pv.sale_price,p.sale_price) sale_price,COALESCE(pv.purchase_price,p.purchase_price) purchase_price,COALESCE(pv.stock,p.stock) available_stock FROM cart_items ci JOIN products p ON p.id=ci.product_id LEFT JOIN product_variants pv ON pv.id=ci.variant_id WHERE ci.cart_id=$1 FOR UPDATE OF ci,p`,[cartId]);
    if(!items.rowCount) throw new Error('EMPTY_CART'); for(const i of items.rows) if(Number(i.quantity)>Number(i.available_stock)) throw new Error('INSUFFICIENT_STOCK');
    const a=await c.query(`SELECT * FROM customer_addresses WHERE id=$1 AND user_id=$2`,[addressId,userId]); if(!a.rowCount) throw new Error('ADDRESS_NOT_FOUND');
    const sh=await c.query(`SELECT * FROM shipping_methods WHERE id=$1 AND store_id=$2 AND is_active=true`,[shippingMethodId,storeId]); if(!sh.rowCount) throw new Error('SHIPPING_NOT_FOUND');
    const subtotal=items.rows.reduce((n:any,i:any)=>n+Number(i.sale_price)*Number(i.quantity),0); const shipping=Number(sh.rows[0].price); const cfg=(await c.query(`SELECT tax_enabled,tax_percent,service_fee_enabled,service_fee_type,service_fee_value FROM stores WHERE id=$1`,[storeId])).rows[0]; const tax=cfg?.tax_enabled?Math.round(subtotal*Number(cfg.tax_percent||0)/100):0; const serviceFee=cfg?.service_fee_enabled?(cfg.service_fee_type==='PERCENT'?Math.round(subtotal*Number(cfg.service_fee_value||0)/100):Number(cfg.service_fee_value||0)):0; const total=subtotal+shipping+tax+serviceFee; const ad=a.rows[0];
    const o=await c.query(`INSERT INTO orders(store_id,user_id,status,payment_method,payment_status,subtotal,shipping_total,tax_total,service_fee_total,total,recipient_name,recipient_mobile,province,city,postal_address,postal_code,shipping_method_id,shipping_method_name,shipping_delivery_time) VALUES($1,$2,'PLACED',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,[storeId,userId,paymentMethod,paymentMethod==='COD'?'COD':'PENDING',subtotal,shipping,tax,serviceFee,total,ad.recipient_name,ad.mobile,ad.province,ad.city,ad.postal_address,ad.postal_code,shippingMethodId,sh.rows[0].name,sh.rows[0].delivery_time]); await c.query(`INSERT INTO notifications(store_id,audience,event_type,title,body,target_path,entity_type,entity_id) VALUES($1,'SELLER','ORDER_PLACED','سفارش جدید',$2,'orders','order',$3)`,[storeId,`سفارش جدید به مبلغ ${total.toLocaleString('fa-IR')} تومان ثبت شد.`,String(o.rows[0].id)]);
    for(const i of items.rows){let opts:any[]=[];if(i.variant_id){const x=await c.query(`SELECT po.name option,pov.value FROM product_variant_values pvv JOIN product_option_values pov ON pov.id=pvv.option_value_id JOIN product_options po ON po.id=pov.option_id WHERE pvv.variant_id=$1 ORDER BY po.sort_order`,[i.variant_id]);opts=x.rows;} await c.query(`INSERT INTO order_items(order_id,product_id,variant_id,product_name,options_snapshot,purchase_price,sale_price,quantity,line_total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[o.rows[0].id,i.product_id,i.variant_id,i.name,JSON.stringify(opts),i.purchase_price,i.sale_price,i.quantity,Number(i.sale_price)*Number(i.quantity)]); if(i.variant_id) await c.query(`UPDATE product_variants SET stock=stock-$1,updated_at=NOW() WHERE id=$2`,[i.quantity,i.variant_id]); else await c.query(`UPDATE products SET stock=stock-$1,updated_at=NOW() WHERE id=$2`,[i.quantity,i.product_id]);}
    await c.query(`UPDATE carts SET status='ORDERED',updated_at=NOW() WHERE id=$1`,[cartId]); await c.query('COMMIT'); return o.rows[0];
  } catch(e){await c.query('ROLLBACK');throw e} finally{c.release()}
}

async function renderCustomerCartView(chatId: number, cartId: number, storeId: number) {
  const items = await getCartItemsWithDetails(cartId);
  const storeRes = await pool.query('SELECT name FROM stores WHERE id = $1', [storeId]);
  const storeName = storeRes.rows.length > 0 ? storeRes.rows[0].name : 'فروشگاه';

  let subtotal = 0;
  const lines: string[] = ['🛒 سبد خرید', '', `🛍️ فروشگاه: ${storeName}`, ''];

  if (items.length === 0) {
    await orderBot?.sendMessage(chatId, 'سبد خرید شما خالی است.', customerHomeKeyboard).catch(err => addLog('system', `Error sending cart view: ${err.message}`));
    return;
  }

  items.forEach((item, index) => {
    const lineTotal = item.quantity * item.sale_price;
    subtotal += lineTotal;
    const productTitle = formatProductTitle(item.name, item.tag);
    lines.push(`📦 محصول: ${productTitle}`);
    lines.push('');
    lines.push(`تعداد: ${formatNumber(item.quantity)}`);
    lines.push('');
    lines.push(`قیمت واحد: ${formatNumber(item.sale_price)} تومان`);
    lines.push('');
    lines.push(`جمع: ${formatNumber(lineTotal)} تومان`);

    if (index < items.length - 1) {
      lines.push('');
      lines.push('─────────────');
      lines.push('');
    } else {
      lines.push('');
    }
  });

  lines.push('─────────────');
  lines.push('');
  lines.push(`مبلغ سبد خرید: ${formatNumber(subtotal)} تومان`);

  const text = lines.join('\n');
  await orderBot?.sendMessage(chatId, text, cartReplyKeyboard).catch(err => addLog('system', `Error sending cart view: ${err.message}`));
}



// Canonical helper for product preview renderer
async function sendProductPreview(chatId: number, telegramId: string, storeId: number, state: UserState, username?: string) {
  const userStores = await getStoresForTelegramUser(telegramId);
  const store = userStores.find(s => s.id === storeId);
  if (!store) {
    bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
    return;
  }

  // Load all active shipping methods for the store
  const methods = await pool.query(
    `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
    [store.id]
  );
  const allActiveRows = methods.rows as Array<{ id: number; name: string; price: number; delivery_time: string }>;

  state.step = 'PRODUCT_PREVIEW';
  userStates.set(chatId, state);

  // Best-effort cleanup of previous preview messages
  if (state.previewMessageIds && state.previewMessageIds.length > 0) {
    for (const msgId of state.previewMessageIds) {
      try {
        await bot?.deleteMessage(chatId, msgId);
      } catch (err) {
        // ignore delete failures
      }
    }
  }
  state.previewMessageIds = [];

  const customerView = await renderCustomerProductView(state);
  const previewLines = [
    '👁 پیش‌نمایش محصول',
    '',
    customerView
  ];
  const previewText = applyTelegramRtl(previewLines.join('\n'));

  const sellerControlText = 'اطلاعات رو بررسی کن و در صورت تأیید، محصول رو ثبت کن.';
  const productPreviewKeyboard = {
    reply_markup: {
      keyboard: [
        [{ text: '✅ ثبت محصول' }],
        [{ text: '✏️ ویرایش' }],
        [{ text: '🔙 بازگشت' }],
        [{ text: '❌ انصراف' }]
      ],
      resize_keyboard: true
    }
  };

  let images = state.productImages || [];
  if (images.length === 0 && state.productPhotoFileId) {
    images = [{ fileId: state.productPhotoFileId, fileUniqueId: state.productPhotoFileUniqueId || '' }];
  }

  const newMsgIds: number[] = [];

  try {
    if (images.length === 0) {
      const sentPreview = await bot?.sendMessage(chatId, previewText);
      if (sentPreview) newMsgIds.push(sentPreview.message_id);
    } else if (images.length === 1) {
      const img = images[0];
      if (previewText.length <= 1024) {
        const sentPhoto = await bot?.sendPhoto(chatId, img.fileId, {
          caption: previewText
        });
        if (sentPhoto) newMsgIds.push(sentPhoto.message_id);
      } else {
        const sentPhoto = await bot?.sendPhoto(chatId, img.fileId);
        if (sentPhoto) newMsgIds.push(sentPhoto.message_id);
        const sentText = await bot?.sendMessage(chatId, previewText);
        if (sentText) newMsgIds.push(sentText.message_id);
      }
    } else {
      const useCaption = previewText.length <= 1024;
      const mediaGroup = images.slice(0, 5).map((img, idx) => ({
        type: 'photo' as const,
        media: img.fileId,
        ...(idx === 0 && useCaption ? { caption: previewText } : {})
      }));
      const sentMedia = await bot?.sendMediaGroup(chatId, mediaGroup);
      if (sentMedia && Array.isArray(sentMedia)) {
        sentMedia.forEach(m => newMsgIds.push(m.message_id));
      }
      if (!useCaption) {
        const sentText = await bot?.sendMessage(chatId, previewText);
        if (sentText) newMsgIds.push(sentText.message_id);
      }
    }

    const sentCtrl = await bot?.sendMessage(chatId, sellerControlText, productPreviewKeyboard);
    if (sentCtrl) newMsgIds.push(sentCtrl.message_id);

  } catch (err: any) {
    addLog('system', `Error sending preview media/text: ${err.message}`);
    const sentFallback = await bot?.sendMessage(chatId, previewText);
    if (sentFallback) newMsgIds.push(sentFallback.message_id);
    const sentCtrlFallback = await bot?.sendMessage(chatId, sellerControlText, productPreviewKeyboard);
    if (sentCtrlFallback) newMsgIds.push(sentCtrlFallback.message_id);
  }

  state.previewMessageIds = newMsgIds;
  userStates.set(chatId, state);
  addLog('outgoing', `Sent customer-facing product preview (${images.length} images)`, `@${username || 'user'}`);
}

// Helper for paragraph spacing
function joinParagraphs(...parts: Array<string | undefined | null>): string {
  return parts.filter(p => p && p.trim() !== '').join('\n\n');
}

// Helper to format shipping methods list message
function formatShippingMethodsMessage(methods: Array<{ id: number; name: string; price: number; delivery_time: string; is_active: boolean }>): string {
  if (methods.length === 0) {
    return '🚚 روشهای ارسال\n\nروشهای ارسال فروشگاه را از این بخش مدیریت کنید.\n\nهنوز روش ارسالی اضافه نکردهاید.';
  }

  let msg = '🚚 روش‌های ارسال\n\n';
  const blocks = methods.map((m, idx) => {
    const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
    const activeText = m.is_active ? '🟢 وضعیت: فعال' : '🔴 وضعیت: غیرفعال';
    
    const hasEmoji = /[\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}]/u.test(m.name);
    const displayName = hasEmoji ? m.name : `${m.name} 📦`;

    return `${idx + 1}. ${displayName}\n\n💰 هزینه: ${priceText}\n\n⏱ زمان تحویل: ${m.delivery_time}\n\n${activeText}`;
  });

  msg += blocks.join('\n\nـــــــــــــــــــــــــــــــــــــ\n\n');
  return msg;
}

// Helper to execute store creation transaction in PostgreSQL with real UNIQUE slug constraint & atomic transaction
async function createStoreInDb(telegramId: string, username: string, firstName: string, storeName: string, slug: string): Promise<{ success: boolean; message: string; store?: { name: string; slug: string } }> {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Find or create user securely (upsert pattern)
      let userRes = await client.query('SELECT id FROM users WHERE telegram_id = $1', [telegramId]);
      let userId: number;

      const rows = userRes.rows as any[];
      if (rows.length > 0) {
        userId = rows[0].id;
      } else {
        const insertUserRes = await client.query(
          'INSERT INTO users (telegram_id, username, first_name) VALUES ($1, $2, $3) RETURNING id',
          [telegramId, username, firstName]
        );
        const insertRows = insertUserRes.rows as any[];
        userId = insertRows[0].id;
      }

      // 2. Insert store with database-level unique slug constraint
      await client.query(
        'INSERT INTO stores (owner_id, name, slug) VALUES ($1, $2, $3)',
        [userId, storeName, slug]
      );

      await client.query('COMMIT');
      return { success: true, message: '✅ فروشگاهت با موفقیت ساخته شد.', store: { name: storeName, slug } };
    } catch (err: any) {
      await client.query('ROLLBACK');
      // PostgreSQL unique violation error code is '23505'
      if (err.code === '23505' || (err.message && (err.message.includes('unique constraint') || err.message.includes('UNIQUE constraint') || err.message.includes('already exists')))) {
        return { success: false, message: 'این شناسه قبلاً استفاده شده. لطفاً یک شناسه دیگر انتخاب کن.' };
      }
      console.error('Create store DB error:', err);
      return { success: false, message: 'خطا در ثبت فروشگاه.' };
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('Database connection error in createStoreInDb:', err.message);
    return { success: false, message: 'خطا در اتصال به پایگاه داده. لطفاً از اتصال PostgreSQL اطمینان حاصل کنید.' };
  }
}

async function initSellerBot() {
  try {
    if (sellerBot) {
      try {
        await sellerBot.stopPolling({ cancel: true });
      } catch (e) {
        // ignore
      }
    }
    
    sellerBot = new TelegramBot(SELLER_TOKEN, { polling: false });
    try {
      await sellerBot.deleteWebHook({ drop_pending_updates: true });
    } catch (e) {}

    sellerBot.on('polling_error', (error: any) => {
      if (error.code === 'ETELEGRAM' && error.message && error.message.includes('409 Conflict')) {
        console.warn('SellerBot 409 Conflict: Another polling instance is running.');
        isSellerPolling = false;
      } else {
        console.error('SellerBot polling error:', error.message || error);
      }
    });

    await sellerBot.startPolling();
    isSellerPolling = true;
    addLog('system', `SellerBot initialized successfully for ${SELLER_BOT_USERNAME} with polling enabled.`);

    const bot = sellerBot;
    const userStates = sellerStates;

    bot.removeAllListeners('message');
    bot.removeAllListeners('callback_query');

    bot.on('message', async (msg) => {
      try {
        const chatId = msg.chat.id;
        const text = msg.text || '';
        const telegramId = (msg.from?.id || chatId).toString();
        const username = msg.from?.username || '';
        const firstName = msg.from?.first_name || 'User';
        
        addLog('incoming', `Received: "${text}"`, `@${username || firstName}`);

        const currentState = userStates.get(chatId) || { step: 'NONE' };

        const opts = {
          reply_markup: {
            inline_keyboard: [
              [{ text: '🛍️ ساخت فروشگاه', callback_data: 'create_store' }]
            ]
          }
        };

        if (currentState.step && currentState.step.startsWith('CUSTOMER_')) {
          userStates.set(chatId, { step: 'NONE' });
          const orderBotInfo = orderBot ? await orderBot.getMe().catch(() => null) : null;
          const orderHandle = orderBotInfo?.username || orderBotHandle;
          bot?.sendMessage(chatId, `🛍️ بخش خرید و سبد خرید به ربات خرید منتقل شده است. لطفاً از طریق ربات زیر اقدام کنید:\n\nhttps://t.me/${orderHandle || 'OrderBot'}`);
          return;
        }

        if (currentState.step === 'CUSTOMER_PRODUCT_VIEW') {
          if (text === '🔙 بازگشت' || text === '❌ انصراف') {
            const productMessageIds = currentState.productMessageIds || [];
            for (const msgId of productMessageIds) {
              try {
                await bot?.deleteMessage(chatId, msgId);
              } catch (e) {}
            }
            const publicId = currentState.publicId;
            if (publicId) {
              const product = await getActiveProductByPublicId(publicId);
              if (product) {
                const sentIds = await sendCustomerProductView(chatId, product);
                userStates.set(chatId, {
                  step: 'CUSTOMER_PRODUCT_VIEW',
                  productId: product.id,
                  publicId: product.public_id,
                  storeId: product.store_id,
                  productMessageIds: sentIds
                });
                return;
              }
            }
            userStates.set(chatId, { step: 'NONE' });
            return;
          }
        }

        if (text === '✅ ثبت محصول' && currentState.step !== 'PRODUCT_PREVIEW') {
          bot?.sendMessage(chatId, '⚠️ این محصول قبلاً ثبت شده است.', sellerMenuKeyboard);
          return;
        }

        if (currentState.step === 'CUSTOMER_CART_VIEW') {
          if (text === '➕ افزودن محصول') {
            await bot?.sendMessage(chatId, '⚠️ کانال یا لینک فروشگاه ثبت نشده است.', cartReplyKeyboard);
            return;
          }
          if (text === '💳 تسویه حساب') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            if (!cartId || !storeId) {
              bot?.sendMessage(chatId, '⚠️ سبد خرید معتبر نیست.', cartReplyKeyboard);
              return;
            }

            const items = await getCartItemsWithDetails(cartId);
            if (items.length === 0) {
              bot?.sendMessage(chatId, '⚠️ سبد خرید شما خالی است.', emptyCartKeyboard);
              return;
            }

            for (const item of items) {
              const product = await getActiveProductByPublicId(item.public_id);
              if (!product || product.store_id !== storeId) {
                bot?.sendMessage(chatId, `⚠️ محصول "${item.name}" دیگر در دسترس نیست یا تغییر کرده است.`, cartReplyKeyboard);
                return;
              }
              if (item.quantity > product.stock) {
                bot?.sendMessage(chatId, `⚠️ موجودی محصول "${item.name}" کافی نیست (موجودی: ${formatNumber(product.stock)}). تعداد را کاهش دهید.`, cartReplyKeyboard);
                return;
              }
            }

            userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_READY', cartId, storeId });
            await bot?.sendMessage(chatId, 'برای ادامه خرید، از ربات سفارش دکان استفاده کنید.', {
              reply_markup: { remove_keyboard: true }
            });
            return;
          }
          if (text === '🗑 حذف محصول') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            if (!cartId) {
              bot?.sendMessage(chatId, '⚠️ سبد خرید فعال یافت نشد.', cartReplyKeyboard);
              return;
            }

            const items = await getCartItemsWithDetails(cartId);
            if (items.length === 0) {
              bot?.sendMessage(chatId, 'سبد خرید خالی است.', emptyCartKeyboard);
              return;
            }

            userStates.set(chatId, {
              step: 'CUSTOMER_CART_DELETE_SELECT',
              cartId,
              storeId,
              cartDeleteItems: items
            });

            const rows: any[] = items.map(item => [{ text: item.name }]);
            rows.push([{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]);
            const deleteSelectKeyboard = {
              reply_markup: {
                keyboard: rows,
                resize_keyboard: true
              }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🗑 حذف محصول',
              '',
              'کدوم محصول رو میخوای حذف کنی؟'
            ), deleteSelectKeyboard);
            return;
          }
        }

        if (currentState.step === 'CUSTOMER_CART_DELETE_SELECT') {
          if (text === '🔙 بازگشت' || text === '❌ انصراف') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            await bot?.sendMessage(chatId, 'منوی سبد خرید:', cartReplyKeyboard);
            return;
          }

          const cartDeleteItems = currentState.cartDeleteItems || [];
          const matchedItem = cartDeleteItems.find((item: any) => item.name === text);
          if (!matchedItem) {
            bot?.sendMessage(chatId, '⚠️ لطفاً یکی از محصولات موجود در لیست را انتخاب کنید.');
            return;
          }

          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CART_ITEM_ACTION',
            selectedCartItemId: matchedItem.cart_item_id,
            selectedCartItemName: matchedItem.name,
            selectedCartItemQty: matchedItem.quantity
          });

          const itemActionKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '➖ کم کردن تعداد' }, { text: '🗑 حذف کامل' }],
                [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
              ],
              resize_keyboard: true
            }
          };

          await bot?.sendMessage(chatId, `«${matchedItem.name}» (موجودی در سبد: ${formatNumber(matchedItem.quantity)} عدد)\n\nچه کاری می‌خواهید انجام دهید؟`, itemActionKeyboard);
          return;
        }

        if (currentState.step === 'CUSTOMER_CART_ITEM_ACTION') {
          if (text === '🔙 بازگشت') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            const items = currentState.cartDeleteItems || await getCartItemsWithDetails(cartId);
            userStates.set(chatId, {
              step: 'CUSTOMER_CART_DELETE_SELECT',
              cartId,
              storeId,
              cartDeleteItems: items
            });
            const rows: any[] = items.map((item: any) => [{ text: item.name }]);
            rows.push([{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]);
            const deleteSelectKeyboard = {
              reply_markup: {
                keyboard: rows,
                resize_keyboard: true
              }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🗑 حذف محصول',
              '',
              'کدوم محصول رو میخوای انتخاب کنی؟'
            ), deleteSelectKeyboard);
            return;
          }

          if (text === '❌ انصراف') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            await bot?.sendMessage(chatId, 'عملیات لغو شد.', cartReplyKeyboard);
            return;
          }

          if (text === '➖ کم کردن تعداد') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            const cartItemId = currentState.selectedCartItemId;
            const productName = currentState.selectedCartItemName || 'محصول';

            if (!cartId || !cartItemId) {
              bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.', cartReplyKeyboard);
              userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
              return;
            }

            const itemRes = await pool.query('SELECT quantity FROM cart_items WHERE id = $1', [cartItemId]);
            if (itemRes.rows.length === 0) {
              bot?.sendMessage(chatId, '⚠️ آیتم مورد نظر یافت نشد.', cartReplyKeyboard);
              userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
              return;
            }
            const currentQty = itemRes.rows[0].quantity;

            if (currentQty <= 1) {
              bot?.sendMessage(chatId, '⚠️ برای حذف کامل محصول، از گزینه «🗑 حذف کامل» استفاده کنید.');
              return;
            }

            const newQty = currentQty - 1;
            await pool.query('UPDATE cart_items SET quantity = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [newQty, cartItemId]);

            await bot?.sendMessage(chatId, `تعداد «${productName}» به ${newQty} کاهش یافت.`, cartReplyKeyboard);
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            return;
          }

          if (text === '🗑 حذف کامل') {
            userStates.set(chatId, {
              ...currentState,
              step: 'CUSTOMER_CART_DELETE_CONFIRM'
            });

            const deleteConfirmKeyboard = {
              reply_markup: {
                keyboard: [
                  [{ text: '✅ بله، حذف شود' }],
                  [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
                ],
                resize_keyboard: true
              }
            };

            await bot?.sendMessage(chatId, `«${currentState.selectedCartItemName}» از سبد خرید حذف بشه؟`, deleteConfirmKeyboard);
            return;
          }

          bot?.sendMessage(chatId, '⚠️ گزینه نامعتبر است.');
          return;
        }

        if (currentState.step === 'CUSTOMER_CART_DELETE_CONFIRM') {
          if (text === '🔙 بازگشت') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            userStates.set(chatId, {
              ...currentState,
              step: 'CUSTOMER_CART_ITEM_ACTION'
            });
            const itemActionKeyboard = {
              reply_markup: {
                keyboard: [
                  [{ text: '➖ کم کردن تعداد' }, { text: '🗑 حذف کامل' }],
                  [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
                ],
                resize_keyboard: true
              }
            };
            await bot?.sendMessage(chatId, `«${currentState.selectedCartItemName}» (موجودی در سبد: ${formatNumber(currentState.selectedCartItemQty || 1)} عدد)\n\nچه کاری می‌خواهید انجام دهید؟`, itemActionKeyboard);
            return;
          }

          if (text === '❌ انصراف') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            await bot?.sendMessage(chatId, 'عملیات حذف لغو شد.', cartReplyKeyboard);
            return;
          }

          if (text === '✅ بله، حذف شود') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            const cartItemId = currentState.selectedCartItemId;
            const productName = currentState.selectedCartItemName || 'محصول';

            if (!cartId || !cartItemId) {
              bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.', cartReplyKeyboard);
              userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
              return;
            }

            const delRes = await pool.query(
              `DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.id AND ci.id = $1 AND c.id = $2 AND c.user_id = (SELECT id FROM users WHERE telegram_id = $3) RETURNING ci.cart_id, c.store_id`,
              [cartItemId, cartId, telegramId]
            );

            if (delRes.rows.length === 0) {
              bot?.sendMessage(chatId, '⚠️ آیتم مورد نظر یافت نشد.', cartReplyKeyboard);
              userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
              return;
            }

            await bot?.sendMessage(chatId, `✅ «${productName}» از سبد خرید حذف شد.`);

            const remainingItems = await getCartItemsWithDetails(cartId);
            if (remainingItems.length > 0) {
              userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
              await bot?.sendMessage(chatId, 'منوی سبد خرید:', cartReplyKeyboard);
            } else {
              userStates.set(chatId, { step: 'NONE' });
              await bot?.sendMessage(chatId, 'سبد خرید خالی شد.', emptyCartKeyboard);
            }
            return;
          }

          bot?.sendMessage(chatId, '⚠️ گزینه نامعتبر است.');
          return;
        }

        if (text === '/create' || text === '🏪 ساخت فروشگاه') {
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length > 0) {
            await bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard);
          } else {
            userStates.set(chatId, { step: 'WAITING_FOR_STORE_NAME' });
            await bot?.sendMessage(chatId, joinParagraphs('🏪 نام فروشگاه', 'نام فروشگاهت رو وارد کن.', 'مثلاً: فروشگاه من'), {
              reply_markup: {
                remove_keyboard: true
              }
            });
          }
          return;
        }

        if (text.startsWith('/start')) {
          const parts = text.split(' ');
          const payload = parts[1]?.trim();

          if (payload && payload.startsWith('buy_')) {
            const publicId = payload.substring(4).trim();
            userStates.set(chatId, { step: 'NONE' });

            if (!publicId) {
              bot?.sendMessage(chatId, '⚠️ لینک خرید نامعتبر است.');
              return;
            }

            const client = await pool.connect();
            try {
              let userRes = await client.query('SELECT id FROM users WHERE telegram_id = $1', [telegramId]);
              if (userRes.rows.length === 0) {
                await client.query(
                  'INSERT INTO users (telegram_id, username, first_name) VALUES ($1, $2, $3)',
                  [telegramId, username, firstName]
                );
              }
            } finally {
              client.release();
            }

            const product = await getActiveProductByPublicId(publicId);
            if (!product || (currentState.selectedVariantId ? Number(currentState.productStock||0) : product.stock) <= 0) {
              bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
              return;
            }

            const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
            const cartId = await getOrCreateActiveCart(userId, product.store_id);

            userStates.set(chatId, {
              step: 'CUSTOMER_WAITING_FOR_QUANTITY',
              productId: product.id,
              publicId: product.public_id,
              storeId: product.store_id,
              cartId,
              productStock: product.stock,
              productSalePrice: product.sale_price,
              productName: product.name
            });

            const qtyKeyboard = {
              reply_markup: {
                keyboard: [
                  [{ text: '1' }, { text: '2' }, { text: '3' }],
                  [{ text: '4' }, { text: '5' }],
                  [{ text: '❌ انصراف' }]
                ],
                resize_keyboard: true
              }
            };

            await bot?.sendMessage(chatId, joinParagraphs(
              `📦 ${product.name}`,
              `موجودی: ${formatNumber(product.stock)} عدد`,
              `تعداد مورد نظر را وارد کنید یا از دکمه‌های زیر انتخاب کنید:`
            ), qtyKeyboard);
            return;
          }

          if (payload && payload.startsWith('p_')) {
            const publicId = payload.substring(2).trim();
            userStates.set(chatId, { step: 'NONE' });

            if (!publicId) {
              await bot?.sendMessage(chatId, '⚠️ لینک محصول نامعتبر است.');
              return;
            }

            const client = await pool.connect();
            try {
              let userRes = await client.query('SELECT id FROM users WHERE telegram_id = $1', [telegramId]);
              if (userRes.rows.length === 0) {
                await client.query(
                  'INSERT INTO users (telegram_id, username, first_name) VALUES ($1, $2, $3)',
                  [telegramId, username, firstName]
                );
              }
            } finally {
              client.release();
            }

            const product = await getActiveProductByPublicId(publicId);
            if (!product) {
              await bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
              return;
            }

            const sentIds = await sendCustomerProductView(chatId, product);
            userStates.set(chatId, {
              step: 'CUSTOMER_PRODUCT_VIEW',
              productId: product.id,
              publicId: product.public_id,
              storeId: product.store_id,
              productMessageIds: sentIds
            });
            return;
          }

          if (payload) {
            const storeRes = await pool.query('SELECT id, name, slug FROM stores WHERE slug = $1', [payload]);
            if (storeRes.rows.length > 0) {
              const store = storeRes.rows[0];
              userStates.set(chatId, { step: 'NONE' });
              const prodRes = await pool.query('SELECT public_id FROM products WHERE store_id = $1 AND is_active = true ORDER BY id DESC', [store.id]);
              await bot?.sendMessage(chatId, `🏪 فروشگاه: ${store.name}`);
              if (prodRes.rows.length === 0) {
                await bot?.sendMessage(chatId, '(هنوز محصولی در این فروشگاه ثبت نشده است)');
              } else {
                for (const p of prodRes.rows) {
                  const fullProd = await getActiveProductByPublicId(p.public_id);
                  if (fullProd) {
                    await sendCustomerProductView(chatId, fullProd);
                  }
                }
              }
              return;
            }
          }

          userStates.set(chatId, { step: 'NONE' });

          console.log(
            '[START_STORE_CHECK]',
            'chatId=', chatId,
            'telegramId=', telegramId
          );
          // Check if user already owns at least one store in PostgreSQL
          const userStores = await getStoresForTelegramUser(telegramId);
          console.log(
            '[START_STORE_CHECK]',
            'storesFound=', userStores.length
          );
          if (userStores.length > 0) {
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Sent seller main menu to existing seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const generalWelcomeText = joinParagraphs(
              '👋 به جِلی خوش اومدی!',
              '',
              'اینجا میتونی از فروشگاهها خرید کنی یا فروشگاه خودت رو بسازی و محصولاتت رو بفروشی.',
              '',
              'برای خرید، کافیه از لینک محصول یا فروشگاه وارد بشی.',
              'برای راهاندازی فروشگاه خودت هم گزینه زیر رو بزن.'
            );
            const generalWelcomeKeyboard = {
              reply_markup: {
                keyboard: [
                  [{ text: '🏪 ساخت فروشگاه' }]
                ],
                resize_keyboard: true
              }
            };
            bot?.sendMessage(chatId, generalWelcomeText, generalWelcomeKeyboard).then(() => {
              addLog('outgoing', `Sent general welcome message with build store keyboard`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'CUSTOMER_CART_WAITING_FOR_QUANTITY' || currentState.step === 'CUSTOMER_WAITING_FOR_QUANTITY') {
          if (text === '🔙 بازگشت') {
            if (currentState.step === 'CUSTOMER_CART_WAITING_FOR_QUANTITY') {
              const cartId = currentState.cartId;
              const storeId = currentState.storeId;
              if (cartId && storeId) {
                userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
                await bot?.sendMessage(chatId, 'عملیات ویرایش لغو شد.', { reply_markup: { remove_keyboard: true } });
                await renderCustomerCartView(chatId, cartId, storeId);
              } else {
                userStates.set(chatId, { step: 'NONE' });
                await bot?.sendMessage(chatId, 'عملیات لغو شد.', { reply_markup: { remove_keyboard: true } });
              }
              return;
            }
            const productMessageIds = currentState.productMessageIds || [];
            for (const msgId of productMessageIds) {
              try {
                await bot?.deleteMessage(chatId, msgId);
              } catch (e) {}
            }
            const publicId = currentState.publicId;
            if (publicId) {
              const product = await getActiveProductByPublicId(publicId);
              if (product) {
                const sentIds = await sendCustomerProductView(chatId, product);
                userStates.set(chatId, {
                  step: 'CUSTOMER_PRODUCT_VIEW',
                  productId: product.id,
                  publicId: product.public_id,
                  storeId: product.store_id,
                  productMessageIds: sentIds
                });
                return;
              }
            }
            userStates.set(chatId, { step: 'NONE' });
            return;
          }

          if (text === '❌ انصراف') {
            if (currentState.step === 'CUSTOMER_CART_WAITING_FOR_QUANTITY') {
              const cartId = currentState.cartId;
              const storeId = currentState.storeId;
              if (cartId && storeId) {
                userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
                await bot?.sendMessage(chatId, 'عملیات ویرایش لغو شد.', { reply_markup: { remove_keyboard: true } });
                await renderCustomerCartView(chatId, cartId, storeId);
              } else {
                userStates.set(chatId, { step: 'NONE' });
                await bot?.sendMessage(chatId, 'عملیات لغو شد.', { reply_markup: { remove_keyboard: true } });
              }
              return;
            }
            const productMessageIds = currentState.productMessageIds || [];
            userStates.set(chatId, { step: 'NONE' });
            for (const msgId of productMessageIds) {
              try {
                await bot?.deleteMessage(chatId, msgId);
              } catch (e) {}
            }
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              await bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard);
            } else {
              await bot?.sendMessage(chatId, 'خرید لغو شد.', {
                reply_markup: {
                  remove_keyboard: true
                }
              });
            }
            return;
          }

          let cleaned = text.trim();
          const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
          const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
          for (let i = 0; i < 10; i++) {
            cleaned = cleaned.replace(new RegExp(persianDigits[i], 'g'), i.toString());
            cleaned = cleaned.replace(new RegExp(arabicDigits[i], 'g'), i.toString());
          }
          cleaned = cleaned.replace(/[,،\s]/g, '');

          if (!/^\d+$/.test(cleaned)) {
            bot?.sendMessage(chatId, '⚠️ تعداد معتبر نیست.\nلطفاً تعداد را فقط به‌صورت عدد صحیح (مثلاً 1) وارد کنید.');
            return;
          }

          const qty = parseInt(cleaned, 10);
          if (isNaN(qty) || qty < 1) {
            bot?.sendMessage(chatId, '⚠️ تعداد باید حداقل ۱ باشد.');
            return;
          }

           const publicId = currentState.publicId;
           if (!publicId) {
             bot?.sendMessage(chatId, '⚠️ خطا در شناسایی محصول. لطفاً دوباره تلاش کنید.');
             userStates.set(chatId, { step: 'NONE' });
             return;
           }

           const product = await getActiveProductByPublicId(publicId);
           if (!product) {
             bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
             userStates.set(chatId, { step: 'NONE' });
             return;
           }

           if (product.stock <= 0) {
             bot?.sendMessage(chatId, '⚠️ این محصول در حال حاضر ناموجود است.');
             userStates.set(chatId, {
               step: 'CUSTOMER_PRODUCT_VIEW',
               productId: product.id,
               publicId: product.public_id,
               storeId: product.store_id
             });
             await sendCustomerProductView(chatId, product);
             return;
           }

           try {
             const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
             const cartId = await getOrCreateActiveCart(userId, product.store_id);

             const client = await pool.connect();
             try {
               await client.query('BEGIN');
               const prodRes = await client.query('SELECT stock FROM products WHERE id = $1 FOR UPDATE', [product.id]);
               if (prodRes.rows.length === 0) {
                 await client.query('ROLLBACK');
                 bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد.');
                 return;
               }
               const currentStock = prodRes.rows[0].stock;

               const existingItemRes = await client.query('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2', [cartId, product.id]);
               const existingQty = existingItemRes.rows.length > 0 ? existingItemRes.rows[0].quantity : 0;
               const resultingQty = existingQty + qty;

               if (resultingQty > currentStock) {
                 await client.query('ROLLBACK');
                 bot?.sendMessage(chatId, joinParagraphs(
                   '⚠️ موجودی کافی نیست.',
                   `موجودی فعلی: ${formatNumber(currentStock)} عدد`,
                   `مقدار موجود در سبد: ${formatNumber(existingQty)} عدد`,
                   `درخواست جدید: ${formatNumber(qty)} عدد (مجموع: ${formatNumber(resultingQty)})`,
                   'لطفاً تعداد کمتری وارد کنید:'
                 ));
                 return;
               }

               await client.query(
                 `INSERT INTO cart_items (cart_id, product_id, quantity, variant_id)
                  SELECT $1, $2, $3, pv.id FROM product_variants pv
                  WHERE pv.product_id=$2 AND pv.is_default=true
                  ON CONFLICT (cart_id, variant_id) WHERE variant_id IS NOT NULL
                  DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity, updated_at = CURRENT_TIMESTAMP`,
                 [cartId, product.id, qty]
               );
               await client.query('COMMIT');

               userStates.set(chatId, {
                 step: 'CUSTOMER_CART_VIEW',
                 cartId,
                 storeId: product.store_id,
                 publicId: product.public_id
               });

               const productTitle = formatProductTitle(product.name, product.tag);
                await bot?.sendMessage(chatId, joinParagraphs(
                  productTitle,
                  '',
                  'به سبد خرید اضافه شد 🛒'
                ), cartReplyKeyboard);

               await renderCustomerCartView(chatId, cartId, product.store_id);
               return;
             } catch (err: any) {
               await client.query('ROLLBACK');
               throw err;
             } finally {
               client.release();
             }
           } catch (err: any) {
             console.error('Error adding product to cart:', err);
             bot?.sendMessage(chatId, '⚠️ خطا در افزودن محصول به سبد خرید. لطفاً دوباره تلاش کنید.');
             return;
           }
        } else if (text === '❌ انصراف') {
          if (
            currentState.step === 'SHIPPING_METHOD_EDIT_MENU' ||
            currentState.step === 'WAITING_FOR_EDIT_SHIPPING_NAME' ||
            currentState.step === 'WAITING_FOR_EDIT_SHIPPING_PRICE' ||
            currentState.step === 'WAITING_FOR_EDIT_SHIPPING_DELIVERY_TIME' ||
            currentState.step === 'SHIPPING_METHOD_DELETE_CONFIRM' ||
            currentState.step === 'SHIPPING_METHOD_DISABLE_CONFIRM' ||
            currentState.step === 'SHIPPING_METHOD_DETAIL'
          ) {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                sendShippingMethodDetail(chatId, verifyRes.method, username);
                return;
              }
            }
            // Fallback to management list
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_NAME' ||
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_PRICE' ||
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_DELIVERY_TIME' ||
            currentState.step === 'SHIPPING_METHOD_NAME_COMPLETED' ||
            currentState.step === 'SHIPPING_METHOD_PRICE_COMPLETED' ||
            currentState.step === 'SHIPPING_METHOD_DELIVERY_TIME_COMPLETED'
          ) {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ساخت روش ارسال لغو شد.', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Shipping method creation cancelled, returned to seller main menu`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (currentState.step === 'SHIPPING_METHODS_MANAGEMENT_LIST') {
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, msg, kb).then(() => {
                addLog('outgoing', `Returned to shipping methods list from management list`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ساخت محصول لغو شد.', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Product creation cancelled`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if ((text === '🚚 روش‌های ارسال' || text === '🚚 روش های ارسال') && currentState.step !== 'PRODUCT_EDIT_MENU' && currentState.step !== 'PRODUCT_PREVIEW') {
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.').then(() => {
              addLog('outgoing', `Unauthorized shipping methods access blocked for non-seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const store = userStores[0];
            const methods = await getShippingMethodsForStore(store.id);
            userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
            const msg = formatShippingMethodsMessage(methods);
            const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
            bot?.sendMessage(chatId, msg, kb).then(() => {
              addLog('outgoing', `Entered shipping methods section with ${methods.length} methods from DB`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (text === '➕ افزودن روش ارسال' && currentState.step !== 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION') {
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.').then(() => {
              addLog('outgoing', `Unauthorized add shipping method access blocked for non-seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const store = userStores[0];
            userStates.set(chatId, {
              step: 'WAITING_FOR_SHIPPING_METHOD_NAME',
              storeId: store.id,
              storeName: store.name,
              returnContext: currentState.returnContext,
              productDraft: currentState.productDraft
            });
            bot?.sendMessage(chatId, joinParagraphs('🚚 نام روش ارسال', 'اسم روش ارسال رو وارد کن.', 'مثلاً: پست پیشتاز'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Started new shipping method draft step WAITING_FOR_SHIPPING_METHOD_NAME`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (text === '⚙️ مدیریت روش‌های ارسال') {
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.');
          } else {
            const store = userStores[0];
            const methods = await getShippingMethodsForStore(store.id);
            if (methods.length === 0) {
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              bot?.sendMessage(chatId, formatShippingMethodsMessage(methods), shippingMethodsEmptyKeyboard);
            } else {
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, '⚙️ مدیریت روش‌های ارسال\n\nروش موردنظرت رو برای مدیریت انتخاب کن:', getShippingMethodsManagementKeyboard(methods)).then(() => {
                addLog('outgoing', `Entered shipping methods management list`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            }
          }
        } else if (text === '🔙 بازگشت') {
          if (
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_NAME' ||
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_PRICE' ||
            currentState.step === 'WAITING_FOR_SHIPPING_METHOD_DELIVERY_TIME' ||
            currentState.step === 'SHIPPING_METHOD_NAME_COMPLETED' ||
            currentState.step === 'SHIPPING_METHOD_PRICE_COMPLETED' ||
            currentState.step === 'SHIPPING_METHOD_DELIVERY_TIME_COMPLETED' ||
            currentState.step === 'SHIPPING_METHODS_MANAGEMENT_LIST'
          ) {
            if (currentState.returnContext === 'PRODUCT_PUBLISH_SHIPPING') {
              const storeId = currentState.storeId;
              const methods = storeId ? await getShippingMethodsForStore(storeId) : [];
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS',
                storeId: storeId,
                storeName: currentState.storeName,
                returnContext: 'PRODUCT_PUBLISH_SHIPPING',
                productDraft: currentState.productDraft
              });
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementProductPublishKeyboard;
              bot?.sendMessage(chatId, msg, kb);
              return;
            }
            if (currentState.returnContext === 'PRODUCT_SHIPPING_SELECTION' || currentState.returnContext === 'PRODUCT_PREVIEW_EDIT' || currentState.returnToProductCreation) {
              const pDraft = currentState.productDraft || currentState;
              const returnCtx = currentState.returnContext;
              const restoredState: UserState = {
                step: returnCtx === 'PRODUCT_PREVIEW_EDIT' ? 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE' : 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION',
                storeId: currentState.storeId,
                storeName: currentState.storeName,
                productName: pDraft.productName,
                productTag: pDraft.productTag,
                productPurchasePrice: pDraft.productPurchasePrice,
                productSalePrice: pDraft.productSalePrice,
                productDescription: pDraft.productDescription,
                productStock: pDraft.productStock,
                productImages: currentState.productImages || pDraft.productImages,
                productPhotoFileId: currentState.productPhotoFileId || pDraft.productPhotoFileId,
                productPhotoFileUniqueId: currentState.productPhotoFileUniqueId || pDraft.productPhotoFileUniqueId,
                productShippingMode: currentState.productShippingMode || pDraft.productShippingMode,
                productShippingMethodIds: currentState.productShippingMethodIds || pDraft.productShippingMethodIds || [],
                selectedShippingMethodIds: currentState.selectedShippingMethodIds || pDraft.selectedShippingMethodIds || [],
                returnContext: returnCtx,
                productShippingReturnTarget: returnCtx === 'PRODUCT_PREVIEW_EDIT' ? 'PRODUCT_PREVIEW' : currentState.productShippingReturnTarget
              };
              userStates.set(chatId, restoredState);
              if (returnCtx === 'PRODUCT_PREVIEW_EDIT') {
                sendProductShippingChoice(chatId, telegramId, restoredState.storeId!, restoredState, username);
              } else {
                sendProductShippingSelection(chatId, telegramId, restoredState.storeId!, restoredState, username);
              }
              return;
            }
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, msg, kb);
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '🚚 روش‌های ارسال\n\nهنوز روش ارسالی ثبت نکردی.', shippingMethodsEmptyKeyboard);
            }
            return;
          }
          if (currentState.step === 'SHIPPING_METHOD_DETAIL') {
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
            if (store) {
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (currentState.step === 'SHIPPING_METHODS_MANAGEMENT_LIST') {
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, msg, kb);
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (currentState.step === 'SHIPPING_METHODS') {
            if (currentState.returnContext === 'PRODUCT_PUBLISH_SHIPPING') {
              const pDraft = currentState.productDraft;
              if (pDraft && pDraft.productName) {
                const restoredState: UserState = {
                  step: 'PRODUCT_PREVIEW',
                  storeId: pDraft.storeId || currentState.storeId,
                  storeName: pDraft.storeName || currentState.storeName,
                  productName: pDraft.productName,
                  productTag: pDraft.productTag,
                  productPurchasePrice: pDraft.productPurchasePrice,
                  productSalePrice: pDraft.productSalePrice,
                  productDescription: pDraft.productDescription,
                  productStock: pDraft.productStock,
                  productImages: pDraft.productImages || []
                };
                userStates.set(chatId, restoredState);
                await sendProductPreview(chatId, telegramId, restoredState.storeId!, restoredState, username);
                return;
              }
            }
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Returned to seller menu via back button`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_NAME') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_TAG') {
            currentState.step = 'WAITING_FOR_PRODUCT_NAME';
            userStates.set(chatId, currentState);
            const kb = getProductInputKeyboard(Boolean(currentState.productName && currentState.productName.trim() !== ''));
            bot?.sendMessage(chatId, joinParagraphs('➕ ساخت محصول', currentState.productName ? `مقدار فعلی: ${currentState.productName}` : '', 'نام محصول را وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_PURCHASE_PRICE') {
            currentState.step = 'WAITING_FOR_PRODUCT_TAG';
            userStates.set(chatId, currentState);
            const kb = getProductInputKeyboard(Boolean(currentState.productTag && currentState.productTag.trim() !== ''));
            bot?.sendMessage(chatId, joinParagraphs('🏷️ تگ محصول', currentState.productTag ? `مقدار فعلی: ${currentState.productTag}` : '', 'تگ محصول را وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_SALE_PRICE') {
            currentState.step = 'WAITING_FOR_PRODUCT_PURCHASE_PRICE';
            userStates.set(chatId, currentState);
            const pPrice = currentState.productPurchasePrice !== undefined ? formatNumber(currentState.productPurchasePrice) : '';
            const kb = getProductInputKeyboard(currentState.productPurchasePrice !== undefined && currentState.productPurchasePrice !== null);
            bot?.sendMessage(chatId, joinParagraphs('💰 قیمت خرید', pPrice ? `مقدار فعلی: ${pPrice} تومان` : '', 'قیمت خرید محصول را به تومان وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_DESCRIPTION') {
            currentState.step = 'WAITING_FOR_PRODUCT_SALE_PRICE';
            userStates.set(chatId, currentState);
            const sPrice = currentState.productSalePrice !== undefined ? formatNumber(currentState.productSalePrice) : '';
            const kb = getProductInputKeyboard(currentState.productSalePrice !== undefined && currentState.productSalePrice !== null);
            bot?.sendMessage(chatId, joinParagraphs('💵 قیمت فروش', sPrice ? `مقدار فعلی: ${sPrice} تومان` : '', 'قیمت فروش محصول را به تومان وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_STOCK') {
            currentState.step = 'WAITING_FOR_PRODUCT_DESCRIPTION';
            userStates.set(chatId, currentState);
            const kb = getProductInputKeyboard(currentState.productDescription !== undefined && currentState.productDescription !== null && currentState.productDescription !== '', true);
            bot?.sendMessage(chatId, joinParagraphs('📝 توضیحات محصول', currentState.productDescription ? `مقدار فعلی:\n${currentState.productDescription}` : '', 'توضیحات محصول را وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_PHOTO') {
            currentState.step = 'WAITING_FOR_PRODUCT_STOCK';
            userStates.set(chatId, currentState);
            const kb = getProductInputKeyboard(currentState.productStock !== undefined && currentState.productStock !== null);
            bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentState.productStock !== undefined ? `مقدار فعلی: ${formatNumber(currentState.productStock)} عدد` : '', 'تعداد موجودی محصول را وارد کنید.'), kb);
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION') {
            const pDraft = currentState.productDraft || currentState;
            const restoredState: UserState = {
              step: 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE',
              storeId: currentState.storeId,
              storeName: currentState.storeName,
              productName: pDraft.productName,
              productTag: pDraft.productTag,
              productPurchasePrice: pDraft.productPurchasePrice,
              productSalePrice: pDraft.productSalePrice,
              productDescription: pDraft.productDescription,
              productStock: pDraft.productStock,
              productImages: currentState.productImages || pDraft.productImages || [],
              productPhotoFileId: pDraft.productPhotoFileId || pDraft.productPhotoFileId,
              productPhotoFileUniqueId: pDraft.productPhotoFileUniqueId || pDraft.productPhotoFileUniqueId,
              productShippingMode: currentState.productShippingMode || pDraft.productShippingMode,
              productShippingMethodIds: currentState.productShippingMethodIds || pDraft.productShippingMethodIds || [],
              selectedShippingMethodIds: currentState.selectedShippingMethodIds || pDraft.selectedShippingMethodIds || [],
              returnContext: currentState.returnContext,
              productShippingReturnTarget: currentState.productShippingReturnTarget,
              productDraft: currentState.productDraft
            };
            userStates.set(chatId, restoredState);
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === restoredState.storeId) || userStores[0];
            if (store) {
              await sendProductShippingChoice(chatId, telegramId, store.id, restoredState, username);
            }
            return;
          } else if (currentState.step === 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE') {
            if (currentState.returnContext === 'PRODUCT_PREVIEW_EDIT' || currentState.productShippingReturnTarget === 'PRODUCT_PREVIEW') {
              currentState.productShippingReturnTarget = undefined;
              currentState.returnContext = undefined;
              const userStores = await getStoresForTelegramUser(telegramId);
              const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
              if (store) {
                await sendProductPreview(chatId, telegramId, store.id, currentState, username);
              }
              return;
            }
            currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
            userStates.set(chatId, currentState);
            const imgCount = currentState.productImages?.length || 0;
            const promptText = getProductPhotoPrompt(imgCount);
            const photoKb = getProductPhotoKeyboard(imgCount);
            bot?.sendMessage(chatId, promptText, photoKb);
            return;
          } else if (currentState.step === 'PRODUCT_PREVIEW') {
            currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
            userStates.set(chatId, currentState);
            const imgCount = currentState.productImages?.length || 0;
            const promptText = getProductPhotoPrompt(imgCount);
            const photoKb = getProductPhotoKeyboard(imgCount);
            bot?.sendMessage(chatId, promptText, photoKb);
            return;
          } else if (currentState.step === 'PRODUCT_EDIT_MENU') {
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
            if (store) {
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
            }
            return;
          } else if (currentState.step?.startsWith('WAITING_FOR_EDIT_PRODUCT_') || currentState.step === 'PRODUCT_EDIT_IMAGES_MENU') {
            currentState.step = 'PRODUCT_EDIT_MENU';
            userStates.set(chatId, currentState);
            bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nکدوم بخش رو میخوای تغییر بدی؟', productEditMenuKeyboard);
            return;
          } else {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Returned to seller menu via back button`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (text === '➕ ساخت محصول') {
          console.log(
            '[PRODUCT_CREATE_ENTRY]',
            'chatId=', chatId,
            'telegramId=', telegramId
          );
          // Authorization check
          const userStores = await getStoresForTelegramUser(telegramId);
          console.log(
            '[PRODUCT_CREATE_ENTRY]',
            'storesFound=', userStores.length
          );
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.').then(() => {
              addLog('outgoing', `Unauthorized create product blocked`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const store = userStores[0];
            const activeMethodsRes = await pool.query(
              `SELECT id FROM shipping_methods WHERE store_id = $1 AND is_active = true`,
              [store.id]
            );
            if (activeMethodsRes.rows.length === 0) {
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              const methods = await getShippingMethodsForStore(store.id);
              const msg = '➕ ساخت محصول\n\nبرای ساخت محصول، ابتدا روشهای ارسال فروشگاه را اضافه کنید.';
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, msg, kb).then(() => {
                addLog('outgoing', `Product creation blocked due to zero active shipping methods. Redirected to shipping management.`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
              return;
            }

            userStates.set(chatId, {
              step: 'WAITING_FOR_PRODUCT_NAME',
              storeId: store.id,
              storeName: store.name,
              productImages: []
            });
            bot?.sendMessage(chatId, joinParagraphs('📦 نام محصول', 'نام محصول را وارد کنید.'), productStartKeyboard).then(() => {
              addLog('outgoing', `Started product creation flow, asked for product name`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_NAME') {
          if (text === '✅ ادامه') {
            if (currentState.productName && currentState.productName.trim() !== '') {
              currentState.step = 'WAITING_FOR_PRODUCT_TAG';
              userStates.set(chatId, currentState);
              const kb = getProductInputKeyboard(Boolean(currentState.productTag && currentState.productTag.trim() !== ''));
              bot?.sendMessage(chatId, joinParagraphs('🏷️ تگ محصول', currentState.productTag ? `مقدار فعلی: ${currentState.productTag}` : '', 'تگ محصول را وارد کنید.'), kb);
              return;
            } else {
              bot?.sendMessage(chatId, '❌ نام محصول را وارد کنید.', productStartKeyboard);
              return;
            }
          }
          const productName = text.trim();
          if (!productName) {
            bot?.sendMessage(chatId, '❌ نام محصول را وارد کنید.', productStartKeyboard).then(() => {
              addLog('outgoing', `Rejected empty product name`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (productName.length > 120) {
            bot?.sendMessage(chatId, '⚠️ نام محصول نباید بیشتر از ۱۲۰ کاراکتر باشد.', productStartKeyboard).then(() => {
              addLog('outgoing', `Rejected too long product name (${productName.length} chars)`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            // Valid product name received -> transition to WAITING_FOR_PRODUCT_TAG immediately
            userStates.set(chatId, {
              ...currentState,
              step: 'WAITING_FOR_PRODUCT_TAG',
              productName
            });
            const kb = getProductInputKeyboard(Boolean(currentState.productTag && currentState.productTag.trim() !== ''));
            bot?.sendMessage(chatId, joinParagraphs('🏷️ تگ محصول', currentState.productTag ? `مقدار فعلی: ${currentState.productTag}` : '', 'تگ محصول را وارد کنید.'), kb).then(() => {
              addLog('outgoing', `Product name recorded: "${productName}", asked for product tag`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_TAG') {
          if (text === '✅ ادامه') {
            if (currentState.productTag && currentState.productTag.trim() !== '') {
              currentState.step = 'WAITING_FOR_PRODUCT_PURCHASE_PRICE';
              userStates.set(chatId, currentState);
              const kb = getProductInputKeyboard(currentState.productPurchasePrice !== undefined && currentState.productPurchasePrice !== null);
              const pPrice = currentState.productPurchasePrice !== undefined ? formatNumber(currentState.productPurchasePrice) : '';
              bot?.sendMessage(chatId, joinParagraphs('💰 قیمت خرید', pPrice ? `مقدار فعلی: ${pPrice} تومان` : '', 'قیمت خرید محصول را به تومان وارد کنید.'), kb);
              return;
            } else {
              bot?.sendMessage(chatId, '❌ تگ محصول را وارد کنید.', productCreationKeyboard);
              return;
            }
          }
          const productTag = text.trim();
          if (!productTag) {
            bot?.sendMessage(chatId, '❌ تگ محصول را وارد کنید.', productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected empty product tag`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (productTag.length > 50) {
            bot?.sendMessage(chatId, '⚠️ تگ محصول نباید بیشتر از ۵۰ کاراکتر باشد.', productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected too long product tag (${productTag.length} chars)`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            // Valid product tag received -> transition to WAITING_FOR_PRODUCT_PURCHASE_PRICE
            userStates.set(chatId, {
              ...currentState,
              step: 'WAITING_FOR_PRODUCT_PURCHASE_PRICE',
              productTag
            });
            const kb = getProductInputKeyboard(currentState.productPurchasePrice !== undefined && currentState.productPurchasePrice !== null);
            const pPrice = currentState.productPurchasePrice !== undefined ? formatNumber(currentState.productPurchasePrice) : '';
            bot?.sendMessage(chatId, joinParagraphs('💰 قیمت خرید', pPrice ? `مقدار فعلی: ${pPrice} تومان` : '', 'قیمت خرید محصول را به تومان وارد کنید.'), kb).then(() => {
              addLog('outgoing', `Product tag recorded: "${productTag}". Asked for purchase price.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_PURCHASE_PRICE') {
          if (text === '✅ ادامه') {
            if (currentState.productPurchasePrice !== undefined && currentState.productPurchasePrice !== null) {
              currentState.step = 'WAITING_FOR_PRODUCT_SALE_PRICE';
              userStates.set(chatId, currentState);
              const kb = getProductInputKeyboard(currentState.productSalePrice !== undefined && currentState.productSalePrice !== null);
              const sPrice = currentState.productSalePrice !== undefined ? formatNumber(currentState.productSalePrice) : '';
              bot?.sendMessage(chatId, joinParagraphs('💵 قیمت فروش', sPrice ? `مقدار فعلی: ${sPrice} تومان` : '', 'قیمت فروش محصول را به تومان وارد کنید.'), kb);
              return;
            } else {
              bot?.sendMessage(chatId, '❌ قیمت خرید را وارد کنید.', productCreationKeyboard);
              return;
            }
          }
          const validation = normalizeAndValidatePrice(text, true, '350000');
          if (!validation.valid) {
            bot?.sendMessage(chatId, validation.error || 'قیمت معتبر نیست.', productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected invalid purchase price: "${text}"`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const productPurchasePrice = validation.value!;
            // Transition to WAITING_FOR_PRODUCT_SALE_PRICE
            userStates.set(chatId, {
              ...currentState,
              step: 'WAITING_FOR_PRODUCT_SALE_PRICE',
              productPurchasePrice
            });
            const kb = getProductInputKeyboard(currentState.productSalePrice !== undefined && currentState.productSalePrice !== null);
            const sPrice = currentState.productSalePrice !== undefined ? formatNumber(currentState.productSalePrice) : '';
            bot?.sendMessage(chatId, joinParagraphs('💵 قیمت فروش', sPrice ? `مقدار فعلی: ${sPrice} تومان` : '', 'قیمت فروش محصول را به تومان وارد کنید.'), kb).then(() => {
              addLog('outgoing', `Purchase price recorded: ${productPurchasePrice}. Asked for sale price.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_SALE_PRICE') {
          if (text === '✅ ادامه') {
            if (currentState.productSalePrice !== undefined && currentState.productSalePrice !== null) {
              currentState.step = 'WAITING_FOR_PRODUCT_DESCRIPTION';
              userStates.set(chatId, currentState);
              const kb = getProductInputKeyboard(currentState.productDescription !== undefined && currentState.productDescription !== null && currentState.productDescription !== '', true);
              bot?.sendMessage(chatId, joinParagraphs('📝 توضیحات محصول', currentState.productDescription ? `مقدار فعلی:\n${currentState.productDescription}` : '', 'توضیحات محصول را وارد کنید.'), kb);
              return;
            } else {
              bot?.sendMessage(chatId, '❌ قیمت فروش را وارد کنید.', productCreationKeyboard);
              return;
            }
          }
          const validation = normalizeAndValidatePrice(text, false, '490000');
          if (!validation.valid) {
            bot?.sendMessage(chatId, validation.error || 'قیمت معتبر نیست.', productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected invalid sale price: "${text}"`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const productSalePrice = validation.value!;
            userStates.set(chatId, {
              ...currentState,
              step: 'WAITING_FOR_PRODUCT_DESCRIPTION',
              productSalePrice
            });
            const kb = getProductInputKeyboard(currentState.productDescription !== undefined && currentState.productDescription !== null && currentState.productDescription !== '', true);
            bot?.sendMessage(chatId, joinParagraphs('📝 توضیحات محصول', currentState.productDescription ? `مقدار فعلی:\n${currentState.productDescription}` : '', 'توضیحات محصول را وارد کنید.'), kb).then(() => {
              addLog('outgoing', `Sale price recorded: ${productSalePrice}. Asked for product description.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_DESCRIPTION') {
          if (text === '✅ ادامه') {
            currentState.step = 'WAITING_FOR_PRODUCT_STOCK';
            userStates.set(chatId, currentState);
            const kb = getProductInputKeyboard(currentState.productStock !== undefined && currentState.productStock !== null);
            bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentState.productStock !== undefined ? `مقدار فعلی: ${formatNumber(currentState.productStock)} عدد` : '', 'تعداد موجودی محصول را وارد کنید.'), kb);
            return;
          }
          if (text === '⏭️ رد کردن') {
            userStates.set(chatId, {
              ...currentState,
              step: 'WAITING_FOR_PRODUCT_STOCK',
              productDescription: null
            });
            const kb = getProductInputKeyboard(currentState.productStock !== undefined && currentState.productStock !== null);
            bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentState.productStock !== undefined ? `مقدار فعلی: ${formatNumber(currentState.productStock)} عدد` : '', 'تعداد موجودی محصول را وارد کنید.'), kb).then(() => {
              addLog('outgoing', `Product description skipped (set to null). Asked for stock.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const desc = text.trim();
            if (!desc) {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ توضیحات محصول نمی‌تواند خالی باشد.', 'متن توضیحات را وارد کنید یا گزینه رد کردن را انتخاب کنید.'), productDescriptionKeyboard).then(() => {
                addLog('outgoing', `Rejected empty product description`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            } else if (desc.length > 500) {
              bot?.sendMessage(chatId, '⚠️ توضیحات محصول نباید بیشتر از ۵۰۰ کاراکتر باشد.', productDescriptionKeyboard).then(() => {
                addLog('outgoing', `Rejected too long description (${desc.length} chars)`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            } else {
              userStates.set(chatId, {
                ...currentState,
                step: 'WAITING_FOR_PRODUCT_STOCK',
                productDescription: desc
              });
              const kb = getProductInputKeyboard(currentState.productStock !== undefined && currentState.productStock !== null);
              bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentState.productStock !== undefined ? `مقدار فعلی: ${formatNumber(currentState.productStock)} عدد` : '', 'تعداد موجودی محصول را وارد کنید.'), kb).then(() => {
                addLog('outgoing', `Product description recorded. Asked for stock.`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            }
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_STOCK') {
          if (text === '✅ ادامه') {
            if (currentState.productStock !== undefined && currentState.productStock !== null) {
              currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
              userStates.set(chatId, currentState);
              const imgCount = currentState.productImages?.length || 0;
              const promptText = getProductPhotoPrompt(imgCount);
              const kb = getProductPhotoKeyboard(imgCount);
              bot?.sendMessage(chatId, promptText, kb);
              return;
            } else {
              bot?.sendMessage(chatId, '❌ موجودی محصول را وارد کنید.', productCreationKeyboard);
              return;
            }
          }
          const validation = normalizeAndValidateStock(text);
          if (!validation.valid) {
            bot?.sendMessage(chatId, validation.error || 'موجودی معتبر نیست.', productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected invalid stock: "${text}"`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const productStock = validation.value!;
            currentState.productStock = productStock;
            currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
            currentState.productImages = currentState.productImages || [];
            userStates.set(chatId, currentState);

            const imgCount = currentState.productImages.length;
            const promptText = getProductPhotoPrompt(imgCount);
            const kb = getProductPhotoKeyboard(imgCount);
            bot?.sendMessage(
              chatId,
              promptText,
              kb
            ).then(() => {
              addLog('outgoing', `Product stock recorded: ${productStock}. Asked for product photos.`, `@${username || 'user'}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_PHOTO' || currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PHOTO') {
          const maxSize = 10 * 1024 * 1024; // 10 MB
          currentState.productImages = currentState.productImages || [];

          if (text === '🔙 بازگشت') {
            if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PHOTO') {
              currentState.step = 'PRODUCT_EDIT_IMAGES_MENU';
              userStates.set(chatId, currentState);
              sendProductEditImagesMenu(chatId, currentState, username);
              return;
            }
            currentState.step = 'WAITING_FOR_PRODUCT_STOCK';
            userStates.set(chatId, currentState);
            bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentState.productStock !== undefined ? `مقدار فعلی: ${formatNumber(currentState.productStock)} عدد` : '', 'موجودی محصول رو وارد کن.'), productCreationKeyboard);
            return;
          }

          if (text === '⏭️ رد کردن') {
            if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PHOTO') {
              currentState.step = 'PRODUCT_EDIT_MENU';
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nکدوم بخش رو میخوای تغییر بدی؟', productEditMenuKeyboard);
              return;
            }
            currentState.productImages = [];
            currentState.productShippingReturnTarget = undefined;
            currentState.returnContext = undefined;
            userStates.set(chatId, currentState);
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
            if (store) {
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
            }
            return;
          }

          if (text === '✅ ادامه') {
            if (currentState.productImages.length === 0) {
              bot?.sendMessage(chatId, 'لطفاً حداقل یک تصویر ارسال کنید یا «⏭️ رد کردن» را بزنید.', productPhotoZeroKeyboard);
              return;
            }
            if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PHOTO') {
              currentState.step = 'PRODUCT_EDIT_MENU';
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nکدوم بخش رو میخوای تغییر بدی؟', productEditMenuKeyboard);
              return;
            }
            currentState.productShippingReturnTarget = undefined;
            currentState.returnContext = undefined;
            userStates.set(chatId, currentState);
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
            if (store) {
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
            }
            return;
          }

          let fileId: string | undefined;
          let fileUniqueId: string | undefined;
          let fileSize: number | undefined;

          if (msg.photo && msg.photo.length > 0) {
            let bestPhoto = msg.photo[0];
            for (const p of msg.photo) {
              const currentScore = (p.width || 0) * (p.height || 0) || p.file_size || 0;
              const bestScore = (bestPhoto.width || 0) * (bestPhoto.height || 0) || bestPhoto.file_size || 0;
              if (currentScore > bestScore) {
                bestPhoto = p;
              }
            }
            fileId = bestPhoto.file_id;
            fileUniqueId = bestPhoto.file_unique_id;
            fileSize = bestPhoto.file_size;
          } else if (msg.document) {
            const kb = currentState.productImages.length === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
            bot?.sendMessage(chatId, '⚠️ لطفاً تصویر را به صورت عکس ارسال کنید.', kb);
            return;
          }

          if (fileId && fileUniqueId) {
            const kb = currentState.productImages.length === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
            if (fileSize && fileSize > maxSize) {
              bot?.sendMessage(chatId, 'حجم عکس زیاده.\nلطفاً تصویری حداکثر ۱۰ مگابایت بفرست.', kb);
              return;
            }

            const alreadyExists = currentState.productImages.some(img => img.fileUniqueId === fileUniqueId);
            if (alreadyExists) {
              bot?.sendMessage(chatId, '⚠️ این عکس قبلاً اضافه شده است.', kb);
              return;
            }

            if (currentState.productImages.length >= 5) {
              bot?.sendMessage(chatId, '⚠️ حداکثر 5 تصویر میتونی اضافه کنی.', productPhotoWithImagesKeyboard);
              return;
            }

            currentState.productImages.push({ fileId, fileUniqueId });
            userStates.set(chatId, currentState);

            const count = currentState.productImages.length;
            bot?.sendMessage(chatId, `📸 ${formatNumber(count)} از 5 تصویر اضافه شد.`, productPhotoWithImagesKeyboard).then(() => {
              addLog('outgoing', `Added product image ${count}/5`, `@${username || 'user'}`);
            }).catch(err => addLog('system', `Error sending message: ${err.message}`));
          } else {
            const kb = currentState.productImages.length === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
            bot?.sendMessage(chatId, 'لطفاً تصویر محصول را بفرست.', kb);
          }
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE') {
          const userStores = await getStoresForTelegramUser(telegramId);
          const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
          if (!store) {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
            return;
          }

          if (text === '➕ ثبت روش ارسال') {
            userStates.set(chatId, {
              step: 'WAITING_FOR_SHIPPING_METHOD_NAME',
              storeId: store.id,
              storeName: store.name,
              returnContext: 'PRODUCT_PUBLISH_SHIPPING',
              productDraft: { ...currentState },
              shippingDraft: {}
            });
            bot?.sendMessage(chatId, joinParagraphs('🚚 نام روش ارسال', 'اسم روش ارسال رو وارد کن.', 'مثلاً: پست پیشتاز'), productCreationKeyboard);
            return;
          }

          if (text === '🔙 بازگشت') {
            if (currentState.returnContext === 'PRODUCT_PREVIEW_EDIT' || currentState.productShippingReturnTarget === 'PRODUCT_PREVIEW') {
              currentState.productShippingReturnTarget = undefined;
              currentState.returnContext = undefined;
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
              return;
            }
            currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
            userStates.set(chatId, currentState);
            const imgCount = currentState.productImages?.length || 0;
            const photoKb = imgCount === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
            bot?.sendMessage(
              chatId,
              joinParagraphs(
                '📸 تصاویر محصول',
                'میتونی تا 5 تصویر برای محصول بفرستی.'
              ),
              photoKb
            );
            return;
          }

          if (text === '❌ انصراف') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ساخت محصول لغو شد.', sellerMenuKeyboard);
            return;
          }

          if (text === 'تمام روش‌ها') {
            currentState.productShippingMode = 'ALL_ACTIVE';
            currentState.productShippingMethodIds = [];
            userStates.set(chatId, currentState);

            if (currentState.returnContext === 'PRODUCT_PREVIEW_EDIT') {
              currentState.returnContext = undefined;
              currentState.productShippingReturnTarget = undefined;
              currentState.step = 'PRODUCT_EDIT_MENU';
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nکدوم بخش رو میخوای تغییر بدی؟', productEditMenuKeyboard);
              return;
            }

            if (currentState.productShippingReturnTarget === 'PRODUCT_PREVIEW') {
              currentState.productShippingReturnTarget = undefined;
              currentState.returnContext = undefined;
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
              return;
            }

            await sendProductPreview(chatId, telegramId, store.id, currentState, username);
            return;
          }

          if (text === 'انتخاب روش خاص') {
            if (currentState.productShippingMode !== 'SELECTED') {
              currentState.productShippingMode = 'SELECTED';
              currentState.productShippingMethodIds = [];
            }
            userStates.set(chatId, currentState);
            await sendProductShippingSelection(chatId, telegramId, store.id, currentState, username);
            return;
          }

          bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          await sendProductShippingChoice(chatId, telegramId, store.id, currentState, username);
        } else if (currentState.step === 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION') {
          const userStores = await getStoresForTelegramUser(telegramId);
          const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
          if (!store) {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
            return;
          }

          if (text === '🔙 بازگشت') {
            await sendProductShippingChoice(chatId, telegramId, store.id, currentState, username);
            return;
          }

          if (text === '❌ انصراف') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ساخت محصول لغو شد.', sellerMenuKeyboard);
            return;
          }

          if (text === '➕ افزودن روش ارسال') {
            userStates.set(chatId, {
              step: 'WAITING_FOR_SHIPPING_METHOD_NAME',
              storeId: store.id,
              storeName: store.name,
              returnContext: 'PRODUCT_SHIPPING_SELECTION',
              returnToProductCreation: true,
              productDraft: {
                storeId: store.id,
                storeName: store.name,
                productName: currentState.productName,
                productTag: currentState.productTag,
                productPurchasePrice: currentState.productPurchasePrice,
                productSalePrice: currentState.productSalePrice,
                productDescription: currentState.productDescription,
                productStock: currentState.productStock,
                productImages: currentState.productImages,
                productPhotoFileId: currentState.productPhotoFileId,
                productPhotoFileUniqueId: currentState.productPhotoFileUniqueId,
                productShippingMode: currentState.productShippingMode,
                productShippingMethodIds: currentState.productShippingMethodIds || [],
                productShippingReturnTarget: currentState.productShippingReturnTarget || 'PRODUCT_CREATION'
              },
              shippingDraft: {}
            });
            bot?.sendMessage(chatId, joinParagraphs('🚚 نام روش ارسال', 'اسم روش ارسال رو وارد کن.', 'مثلاً: پست پیشتاز'), productCreationKeyboard);
            return;
          }

          if (text === '✅ ادامه') {
            const selectedIds = currentState.productShippingMethodIds || [];
            if (selectedIds.length === 0) {
              bot?.sendMessage(chatId, '⚠️ حداقل یک روش ارسال باید انتخاب شود.');
              await sendProductShippingSelection(chatId, telegramId, store.id, currentState, username);
              return;
            }

            // Re-verify ownership and active status from DB
            const verifyMethods = await pool.query(
              `SELECT id FROM shipping_methods WHERE store_id = $1 AND is_active = true AND id = ANY($2::int[])`,
              [store.id, selectedIds]
            );
            const validRows = verifyMethods.rows as Array<{ id: number }>;
            const validIds = validRows.map(r => r.id);

            if (validIds.length === 0) {
              bot?.sendMessage(chatId, '⚠️ روش‌های ارسال انتخابی دیگر فعال نیستند.');
              await sendProductShippingSelection(chatId, telegramId, store.id, currentState, username);
              return;
            }

            currentState.productShippingMethodIds = validIds;

            if (currentState.returnContext === 'PRODUCT_PREVIEW_EDIT') {
              currentState.returnContext = undefined;
              currentState.productShippingReturnTarget = undefined;
              currentState.step = 'PRODUCT_EDIT_MENU';
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nکدوم بخش رو میخوای تغییر بدی؟', productEditMenuKeyboard);
              return;
            }

            if (currentState.productShippingReturnTarget === 'PRODUCT_PREVIEW') {
              currentState.productShippingReturnTarget = undefined;
              currentState.returnContext = undefined;
              await sendProductPreview(chatId, telegramId, store.id, currentState, username);
              return;
            }

            await sendProductPreview(chatId, telegramId, store.id, currentState, username);
            return;
          }

          const methods = await pool.query(
            `SELECT id, name FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
            [store.id]
          );
          const activeMethods = methods.rows as Array<{ id: number; name: string }>;
          const matchedMethod = activeMethods.find(m => m.name === text);

          if (matchedMethod) {
            currentState.productShippingMethodIds = currentState.productShippingMethodIds || [];
            if (currentState.productShippingMethodIds.includes(matchedMethod.id)) {
              currentState.productShippingMethodIds = currentState.productShippingMethodIds.filter(id => id !== matchedMethod.id);
            } else {
              currentState.productShippingMethodIds.push(matchedMethod.id);
            }
            userStates.set(chatId, currentState);
            await sendProductShippingSelection(chatId, telegramId, store.id, currentState, username);
            return;
          }

          bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          await sendProductShippingSelection(chatId, telegramId, store.id, currentState, username);
        } else if (currentState.step === 'PRODUCT_PREVIEW') {
          const userStores = await getStoresForTelegramUser(telegramId);
          const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
          if (!store) {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
            return;
          }

          if (text === '✅ ثبت محصول') {
            if (currentState.isPublishing) {
              bot?.sendMessage(chatId, '⏳ درخواست ثبت محصول شما در حال پردازش است، لطفاً کمی صبر کنید.');
              return;
            }
            currentState.isPublishing = true;
            userStates.set(chatId, currentState);

            const userStores = await getStoresForTelegramUser(telegramId);
            const verifiedStore = userStores.find(s => s.id === currentState.storeId);
            if (!verifiedStore) {
              currentState.isPublishing = undefined;
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '⚠️ فروشگاه نامعتبر است یا به آن دسترسی ندارید.', sellerMenuKeyboard);
              return;
            }

            const activeMethodsRes = await pool.query(
              `SELECT id FROM shipping_methods WHERE store_id = $1 AND is_active = true`,
              [verifiedStore.id]
            );
            if (activeMethodsRes.rows.length === 0) {
              currentState.isPublishing = undefined;
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '🚚 برای انتشار محصول، حداقل یک روش ارسال فعال برای فروشگاهتون داشته باشید.');
              await sendProductPreview(chatId, telegramId, verifiedStore.id, currentState, username);
              return;
            }

            const name = currentState.productName;
            const tag = currentState.productTag;
            const purchasePrice = currentState.productPurchasePrice;
            const salePrice = currentState.productSalePrice;
            const stock = currentState.productStock;

            if (!name || tag === undefined || purchasePrice === undefined || salePrice === undefined || stock === undefined) {
              currentState.isPublishing = undefined;
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '⚠️ اطلاعات محصول ناقص است. لطفاً دوباره بررسی کنید.');
              await sendProductPreview(chatId, telegramId, verifiedStore.id, currentState, username);
              return;
            }

            const images = currentState.productImages || [];
            if (images.length > 5) {
              currentState.isPublishing = undefined;
              userStates.set(chatId, currentState);
              bot?.sendMessage(chatId, '⚠️ تعداد تصاویر نمی‌تواند بیشتر از ۵ عدد باشد.');
              await sendProductPreview(chatId, telegramId, verifiedStore.id, currentState, username);
              return;
            }

            const client = await pool.connect();
            try {
              await client.query('BEGIN');

              // Generate crypto-strong public_id
              const publicId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36);

              // Insert Product
              const productRes = await client.query(
                `INSERT INTO products (store_id, public_id, name, tag, purchase_price, sale_price, description, stock, shipping_mode, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
                 RETURNING id`,
                [
                  verifiedStore.id,
                  publicId,
                  name,
                  tag,
                  purchasePrice,
                  salePrice,
                  currentState.productDescription || null,
                  stock,
                  'ALL_ACTIVE'
                ]
              );
              const productId = productRes.rows[0].id;

              // Insert Images with 0-based sort_order
              for (let i = 0; i < images.length; i++) {
                const img = images[i];
                if (img.fileId && img.fileUniqueId) {
                  let imageData: Buffer | null = null;
                  try {
                    const file = await sellerBot?.getFile(img.fileId);
                    if (file && file.file_path) {
                      const fileUrl = `https://api.telegram.org/file/bot${SELLER_TOKEN}/${file.file_path}`;
                      const resp = await fetch(fileUrl, { signal: AbortSignal.timeout(15_000) });
                      if (resp.ok) {
                        const arrayBuf = await resp.arrayBuffer();
                        imageData = Buffer.from(arrayBuf);
                      }
                    }
                  } catch (dlErr: any) {
                    console.error('Error downloading product image from Telegram:', dlErr.message);
                  }

                  await client.query(
                    `INSERT INTO product_images (product_id, telegram_file_id, telegram_file_unique_id, sort_order, image_data)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [productId, img.fileId, img.fileUniqueId, i, imageData]
                  );
                }
              }

              await client.query('COMMIT');

              const orderBotInfo = orderBot ? await orderBot.getMe().catch(() => null) : null;
              const orderHandle = orderBotInfo?.username || orderBotHandle;
              const productLink = `https://t.me/${orderHandle}?start=p_${publicId}`;
              const successText = `✅ محصول شما با موفقیت در فروشگاه ثبت شد!\n\n🔗 لینک اختصاصی محصول:\n${productLink}`;

              // Clear draft state and reset step
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(
                chatId,
                successText,
                sellerMenuKeyboard
              );
            } catch (pubErr: any) {
              await client.query('ROLLBACK').catch(() => {});
              currentState.isPublishing = undefined;
              userStates.set(chatId, currentState);
              console.error('Error publishing product:', pubErr.message);
              bot?.sendMessage(
                chatId,
                '⚠️ خطایی در ثبت نهایی محصول رخ داد. لطفاً دوباره تلاش کنید.',
                sellerMenuKeyboard
              );
            } finally {
              client.release();
            }
            return;
          }

          if (text === '✏️ ویرایش') {
            currentState.step = 'PRODUCT_EDIT_MENU';
            userStates.set(chatId, currentState);
            bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nبخش مورد نظر را برای ویرایش انتخاب کنید.', productEditMenuKeyboard);
            return;
          }

          if (text === '🔙 بازگشت') {
            currentState.step = 'WAITING_FOR_PRODUCT_PHOTO';
            currentState.productShippingReturnTarget = undefined;
            currentState.returnContext = undefined;
            userStates.set(chatId, currentState);
            const imgCount = currentState.productImages?.length || 0;
            const photoKb = imgCount === 0 ? productPhotoZeroKeyboard : productPhotoWithImagesKeyboard;
            bot?.sendMessage(
              chatId,
              joinParagraphs(
                '📸 تصاویر محصول',
                'میتونی تا 5 تصویر برای محصول بفرستی.'
              ),
              photoKb
            );
            return;
          }

          if (text === '❌ انصراف') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ساخت محصول لغو شد.', sellerMenuKeyboard);
            return;
          }

          bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          sendProductPreview(chatId, telegramId, store.id, currentState, username);
        } else if (currentState.step === 'PRODUCT_EDIT_MENU') {
          const userStores = await getStoresForTelegramUser(telegramId);
          const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
          if (!store) {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
            return;
          }

          if (text === '📦 نام') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_NAME';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productName ? `نام فعلی: ${currentState.productName}` : '';
            bot?.sendMessage(chatId, joinParagraphs('📦 نام محصول', currentVal, 'نام جدید محصول را وارد کنید.'), productCreationKeyboard);
            return;
          }
          if (text === '🏷️ تگ') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_TAG';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productTag ? `تگ فعلی: ${currentState.productTag}` : '';
            bot?.sendMessage(chatId, joinParagraphs('🏷️ تگ محصول', currentVal, 'تگ جدید محصول را وارد کنید.'), productCreationKeyboard);
            return;
          }
          if (text === '💰 قیمت خرید') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_PURCHASE_PRICE';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productPurchasePrice !== undefined && currentState.productPurchasePrice !== null ? `قیمت خرید فعلی: ${formatNumber(currentState.productPurchasePrice)} تومان` : '';
            bot?.sendMessage(chatId, joinParagraphs('💰 قیمت خرید', currentVal, 'قیمت خرید جدید را به تومان وارد کنید.'), productCreationKeyboard);
            return;
          }
          if (text === '💵 قیمت فروش') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_SALE_PRICE';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productSalePrice !== undefined && currentState.productSalePrice !== null ? `قیمت فروش فعلی: ${formatNumber(currentState.productSalePrice)} تومان` : '';
            bot?.sendMessage(chatId, joinParagraphs('💵 قیمت فروش', currentVal, 'قیمت فروش جدید را به تومان وارد کنید.'), productCreationKeyboard);
            return;
          }
          if (text === '📝 توضیحات') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_DESCRIPTION';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productDescription ? `توضیحات فعلی:\n${currentState.productDescription}` : 'توضیحات فعلی: ثبت نشده';
            bot?.sendMessage(chatId, joinParagraphs('📝 توضیحات محصول', currentVal, 'توضیحات جدید محصول را وارد کنید یا برای حذف توضیحات، گزینه رد کردن را انتخاب کنید.'), productDescriptionKeyboard);
            return;
          }
          if (text === '📊 موجودی') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_STOCK';
            userStates.set(chatId, currentState);
            const currentVal = currentState.productStock !== undefined && currentState.productStock !== null ? `موجودی فعلی: ${formatNumber(currentState.productStock)} عدد` : '';
            bot?.sendMessage(chatId, joinParagraphs('📦 موجودی محصول', currentVal, 'موجودی جدید محصول را وارد کنید.'), productCreationKeyboard);
            return;
          }
          if (text === '📸 عکس' || text === '📸 تصاویر') {
            currentState.step = 'PRODUCT_EDIT_IMAGES_MENU';
            currentState.returnContext = 'PRODUCT_PREVIEW_EDIT';
            userStates.set(chatId, currentState);
            sendProductEditImagesMenu(chatId, currentState, username);
            return;
          }
          if (text === '🔙 بازگشت به پیش‌نمایش' || text === '🔙 بازگشت') {
            sendProductPreview(chatId, telegramId, store.id, currentState, username);
            return;
          }
          if (text === '❌ انصراف') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ویرایش محصول لغو شد.', sellerMenuKeyboard);
            return;
          }

          bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nبخش مورد نظر را برای ویرایش انتخاب کنید.', productEditMenuKeyboard);
        } else if (currentState.step === 'PRODUCT_EDIT_IMAGES_MENU') {
          if (text === '➕ افزودن تصویر') {
            currentState.step = 'WAITING_FOR_EDIT_PRODUCT_PHOTO';
            userStates.set(chatId, currentState);
            const imgCount = currentState.productImages?.length || 0;
            const promptText = getProductPhotoPrompt(imgCount);
            const photoKb = getProductPhotoKeyboard(imgCount);
            bot?.sendMessage(chatId, promptText, photoKb);
            return;
          }
          if (text === '🗑 حذف همه تصاویر') {
            currentState.productImages = [];
            currentState.productPhotoFileId = null;
            currentState.productPhotoFileUniqueId = null;
            userStates.set(chatId, currentState);
            bot?.sendMessage(chatId, '🗑 تمام تصاویر حذف شدند.');
            if (currentState.returnContext === 'PRODUCT_PREVIEW_EDIT') {
              currentState.returnContext = undefined;
              await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
            } else {
              sendProductEditImagesMenu(chatId, currentState, username);
            }
            return;
          }
          if (text === '🔙 بازگشت به پیش‌نمایش' || text === '🔙 بازگشت به ویرایش' || text === '🔙 بازگشت') {
            currentState.step = 'PRODUCT_EDIT_MENU';
            userStates.set(chatId, currentState);
            bot?.sendMessage(chatId, '✏️ ویرایش محصول\n\nبخش مورد نظر را برای ویرایش انتخاب کنید.', productEditMenuKeyboard);
            return;
          }
          if (text === '❌ انصراف') {
            userStates.set(chatId, { step: 'NONE' });
            bot?.sendMessage(chatId, 'ویرایش محصول لغو شد.', sellerMenuKeyboard);
            return;
          }
          bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          return;
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_NAME') {
          const trimmedName = text.trim();
          if (trimmedName === '') {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ نام محصول نمی‌تواند خالی باشد.', 'لطفاً نام محصول را وارد کنید.'), productCreationKeyboard);
          } else if (trimmedName.length > 150) {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ نام محصول طولانی است.', 'لطفاً حداکثر ۱۵۰ کاراکتر وارد کنید.'), productCreationKeyboard);
          } else {
            currentState.productName = trimmedName;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_TAG') {
          const trimmedTag = text.trim();
          if (trimmedTag === '') {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ تگ محصول نمی‌تواند خالی باشد.', 'لطفاً تگ محصول را وارد کنید.'), productCreationKeyboard);
          } else if (trimmedTag.length > 50) {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ تگ محصول طولانی است.', 'لطفاً حداکثر ۵۰ کاراکتر وارد کنید.'), productCreationKeyboard);
          } else {
            currentState.productTag = trimmedTag;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PURCHASE_PRICE') {
          const validation = normalizeAndValidatePrice(text, true, '300000');
          if (!validation.valid || validation.value === undefined) {
            bot?.sendMessage(chatId, validation.error || 'قیمت خرید معتبر نیست.', productCreationKeyboard);
          } else {
            currentState.productPurchasePrice = validation.value;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_SALE_PRICE') {
          const validation = normalizeAndValidatePrice(text, false, '450000');
          if (!validation.valid || validation.value === undefined) {
            bot?.sendMessage(chatId, validation.error || 'قیمت فروش معتبر نیست.', productCreationKeyboard);
          } else {
            currentState.productSalePrice = validation.value;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_DESCRIPTION') {
          if (text === '⏭️ رد کردن') {
            currentState.productDescription = null;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          } else {
            const desc = text.trim();
            if (!desc) {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ توضیحات محصول نمی‌تواند خالی باشد.', 'متن توضیحات را وارد کنید یا گزینه رد کردن را انتخاب کنید.'), productDescriptionKeyboard);
            } else if (desc.length > 500) {
              bot?.sendMessage(chatId, '⚠️ توضیحات محصول نباید بیشتر از ۵۰۰ کاراکتر باشد.', productDescriptionKeyboard);
            } else {
              currentState.productDescription = desc;
              await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
            }
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_STOCK') {
          const validation = normalizeAndValidateStock(text);
          if (!validation.valid || validation.value === undefined) {
            bot?.sendMessage(chatId, validation.error || 'موجودی معتبر نیست.', productCreationKeyboard);
          } else {
            currentState.productStock = validation.value;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_PRODUCT_PHOTO') {
          const maxSize = 10 * 1024 * 1024; // 10 MB
          if (text === '⏭️ رد کردن') {
            currentState.productPhotoFileId = null;
            currentState.productPhotoFileUniqueId = null;
            await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
          } else if (msg.photo && msg.photo.length > 0) {
            let bestPhoto = msg.photo[0];
            for (const p of msg.photo) {
              const currentScore = (p.width || 0) * (p.height || 0) || p.file_size || 0;
              const bestScore = (bestPhoto.width || 0) * (bestPhoto.height || 0) || bestPhoto.file_size || 0;
              if (currentScore > bestScore) {
                bestPhoto = p;
              }
            }
            if (bestPhoto.file_size && bestPhoto.file_size > maxSize) {
              bot?.sendMessage(chatId, '⚠️ حجم عکس زیاد است.\nلطفاً تصویری حداکثر ۱۰ مگابایت ارسال کنید.', productDescriptionKeyboard);
            } else {
              currentState.productPhotoFileId = bestPhoto.file_id;
              currentState.productPhotoFileUniqueId = bestPhoto.file_unique_id || null;
              await sendProductPreview(chatId, telegramId, currentState.storeId || 1, currentState, username);
            }
          } else if (msg.document) {
            bot?.sendMessage(chatId, '⚠️ لطفاً تصویر را به صورت عکس ارسال کنید.', productDescriptionKeyboard);
          } else {
            bot?.sendMessage(chatId, 'لطفاً عکس محصول را ارسال کنید یا گزینه رد کردن را انتخاب کنید.', productDescriptionKeyboard);
          }
        } else if (currentState.step === 'SHIPPING_METHODS') {
          if (text === '✅ ادامه انتشار محصول') {
            const storeId = currentState.storeId;
            if (!storeId) {
              bot?.sendMessage(chatId, '⚠️ فروشگاه یافت نشد.', sellerMenuKeyboard);
              return;
            }
            const activeRes = await pool.query(
              `SELECT id FROM shipping_methods WHERE store_id = $1 AND is_active = true`,
              [storeId]
            );
            if (activeRes.rows.length === 0) {
              bot?.sendMessage(chatId, 'برای انتشار محصول، حداقل یک روش ارسال فعال داشته باشید.');
              const methods = await getShippingMethodsForStore(storeId);
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyProductPublishKeyboard : shippingMethodsWithManagementProductPublishKeyboard;
              bot?.sendMessage(chatId, msg, kb);
              return;
            }

            const pDraft = currentState.productDraft;
            if (pDraft && pDraft.productName && pDraft.productName.trim() !== '') {
              const restoredState: UserState = {
                step: 'PRODUCT_PREVIEW',
                storeId: pDraft.storeId || storeId,
                storeName: pDraft.storeName || currentState.storeName,
                productName: pDraft.productName,
                productTag: pDraft.productTag,
                productPurchasePrice: pDraft.productPurchasePrice,
                productSalePrice: pDraft.productSalePrice,
                productDescription: pDraft.productDescription,
                productStock: pDraft.productStock,
                productImages: pDraft.productImages || []
              };
              userStates.set(chatId, restoredState);
              await sendProductPreview(chatId, telegramId, restoredState.storeId!, restoredState, username);
            } else {
              userStates.set(chatId, {
                step: 'WAITING_FOR_PRODUCT_NAME',
                storeId: storeId,
                storeName: currentState.storeName,
                productImages: []
              });
              bot?.sendMessage(chatId, joinParagraphs('📦 نام محصول', 'اسم محصول رو وارد کن.', 'مثلاً: تیشرت نخی سفید'), productStartKeyboard);
            }
            return;
          }

          const storeId = currentState.storeId;
          let methods: any[] = [];
          if (storeId) {
            methods = await getShippingMethodsForStore(storeId);
          } else {
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              methods = await getShippingMethodsForStore(userStores[0].id);
            }
          }
          const msg = formatShippingMethodsMessage(methods);
          const kb = currentState.returnContext === 'PRODUCT_PUBLISH_SHIPPING'
            ? (methods.length === 0 ? shippingMethodsEmptyProductPublishKeyboard : shippingMethodsWithManagementProductPublishKeyboard)
            : (methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard);
          bot?.sendMessage(chatId, msg, kb).then(() => {
            addLog('outgoing', `Sent shipping methods reminder`, `@${username || firstName}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if (currentState.step === 'WAITING_FOR_SHIPPING_METHOD_NAME') {
          const trimmedName = text.trim();
          if (trimmedName === '') {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ اسم روش ارسال نمی‌تواند خالی باشد.', 'لطفاً یک نام وارد کن.'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected empty shipping method name`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (trimmedName.length > 100) {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ اسم روش ارسال خیلی طولانیه.', 'لطفاً حداکثر ۱۰۰ کاراکتر وارد کن.'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected too long shipping method name (>100 chars)`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const sDraft = currentState.shippingDraft || {};
            sDraft.shippingMethodName = trimmedName;
            userStates.set(chatId, {
              step: 'WAITING_FOR_SHIPPING_METHOD_PRICE',
              storeId: currentState.storeId,
              storeName: currentState.storeName,
              returnContext: currentState.returnContext,
              returnToProductCreation: currentState.returnToProductCreation,
              productDraft: currentState.productDraft,
              shippingDraft: sDraft,
              shippingMethodName: trimmedName
            });
            bot?.sendMessage(chatId, joinParagraphs('💰 هزینه ارسال', 'هزینه این روش ارسال رو به تومان وارد کن.', 'برای ارسال رایگان، عدد ۰ رو بفرست.'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Shipping method name saved: "${trimmedName}". Requested shipping method price.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_SHIPPING_METHOD_PRICE') {
          const priceRes = normalizeAndValidatePrice(text, true, '70000');
          if (!priceRes.valid || priceRes.value === undefined) {
            bot?.sendMessage(chatId, priceRes.error || joinParagraphs('⚠️ هزینه ارسال معتبر نیست.', 'لطفاً مبلغ رو به تومان و فقط به‌صورت عدد وارد کن.', 'مثال: 70000'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected invalid shipping method price input`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (priceRes.value > 1000000000) {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ هزینه ارسال معتبر نیست.', 'مبلغ نمی‌تواند بیشتر از ۱,۰۰۰,۰۰۰,۰۰۰ تومان باشد.', 'مثال: 70000'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected too large shipping method price (>1,000,000,000)`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const price = priceRes.value;
            const sDraft = currentState.shippingDraft || {};
            sDraft.shippingMethodPrice = price;
            userStates.set(chatId, {
              step: 'WAITING_FOR_SHIPPING_METHOD_DELIVERY_TIME',
              storeId: currentState.storeId,
              storeName: currentState.storeName,
              returnContext: currentState.returnContext,
              returnToProductCreation: currentState.returnToProductCreation,
              productDraft: currentState.productDraft,
              shippingDraft: sDraft,
              shippingMethodName: sDraft.shippingMethodName || currentState.shippingMethodName,
              shippingMethodPrice: price
            });
            bot?.sendMessage(chatId, joinParagraphs('⏱ زمان تحویل', 'زمان تقریبی تحویل سفارش رو وارد کن.', 'مثلاً: ۲ تا ۴ روز کاری'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Shipping method price saved: ${price}. Requested delivery time.`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (currentState.step === 'WAITING_FOR_SHIPPING_METHOD_DELIVERY_TIME') {
          const trimmedDelivery = text.trim();
          if (trimmedDelivery === '') {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ زمان تحویل نمی‌تواند خالی باشد.', 'لطفاً زمان تقریبی را وارد کن.'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected empty shipping method delivery time`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else if (trimmedDelivery.length > 100) {
            bot?.sendMessage(chatId, joinParagraphs('⚠️ زمان تحویل خیلی طولانیه.', 'لطفاً حداکثر ۱۰۰ کاراکتر وارد کن.'), productCreationKeyboard).then(() => {
              addLog('outgoing', `Rejected too long shipping method delivery time (>100 chars)`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            // Re-verify ownership from PostgreSQL real database before INSERT
            const userStores = await getStoresForTelegramUser(telegramId);
            const validStore = userStores.find(s => s.id === currentState.storeId);
            if (!validStore) {
              userStates.delete(chatId);
              bot?.sendMessage(chatId, '⚠️ خطا در احراز هویت فروشگاه. لطفاً دوباره تلاش کنید.', sellerMenuKeyboard).then(() => {
                addLog('outgoing', `Authorization failed during shipping method insert`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            } else {
              try {
                const sDraft = currentState.shippingDraft || {};
                const smName = sDraft.shippingMethodName || currentState.shippingMethodName;
                const smPrice = sDraft.shippingMethodPrice !== undefined ? sDraft.shippingMethodPrice : currentState.shippingMethodPrice;

                // Parameterized INSERT into shipping_methods
                await pool.query(
                  `INSERT INTO shipping_methods (store_id, name, price, delivery_time) VALUES ($1, $2, $3, $4)`,
                  [validStore.id, smName, smPrice, trimmedDelivery]
                );

                if (currentState.returnContext === 'PRODUCT_PUBLISH_SHIPPING') {
                  userStates.set(chatId, {
                    step: 'SHIPPING_METHODS',
                    storeId: validStore.id,
                    storeName: validStore.name,
                    returnContext: 'PRODUCT_PUBLISH_SHIPPING',
                    productDraft: currentState.productDraft
                  });
                  const methods = await getShippingMethodsForStore(validStore.id);
                  const listMsg = `✅ روش ارسال با موفقیت ساخته شد.\n\n` + formatShippingMethodsMessage(methods);
                  const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementProductPublishKeyboard;
                  bot?.sendMessage(chatId, listMsg, kb).then(() => {
                    addLog('outgoing', `Shipping method successfully created during product publish prerequisite`, `@${username || firstName}`);
                  }).catch((err) => {
                    addLog('system', `Error sending message: ${err.message}`);
                  });
                  return;
                }

                if (currentState.returnContext === 'PRODUCT_SHIPPING_SELECTION' || currentState.returnToProductCreation) {
                  const pDraft = currentState.productDraft || currentState;
                  const returnCtx = currentState.returnContext;
                  const restoredState: UserState = {
                    step: returnCtx === 'PRODUCT_CREATION_SHIPPING' ? 'WAITING_FOR_PRODUCT_SHIPPING_CHOICE' : 'WAITING_FOR_PRODUCT_SHIPPING_SELECTION',
                    storeId: validStore.id,
                    storeName: validStore.name,
                    productName: pDraft.productName,
                    productTag: pDraft.productTag,
                    productPurchasePrice: pDraft.productPurchasePrice,
                    productSalePrice: pDraft.productSalePrice,
                    productDescription: pDraft.productDescription,
                    productStock: pDraft.productStock,
                    productImages: pDraft.productImages,
                    productPhotoFileId: pDraft.productPhotoFileId,
                    productPhotoFileUniqueId: pDraft.productPhotoFileUniqueId,
                    productShippingMode: pDraft.productShippingMode,
                    productShippingMethodIds: pDraft.productShippingMethodIds || [],
                    selectedShippingMethodIds: pDraft.selectedShippingMethodIds || []
                  };
                  userStates.set(chatId, restoredState);
                  if (returnCtx === 'PRODUCT_CREATION_SHIPPING') {
                    sendProductShippingChoice(chatId, telegramId, validStore.id, restoredState, username);
                  } else {
                    sendProductShippingSelection(chatId, telegramId, validStore.id, restoredState, username);
                  }
                  return;
                }

                // Success: clear draft state, set step to SHIPPING_METHODS, fetch methods, and show success + list
                userStates.set(chatId, {
                  step: 'SHIPPING_METHODS',
                  storeId: validStore.id,
                  storeName: validStore.name
                });

                const methods = await getShippingMethodsForStore(validStore.id);
                const listMsg = `✅ روش ارسال با موفقیت ساخته شد.\n\n` + formatShippingMethodsMessage(methods);
                const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;

                bot?.sendMessage(chatId, listMsg, kb).then(() => {
                  addLog('outgoing', `Shipping method successfully created and persisted to database`, `@${username || firstName}`);
                }).catch((err) => {
                  addLog('system', `Error sending message: ${err.message}`);
                });
              } catch (err: any) {
                console.error('Error inserting shipping method into DB:', err.message);
                // Database failure: retain draft, do NOT clear draft state
                bot?.sendMessage(chatId, 'ثبت روش ارسال انجام نشد.\nلطفاً دوباره تلاش کن.', productCreationKeyboard).then(() => {
                  addLog('outgoing', `Database insert failed for shipping method, draft retained`, `@${username || firstName}`);
                }).catch((err) => {
                  addLog('system', `Error sending message: ${err.message}`);
                });
              }
            }
          }
        } else if (currentState.step === 'SHIPPING_METHODS_MANAGEMENT_LIST') {
          if (text === '🔙 بازگشت') {
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
              const msg = formatShippingMethodsMessage(methods);
              const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, msg, kb);
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else {
            const cleanText = text.replace(/^📦\s*/, '').trim();
            const options = currentState.shippingMethodOptions || [];
            const matchedOpt = options.find(o => o.name === cleanText || `📦 ${o.name}` === text);
            if (!matchedOpt) {
              bot?.sendMessage(chatId, '❌ روش ارسال نامعتبر است. لطفاً از منو انتخاب کنید.');
            } else {
              const userStores = await getStoresForTelegramUser(telegramId);
              const store = userStores.find(s => s.id === currentState.storeId);
              if (!store) {
                userStates.delete(chatId);
                bot?.sendMessage(chatId, '⚠️ خطا در احراز هویت فروشگاه.', sellerMenuKeyboard);
              } else {
                try {
                  const res = await pool.query(
                    `SELECT id, name, price, delivery_time, is_active FROM shipping_methods WHERE id = $1 AND store_id = $2`,
                    [matchedOpt.id, store.id]
                  );
                  if (res.rows.length === 0) {
                    bot?.sendMessage(chatId, '❌ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', shippingMethodsEmptyKeyboard);
                  } else {
                    const method = res.rows[0];
                    userStates.set(chatId, {
                      step: 'SHIPPING_METHOD_DETAIL',
                      storeId: store.id,
                      storeName: store.name,
                      selectedShippingMethodId: method.id,
                      shippingMethodOptions: options
                    });
                    sendShippingMethodDetail(chatId, method, username);
                  }
                } catch (err: any) {
                  console.error('Error fetching method detail:', err.message);
                  bot?.sendMessage(chatId, 'خطایی رخ داد. لطفاً دوباره تلاش کنید.');
                }
              }
            }
          }
        } else if (currentState.step === 'SHIPPING_METHOD_DETAIL') {
          if (text === '🔙 بازگشت') {
            const userStores = await getStoresForTelegramUser(telegramId);
            const store = userStores.find(s => s.id === currentState.storeId) || userStores[0];
            if (store) {
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (text === '✏️ ویرایش') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            userStates.set(chatId, {
              step: 'SHIPPING_METHOD_EDIT_MENU',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const editMenuMsg = joinParagraphs(
              '✏️ ویرایش روش ارسال',
              'کدوم مورد رو میخوای تغییر بدی؟'
            );
            bot?.sendMessage(chatId, editMenuMsg, shippingMethodEditMenuKeyboard);
          } else if (text === '🗑 حذف') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            userStates.set(chatId, {
              step: 'SHIPPING_METHOD_DELETE_CONFIRM',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const confirmMsg = joinParagraphs(
              '🗑 حذف روش ارسال',
              `مطمئنی میخوای «${verifyRes.method.name}» رو حذف کنی؟`,
              'این عملیات قابل بازگشت نیست.'
            );
            bot?.sendMessage(chatId, confirmMsg, shippingMethodDeleteConfirmKeyboard);
          } else if (text === '⏸ غیرفعال کردن') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            if (!verifyRes.method.is_active) {
              sendShippingMethodDetail(chatId, verifyRes.method, username);
              return;
            }
            userStates.set(chatId, {
              step: 'SHIPPING_METHOD_DISABLE_CONFIRM',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const confirmMsg = joinParagraphs(
              '⏸ غیرفعال کردن روش ارسال',
              `مطمئنی میخوای «${verifyRes.method.name}» رو غیرفعال کنی؟`,
              'تا وقتی دوباره فعالش نکنی، این روش برای استفاده فعال نخواهد بود.'
            );
            bot?.sendMessage(chatId, confirmMsg, shippingMethodDisableConfirmKeyboard);
          } else if (text === '▶️ فعال کردن') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            if (verifyRes.method.is_active) {
              sendShippingMethodDetail(chatId, verifyRes.method, username);
              return;
            }

            try {
              const updateRes = await pool.query(
                `UPDATE shipping_methods SET is_active = true, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND store_id = $2 AND is_active = false`,
                [verifyRes.method.id, verifyRes.store.id]
              );
              if (updateRes.rowCount === 0) {
                const freshVerify = await verifyShippingOwnership(telegramId, storeId, methodId);
                if (freshVerify.valid) {
                  sendShippingMethodDetail(chatId, freshVerify.method, username);
                } else {
                  bot?.sendMessage(chatId, '⚠️ این روش ارسال دیگه وجود نداره.');
                }
                return;
              }

              bot?.sendMessage(chatId, '✅ روش ارسال فعال شد.');
              const freshVerify = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (freshVerify.valid) {
                sendShippingMethodDetail(chatId, freshVerify.method, username);
              }
            } catch (err: any) {
              console.error('Error enabling shipping method:', err.message);
              bot?.sendMessage(chatId, joinParagraphs('⚠️ تغییر وضعیت روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodInactiveDetailKeyboard);
            }
          } else {
            bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.');
          }
        } else if (currentState.step === 'SHIPPING_METHOD_DISABLE_CONFIRM') {
          if (text === '🔙 بازگشت' || text === '❌ انصراف') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                sendShippingMethodDetail(chatId, verifyRes.method, username);
                return;
              }
            }
            // fallback to management list
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (text === '✅ بله، غیرفعال شود') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid || !verifyRes.method.is_active) {
              const userStores = await getStoresForTelegramUser(telegramId);
              if (userStores.length > 0) {
                const store = userStores[0];
                const methods = await getShippingMethodsForStore(store.id);
                userStates.set(chatId, {
                  step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                  storeId: store.id,
                  storeName: store.name,
                  shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                });
                bot?.sendMessage(chatId, joinParagraphs('⚠️ این روش ارسال دیگه وجود نداره.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
              } else {
                userStates.set(chatId, { step: 'NONE' });
                bot?.sendMessage(chatId, '⚠️ این روش ارسال دیگه وجود نداره.', sellerMenuKeyboard);
              }
              return;
            }

            try {
              const updateRes = await pool.query(
                `UPDATE shipping_methods SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND store_id = $2 AND is_active = true`,
                [verifyRes.method.id, verifyRes.store.id]
              );
              if (updateRes.rowCount === 0) {
                const freshVerify = await verifyShippingOwnership(telegramId, storeId, methodId);
                if (freshVerify.valid) {
                  userStates.set(chatId, {
                    step: 'SHIPPING_METHOD_DETAIL',
                    storeId: freshVerify.store.id,
                    storeName: freshVerify.store.name,
                    selectedShippingMethodId: freshVerify.method.id,
                    shippingMethodOptions: currentState.shippingMethodOptions
                  });
                  sendShippingMethodDetail(chatId, freshVerify.method, username);
                } else {
                  bot?.sendMessage(chatId, '⚠️ این روش ارسال دیگه وجود نداره.');
                }
                return;
              }

              userStates.set(chatId, {
                step: 'SHIPPING_METHOD_DETAIL',
                storeId: verifyRes.store.id,
                storeName: verifyRes.store.name,
                selectedShippingMethodId: verifyRes.method.id,
                shippingMethodOptions: currentState.shippingMethodOptions
              });

              bot?.sendMessage(chatId, '✅ روش ارسال غیرفعال شد.');
              const freshVerify = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (freshVerify.valid) {
                sendShippingMethodDetail(chatId, freshVerify.method, username);
              }
            } catch (err: any) {
              console.error('Error disabling shipping method:', err.message);
              bot?.sendMessage(chatId, joinParagraphs('⚠️ تغییر وضعیت روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodDisableConfirmKeyboard);
            }
          } else {
            bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.', shippingMethodDisableConfirmKeyboard);
          }
        } else if (currentState.step === 'SHIPPING_METHOD_DELETE_CONFIRM') {
          if (text === '🔙 بازگشت' || text === '❌ انصراف') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                sendShippingMethodDetail(chatId, verifyRes.method, username);
                return;
              }
            }
            // fallback to management list
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (text === '✅ بله، حذف شود') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            // Re-verify ownership from DB at confirmation time
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              const userStores = await getStoresForTelegramUser(telegramId);
              if (userStores.length > 0) {
                const store = userStores[0];
                const methods = await getShippingMethodsForStore(store.id);
                userStates.set(chatId, {
                  step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                  storeId: store.id,
                  storeName: store.name,
                  shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                });
                bot?.sendMessage(chatId, joinParagraphs('⚠️ این روش ارسال دیگه وجود نداره.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
              } else {
                userStates.set(chatId, { step: 'NONE' });
                bot?.sendMessage(chatId, '⚠️ این روش ارسال دیگه وجود نداره.', sellerMenuKeyboard);
              }
              return;
            }

            try {
              const deleteRes = await pool.query(
                `DELETE FROM shipping_methods WHERE id = $1 AND store_id = $2`,
                [verifyRes.method.id, verifyRes.store.id]
              );

              if (deleteRes.rowCount === 0) {
                const userStores = await getStoresForTelegramUser(telegramId);
                const store = userStores[0] || verifyRes.store;
                const methods = await getShippingMethodsForStore(store.id);
                userStates.set(chatId, {
                  step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                  storeId: store.id,
                  storeName: store.name,
                  shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                });
                bot?.sendMessage(chatId, joinParagraphs('⚠️ این روش ارسال دیگه وجود نداره.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
                return;
              }

              // Success: clear delete state and selectedShippingMethodId, fetch remaining methods
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS',
                storeId: verifyRes.store.id,
                storeName: verifyRes.store.name
              });

              const remainingMethods = await getShippingMethodsForStore(verifyRes.store.id);
              const successMsg = `✅ روش ارسال با موفقیت حذف شد.\n\n` + formatShippingMethodsMessage(remainingMethods);
              const kb = remainingMethods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
              bot?.sendMessage(chatId, successMsg, kb);
            } catch (err: any) {
              console.error('Error deleting shipping method:', err.message);
              bot?.sendMessage(chatId, joinParagraphs('⚠️ حذف روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodDeleteConfirmKeyboard);
            }
          } else {
            bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.', shippingMethodDeleteConfirmKeyboard);
          }
        } else if (currentState.step === 'SHIPPING_METHOD_EDIT_MENU') {
          if (text === '🔙 بازگشت') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                sendShippingMethodDetail(chatId, verifyRes.method, username);
                return;
              }
            }
            // fallback
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else if (text === '📝 نام روش ارسال') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            userStates.set(chatId, {
              step: 'WAITING_FOR_EDIT_SHIPPING_NAME',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const namePrompt = joinParagraphs(
              '📝 نام روش ارسال',
              'اسم جدید روش ارسال رو وارد کن.'
            );
            bot?.sendMessage(chatId, namePrompt, shippingMethodEditFieldKeyboard);
          } else if (text === '💰 هزینه ارسال') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            userStates.set(chatId, {
              step: 'WAITING_FOR_EDIT_SHIPPING_PRICE',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const pricePrompt = joinParagraphs(
              '💰 هزینه ارسال',
              'هزینه جدید رو به تومان وارد کن.',
              'برای ارسال رایگان، عدد ۰ رو بفرست.'
            );
            bot?.sendMessage(chatId, pricePrompt, shippingMethodEditFieldKeyboard);
          } else if (text === '⏱ زمان تحویل') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (!methodId || !storeId) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
              return;
            }
            const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
            if (!verifyRes.valid) {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '⚠️ روش ارسال یافت نشد یا دسترسی غیرمجاز است.', sellerMenuKeyboard);
              return;
            }
            userStates.set(chatId, {
              step: 'WAITING_FOR_EDIT_SHIPPING_DELIVERY_TIME',
              storeId: verifyRes.store.id,
              storeName: verifyRes.store.name,
              selectedShippingMethodId: verifyRes.method.id,
              shippingMethodOptions: currentState.shippingMethodOptions
            });
            const deliveryPrompt = joinParagraphs(
              '⏱ زمان تحویل',
              'زمان تقریبی جدید رو وارد کن.',
              'مثلاً: ۲ تا ۴ روز کاری'
            );
            bot?.sendMessage(chatId, deliveryPrompt, shippingMethodEditFieldKeyboard);
          } else {
            bot?.sendMessage(chatId, 'لطفاً از دکمه‌های منو استفاده کنید.', shippingMethodEditMenuKeyboard);
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_SHIPPING_NAME') {
          if (text === '🔙 بازگشت') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_EDIT_MENU',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                const editMenuMsg = joinParagraphs(
                  '✏️ ویرایش روش ارسال',
                  'کدوم مورد رو میخوای تغییر بدی؟'
                );
                bot?.sendMessage(chatId, editMenuMsg, shippingMethodEditMenuKeyboard);
                return;
              }
            }
            // fallback
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else {
            const trimmedName = text.trim();
            if (trimmedName === '') {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ اسم روش ارسال نمی‌تواند خالی باشد.', 'لطفاً یک نام وارد کن.'), shippingMethodEditFieldKeyboard);
            } else if (trimmedName.length > 100) {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ اسم روش ارسال خیلی طولانیه.', 'لطفاً حداکثر ۱۰۰ کاراکتر وارد کن.'), shippingMethodEditFieldKeyboard);
            } else {
              const methodId = currentState.selectedShippingMethodId;
              const storeId = currentState.storeId;
              if (!methodId || !storeId) {
                userStates.set(chatId, { step: 'NONE' });
                bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
                return;
              }
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (!verifyRes.valid) {
                const userStores = await getStoresForTelegramUser(telegramId);
                if (userStores.length > 0) {
                  const store = userStores[0];
                  const methods = await getShippingMethodsForStore(store.id);
                  userStates.set(chatId, {
                    step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                    storeId: store.id,
                    storeName: store.name,
                    shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                  });
                  bot?.sendMessage(chatId, joinParagraphs('⚠️ روش ارسال موردنظر یافت نشد.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
                } else {
                  userStates.set(chatId, { step: 'NONE' });
                  bot?.sendMessage(chatId, '⚠️ روش ارسال موردنظر یافت نشد.', sellerMenuKeyboard);
                }
                return;
              }

              try {
                await pool.query(
                  `UPDATE shipping_methods SET name = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND store_id = $3`,
                  [trimmedName, verifyRes.method.id, verifyRes.store.id]
                );

                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });

                const freshRes = await pool.query(
                  `SELECT id, name, price, delivery_time, is_active FROM shipping_methods WHERE id = $1 AND store_id = $2`,
                  [verifyRes.method.id, verifyRes.store.id]
                );
                const method = freshRes.rows[0];
                sendShippingMethodDetail(chatId, method, username, '✅ روش ارسال با موفقیت ویرایش شد.');
              } catch (err: any) {
                console.error('Error updating shipping method name:', err.message);
                bot?.sendMessage(chatId, joinParagraphs('⚠️ ویرایش روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodEditFieldKeyboard);
              }
            }
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_SHIPPING_PRICE') {
          if (text === '🔙 بازگشت') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_EDIT_MENU',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                const editMenuMsg = joinParagraphs(
                  '✏️ ویرایش روش ارسال',
                  'کدوم مورد رو میخوای تغییر بدی؟'
                );
                bot?.sendMessage(chatId, editMenuMsg, shippingMethodEditMenuKeyboard);
                return;
              }
            }
            // fallback
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else {
            const priceRes = normalizeAndValidatePrice(text, true, '70000');
            if (!priceRes.valid || priceRes.value === undefined) {
              bot?.sendMessage(chatId, priceRes.error || joinParagraphs('⚠️ هزینه ارسال معتبر نیست.', 'لطفاً مبلغ رو به تومان و فقط به‌صورت عدد وارد کن.', 'مثال: 70000'), shippingMethodEditFieldKeyboard);
            } else if (priceRes.value > 1000000000) {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ هزینه ارسال معتبر نیست.', 'مبلغ نمی‌تواند بیشتر از ۱,۰۰۰,۰۰۰,۰۰۰ تومان باشد.', 'مثال: 70000'), shippingMethodEditFieldKeyboard);
            } else {
              const methodId = currentState.selectedShippingMethodId;
              const storeId = currentState.storeId;
              if (!methodId || !storeId) {
                userStates.set(chatId, { step: 'NONE' });
                bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
                return;
              }
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (!verifyRes.valid) {
                const userStores = await getStoresForTelegramUser(telegramId);
                if (userStores.length > 0) {
                  const store = userStores[0];
                  const methods = await getShippingMethodsForStore(store.id);
                  userStates.set(chatId, {
                    step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                    storeId: store.id,
                    storeName: store.name,
                    shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                  });
                  bot?.sendMessage(chatId, joinParagraphs('⚠️ روش ارسال موردنظر یافت نشد.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
                } else {
                  userStates.set(chatId, { step: 'NONE' });
                  bot?.sendMessage(chatId, '⚠️ روش ارسال موردنظر یافت نشد.', sellerMenuKeyboard);
                }
                return;
              }

              try {
                await pool.query(
                  `UPDATE shipping_methods SET price = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND store_id = $3`,
                  [priceRes.value, verifyRes.method.id, verifyRes.store.id]
                );

                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });

                const freshRes = await pool.query(
                  `SELECT id, name, price, delivery_time, is_active FROM shipping_methods WHERE id = $1 AND store_id = $2`,
                  [verifyRes.method.id, verifyRes.store.id]
                );
                const method = freshRes.rows[0];
                sendShippingMethodDetail(chatId, method, username, '✅ روش ارسال با موفقیت ویرایش شد.');
              } catch (err: any) {
                console.error('Error updating shipping method price:', err.message);
                bot?.sendMessage(chatId, joinParagraphs('⚠️ ویرایش روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodEditFieldKeyboard);
              }
            }
          }
        } else if (currentState.step === 'WAITING_FOR_EDIT_SHIPPING_DELIVERY_TIME') {
          if (text === '🔙 بازگشت') {
            const methodId = currentState.selectedShippingMethodId;
            const storeId = currentState.storeId;
            if (methodId && storeId) {
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (verifyRes.valid) {
                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_EDIT_MENU',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });
                const editMenuMsg = joinParagraphs(
                  '✏️ ویرایش روش ارسال',
                  'کدوم مورد رو میخوای تغییر بدی؟'
                );
                bot?.sendMessage(chatId, editMenuMsg, shippingMethodEditMenuKeyboard);
                return;
              }
            }
            // fallback
            const userStores = await getStoresForTelegramUser(telegramId);
            if (userStores.length > 0) {
              const store = userStores[0];
              const methods = await getShippingMethodsForStore(store.id);
              userStates.set(chatId, {
                step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                storeId: store.id,
                storeName: store.name,
                shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
              });
              bot?.sendMessage(chatId, 'کدوم روش ارسال رو میخوای مدیریت کنی؟', getShippingMethodsManagementKeyboard(methods));
            } else {
              userStates.set(chatId, { step: 'NONE' });
              bot?.sendMessage(chatId, '👋 خوش آمدید!', sellerMenuKeyboard);
            }
          } else {
            const trimmedDelivery = text.trim();
            if (trimmedDelivery === '') {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ زمان تحویل نمی‌تواند خالی باشد.', 'لطفاً زمان تقریبی را وارد کن.'), shippingMethodEditFieldKeyboard);
            } else if (trimmedDelivery.length > 100) {
              bot?.sendMessage(chatId, joinParagraphs('⚠️ زمان تحویل خیلی طولانیه.', 'لطفاً حداکثر ۱۰۰ کاراکتر وارد کن.'), shippingMethodEditFieldKeyboard);
            } else {
              const methodId = currentState.selectedShippingMethodId;
              const storeId = currentState.storeId;
              if (!methodId || !storeId) {
                userStates.set(chatId, { step: 'NONE' });
                bot?.sendMessage(chatId, '⚠️ اطلاعات روش ارسال نامعتبر است.', sellerMenuKeyboard);
                return;
              }
              const verifyRes = await verifyShippingOwnership(telegramId, storeId, methodId);
              if (!verifyRes.valid) {
                const userStores = await getStoresForTelegramUser(telegramId);
                if (userStores.length > 0) {
                  const store = userStores[0];
                  const methods = await getShippingMethodsForStore(store.id);
                  userStates.set(chatId, {
                    step: 'SHIPPING_METHODS_MANAGEMENT_LIST',
                    storeId: store.id,
                    storeName: store.name,
                    shippingMethodOptions: methods.map(m => ({ id: m.id, name: m.name }))
                  });
                  bot?.sendMessage(chatId, joinParagraphs('⚠️ روش ارسال موردنظر یافت نشد.', 'کدوم روش ارسال رو میخوای مدیریت کنی؟'), getShippingMethodsManagementKeyboard(methods));
                } else {
                  userStates.set(chatId, { step: 'NONE' });
                  bot?.sendMessage(chatId, '⚠️ روش ارسال موردنظر یافت نشد.', sellerMenuKeyboard);
                }
                return;
              }

              try {
                await pool.query(
                  `UPDATE shipping_methods SET delivery_time = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND store_id = $3`,
                  [trimmedDelivery, verifyRes.method.id, verifyRes.store.id]
                );

                userStates.set(chatId, {
                  step: 'SHIPPING_METHOD_DETAIL',
                  storeId: verifyRes.store.id,
                  storeName: verifyRes.store.name,
                  selectedShippingMethodId: verifyRes.method.id,
                  shippingMethodOptions: currentState.shippingMethodOptions
                });

                const freshRes = await pool.query(
                  `SELECT id, name, price, delivery_time, is_active FROM shipping_methods WHERE id = $1 AND store_id = $2`,
                  [verifyRes.method.id, verifyRes.store.id]
                );
                const method = freshRes.rows[0];
                sendShippingMethodDetail(chatId, method, username, '✅ روش ارسال با موفقیت ویرایش شد.');
              } catch (err: any) {
                console.error('Error updating shipping method delivery time:', err.message);
                bot?.sendMessage(chatId, joinParagraphs('⚠️ ویرایش روش ارسال انجام نشد.', 'لطفاً دوباره تلاش کن.'), shippingMethodEditFieldKeyboard);
              }
            }
          }
        } else if (currentState.step === 'SHIPPING_METHOD_NAME_COMPLETED') {
          bot?.sendMessage(chatId, '✅ اسم روش ارسال ثبت شده است. مراحل بعدی به زودی اضافه خواهند شد.', shippingMethodsEmptyKeyboard).then(() => {
            addLog('outgoing', `In SHIPPING_METHOD_NAME_COMPLETED state, sent status notice`, `@${username || firstName}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if (currentState.step === 'SHIPPING_METHOD_PRICE_COMPLETED') {
          bot?.sendMessage(chatId, '✅ هزینه ارسال ثبت شده است. مراحل بعدی به زودی اضافه خواهند شد.', shippingMethodsEmptyKeyboard).then(() => {
            addLog('outgoing', `In SHIPPING_METHOD_PRICE_COMPLETED state, sent status notice`, `@${username || firstName}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if (currentState.step === 'SHIPPING_METHOD_DELIVERY_TIME_COMPLETED') {
          bot?.sendMessage(chatId, '✅ زمان تحویل ثبت شده است. مراحل بعدی به زودی اضافه خواهند شد.', shippingMethodsEmptyKeyboard).then(() => {
            addLog('outgoing', `In SHIPPING_METHOD_DELIVERY_TIME_COMPLETED state, sent status notice`, `@${username || firstName}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if (currentState.step === 'WAITING_FOR_STORE_NAME') {
          const storeName = text.trim();
          userStates.set(chatId, { step: 'WAITING_FOR_STORE_SLUG', storeName });
          bot?.sendMessage(chatId, joinParagraphs('🔗 شناسه فروشگاه', 'یک شناسه برای فروشگاهت انتخاب کن.', 'مثلاً: myshop')).then(() => {
            addLog('outgoing', `Received store name: "${storeName}". Requested slug.`, `@${username || firstName}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if (currentState.step === 'WAITING_FOR_STORE_SLUG') {
          const slug = text.trim();
          const slugRegex = /^[a-z0-9_]{3,30}$/;
          if (!slugRegex.test(slug)) {
            bot?.sendMessage(chatId, joinParagraphs('❌ شناسه نامعتبر است.', 'شناسه باید بین ۳ تا ۳۰ کاراکتر و فقط شامل حروف انگلیسی کوچک، اعداد و _ باشد.', 'دوباره تلاش کن:')).then(() => {
              addLog('outgoing', `Invalid slug attempted: "${slug}"`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const storeName = currentState.storeName!;
            
            const result = await createStoreInDb(telegramId, username, firstName, storeName, slug);

            if (result.success && result.store) {
              // Clear state only on successful create
              userStates.set(chatId, { step: 'NONE' });
              const storeLink = `https://t.me/${orderBotHandle}?start=${result.store.slug}`;
              const successText = `🎉 فروشگاهت با موفقیت ساخته شد!\n\n🏪 ${result.store.name}\n\n🔗 لینک اختصاصی فروشگاه:\n${storeLink}\n\nاز منوی زیر میتونی فروشگاهت رو مدیریت کنی 👇`;

              bot?.sendMessage(chatId, successText, sellerMenuKeyboard).then(() => {
                addLog('outgoing', `Store successfully created: "${result.store.name}" with slug "${slug}" and sent seller menu`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            } else {
              // Keep state so user can try another slug
              bot?.sendMessage(chatId, result.message).then(() => {
                addLog('outgoing', `Sent error message: "${result.message}"`, `@${username || firstName}`);
              }).catch((err) => {
                addLog('system', `Error sending message: ${err.message}`);
              });
            }
          }
        } else if (text.toLowerCase().includes('start') || text.toLowerCase().includes('سلام')) {
          userStates.set(chatId, { step: 'NONE' });

          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length > 0) {
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Sent seller main menu to existing seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            bot?.sendMessage(chatId, 'سلام', opts).then(() => {
              addLog('outgoing', `Sent reply: "سلام" with inline keyboard`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (text === '🚚 روش‌های ارسال' || text === '🚚 روش های ارسال') {
          // Authorization check from PostgreSQL
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.').then(() => {
              addLog('outgoing', `Unauthorized shipping methods access blocked for non-seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const store = userStores[0];
            const methods = await getShippingMethodsForStore(store.id);
            userStates.set(chatId, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
            const msg = formatShippingMethodsMessage(methods);
            const kb = methods.length === 0 ? shippingMethodsEmptyKeyboard : shippingMethodsWithManagementKeyboard;
            bot?.sendMessage(chatId, msg, kb).then(() => {
              addLog('outgoing', `Entered shipping methods section with ${methods.length} methods from DB`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (sellerButtons.includes(text)) {
          // Authorization check from PostgreSQL
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length === 0) {
            bot?.sendMessage(chatId, '⚠️ شما هنوز فروشگاهی نساخته‌اید. لطفاً با ارسال /start فروشگاه خود را ایجاد کنید.').then(() => {
              addLog('outgoing', `Unauthorized seller action blocked for non-seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            bot?.sendMessage(chatId, `مدیریت فروشگاه از پنل وب انجام می‌شود.\n${process.env.APP_URL || 'آدرس پنل وب در تنظیمات سرور ثبت نشده است.'}`, sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Sent unimplemented placeholder for seller action`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else {
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length > 0) {
            bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard).then(() => {
              addLog('outgoing', `Sent seller main menu to existing seller`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          } else {
            const generalWelcomeText = joinParagraphs(
              '👋 به جِلی خوش اومدی!',
              '',
              'اینجا میتونی از فروشگاهها خرید کنی یا فروشگاه خودت رو بسازی و محصولاتت رو بفروشی.',
              '',
              'برای خرید، کافیه از لینک محصول یا فروشگاه وارد بشی.',
              'برای راهاندازی فروشگاه خودت هم گزینه زیر رو بزن.'
            );
            const generalWelcomeKeyboard = {
              reply_markup: {
                keyboard: [
                  [{ text: '🏪 ساخت فروشگاه' }]
                ],
                resize_keyboard: true
              }
            };
            bot?.sendMessage(chatId, generalWelcomeText, generalWelcomeKeyboard).then(() => {
              addLog('outgoing', `Sent general welcome message with build store keyboard`, `@${username || firstName}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        }
      } catch (err: any) {
        console.error('Error handling message in bot:', err);
      }
    });

    bot.on('callback_query', async (query) => {
      try {
        const chatId = query.message?.chat.id;
        const data = query.data;
        const username = query.from?.username || query.from?.first_name || 'User';
        const telegramId = query.from?.id?.toString() || '';

        addLog('incoming', `Callback query: "${data}"`, `@${username}`);

        if (data === 'create_store' && chatId) {
          bot?.answerCallbackQuery(query.id).catch(() => {});
          const userStores = await getStoresForTelegramUser(telegramId);
          if (userStores.length > 0) {
            await bot?.sendMessage(chatId, '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', sellerMenuKeyboard);
          } else {
            userStates.set(chatId, { step: 'WAITING_FOR_STORE_NAME' });
            bot?.sendMessage(chatId, joinParagraphs('🏪 نام فروشگاه', 'نام فروشگاهت رو وارد کن.', 'مثلاً: فروشگاه من'), {
              reply_markup: {
                remove_keyboard: true
              }
            }).then(() => {
              addLog('outgoing', `Sent store name prompt`, `@${username}`);
            }).catch((err) => {
              addLog('system', `Error sending message: ${err.message}`);
            });
          }
        } else if (data && data.startsWith('buy_') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const publicId = data.substring(4).trim();
          if (!publicId) {
            bot?.sendMessage(chatId, '⚠️ لینک محصول نامعتبر است.');
            return;
          }

          const product = await getActiveProductByPublicId(publicId);
          if (!product) {
            bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
            return;
          }

          if (product.stock <= 0) {
            bot?.sendMessage(chatId, '⚠️ این محصول در حال حاضر ناموجود است.');
            return;
          }

          const state = userStates.get(chatId) || { step: 'NONE' };
          const sentIds = state.productMessageIds || [];
          userStates.set(chatId, {
            step: 'CUSTOMER_WAITING_FOR_QUANTITY',
            productId: product.id,
            publicId: product.public_id,
            storeId: product.store_id,
            productStock: product.stock,
            productMessageIds: sentIds
          });

          const qtyKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '❌ انصراف' }]
              ],
              resize_keyboard: true
            }
          };

          const qtyMsg = joinParagraphs(
            '🔢 تعداد محصول',
            `موجودی فعلی: ${formatNumber(product.stock)} عدد`,
            'تعداد موردنظر برای خرید را وارد کن:'
          );

          bot?.sendMessage(chatId, qtyMsg, qtyKeyboard).then(() => {
            addLog('outgoing', `Asked for purchase quantity for product ${publicId}`, `@${username}`);
          }).catch((err) => {
            addLog('system', `Error sending message: ${err.message}`);
          });
        } else if ((data === 'cart_continue' || data === 'cart_add_more') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          bot?.sendMessage(chatId, '⚠️ کانال یا لینک فروشگاه ثبت نشده است.');
        } else if (data === 'cart_checkout' && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          const storeId = state.storeId;
          if (!cartId || !storeId) {
            bot?.sendMessage(chatId, '⚠️ سبد خرید معتبر نیست.');
            return;
          }

          const items = await getCartItemsWithDetails(cartId);
          if (items.length === 0) {
            bot?.sendMessage(chatId, '⚠️ سبد خرید شما خالی است.');
            return;
          }

          for (const item of items) {
            const product = await getActiveProductByPublicId(item.public_id);
            if (!product || product.store_id !== storeId) {
              bot?.sendMessage(chatId, `⚠️ محصول "${item.name}" دیگر در دسترس نیست یا تغییر کرده است.`);
              await renderCustomerCartView(chatId, cartId, storeId);
              return;
            }
            if (item.quantity > product.stock) {
              bot?.sendMessage(chatId, `⚠️ موجودی محصول "${item.name}" کافی نیست (موجودی: ${formatNumber(product.stock)}). تعداد را کاهش دهید.`);
              return;
            }
          }

          userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_READY', cartId, storeId });
          bot?.sendMessage(chatId, 'برای ادامه خرید، از ربات سفارش دکان استفاده کنید.');
        } else if (data === 'cart_remove_item' && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          const storeId = state.storeId;
          if (!cartId) {
            bot?.sendMessage(chatId, '⚠️ سبد خرید فعال یافت نشد.');
            return;
          }

          const items = await getCartItemsWithDetails(cartId);
          if (items.length === 0) {
            bot?.sendMessage(chatId, 'سبد خرید شما خالی است.');
            await renderCustomerCartView(chatId, cartId, storeId!);
            return;
          }

          if (items.length === 1) {
            const item = items[0];
            const confirmKb = {
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: '✅ بله، حذف شود', callback_data: `cart_conf_del_${item.cart_item_id}` },
                    { text: '❌ انصراف', callback_data: 'cart_view' }
                  ]
                ]
              }
            };
            bot?.sendMessage(chatId, `آیا از حذف «${item.name}» از سبد خرید مطمئن هستید؟`, confirmKb);
            return;
          }

          const rows: any[] = [];
          items.forEach(item => {
            rows.push([
              { text: `❌ ${item.name} (${formatNumber(item.quantity)} عدد)`, callback_data: `cart_pick_del_${item.cart_item_id}` }
            ]);
          });
          rows.push([
            { text: '🔙 بازگشت به سبد خرید', callback_data: 'cart_view' }
          ]);

          const listKb = {
            reply_markup: {
              inline_keyboard: rows
            }
          };
          bot?.sendMessage(chatId, 'لطفاً محصولی را که می‌خواهید از سبد خرید حذف کنید انتخاب کنید:', listKb);
        } else if (data && data.startsWith('cart_pick_del_') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const cartItemId = parseInt(data.substring(14).trim(), 10);
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          if (!cartId || isNaN(cartItemId)) {
            bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.');
            return;
          }

          const itemRes = await pool.query('SELECT p.name FROM cart_items ci JOIN products p ON ci.product_id = p.id WHERE ci.id = $1 AND ci.cart_id = $2', [cartItemId, cartId]);
          if (itemRes.rows.length === 0) {
            bot?.sendMessage(chatId, '⚠️ آیتم مورد نظر یافت نشد.');
            return;
          }
          const itemName = itemRes.rows[0].name;

          const confirmKb = {
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ بله، حذف شود', callback_data: `cart_conf_del_${cartItemId}` },
                  { text: '❌ انصراف', callback_data: 'cart_view' }
                ]
              ]
            }
          };
          bot?.sendMessage(chatId, `آیا از حذف «${itemName}» از سبد خرید مطمئن هستید؟`, confirmKb);
        } else if (data && data.startsWith('cart_conf_del_') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const cartItemId = parseInt(data.substring(14).trim(), 10);
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          const storeId = state.storeId;
          if (!cartId || isNaN(cartItemId)) {
            bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.');
            return;
          }

          const delRes = await pool.query(
            `DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.id AND ci.id = $1 AND c.id = $2 AND c.user_id = (SELECT id FROM users WHERE telegram_id = $3) RETURNING ci.cart_id, c.store_id`,
            [cartItemId, cartId, telegramId]
          );

          if (delRes.rows.length === 0) {
            bot?.sendMessage(chatId, '⚠️ آیتم مورد نظر یافت نشد.');
            return;
          }

          const resolvedStoreId = storeId || delRes.rows[0].store_id;
          bot?.sendMessage(chatId, '🗑️ محصول از سبد خرید حذف شد.');
          await renderCustomerCartView(chatId, cartId, resolvedStoreId);
        } else if (data === 'cart_view' && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          const storeId = state.storeId;
          if (cartId && storeId) {
            await renderCustomerCartView(chatId, cartId, storeId);
          } else {
            bot?.sendMessage(chatId, 'سبد خرید شما خالی است.');
          }
        } else if (data && data.startsWith('cart_edit_') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          bot?.sendMessage(chatId, '⚠️ این قابلیت تغییر کرده است. برای تغییر تعداد، لطفاً محصول را حذف و مجدداً اضافه کنید.');
        } else if (data && data.startsWith('cart_del_') && chatId) {
          await bot?.answerCallbackQuery(query.id).catch(() => {});
          const cartItemId = parseInt(data.substring(9).trim(), 10);
          const state = (userStates.get(chatId) || {}) as UserState;
          const cartId = state.cartId;
          const storeId = state.storeId;
          if (!cartId || isNaN(cartItemId)) {
            bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.');
            return;
          }

          const confirmKb = {
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ بله، حذف شود', callback_data: `cart_conf_del_${cartItemId}` },
                  { text: '❌ انصراف', callback_data: 'cart_view' }
                ]
              ]
            }
          };
          bot?.sendMessage(chatId, 'آیا از حذف این محصول از سبد خرید مطمئن هستید؟', confirmKb);
        }
      } catch (err: any) {
        console.error('Error handling callback_query in bot:', err);
      }
    });

  } catch (err: any) {
    isSellerPolling = false;
    addLog('system', `Failed to initialize SellerBot: ${err.message}`);
  }
}

function setupOrderBotListeners() {
  if (!orderBot) return;

  const bot = orderBot;
  const userStates = orderStates;

  bot.removeAllListeners('message');
  bot.removeAllListeners('callback_query');

  orderBot.on('message', async (msg) => {
    try {
      const chatId = msg.chat.id;
      const text = msg.text || '';
      const telegramId = (msg.from?.id || chatId).toString();
      const username = msg.from?.username || '';
      const firstName = msg.from?.first_name || 'User';

      addLog('incoming', `[OrderBot] Received: "${text}"`, `@${username || firstName}`);

      const currentState = userStates.get(chatId) || { step: 'NONE' };
      if(currentState.step==='CUSTOMER_WAITING_RECEIPT' && msg.photo?.length){
        const ph=msg.photo[msg.photo.length-1]; let receiptData:Buffer|null=null; try{const f=await orderBot?.getFile(ph.file_id);if(f?.file_path){const rr=await fetch(`https://api.telegram.org/file/bot${ORDER_TOKEN}/${f.file_path}`, { signal: AbortSignal.timeout(15_000) });if(rr.ok)receiptData=Buffer.from(await rr.arrayBuffer())}}catch{} await pool.query(`INSERT INTO payment_receipts(order_id,telegram_file_id,file_data) VALUES($1,$2,$3)`,[currentState.orderId,ph.file_id,receiptData]); await pool.query(`UPDATE orders SET payment_status='RECEIPT_SUBMITTED',updated_at=NOW() WHERE id=$1`,[currentState.orderId]); userStates.set(chatId,{step:'NONE'}); await orderBot?.sendMessage(chatId,'✅ رسید دریافت شد و برای فروشنده ارسال شد. پس از تأیید، وضعیت سفارش به‌روزرسانی می‌شود.',customerHomeKeyboard); return;
      }

      if (currentState.step === 'CUSTOMER_CHECKOUT_READY' && (text === '✅ ثبت سفارش' || text === 'ثبت سفارش')) {
        const userId=await getCanonicalUserId(pool,telegramId,username,firstName); const store=await pool.query(`SELECT cod_enabled,payment_card_number,payment_card_holder FROM stores WHERE id=$1`,[currentState.storeId]);
        const cod=!!store.rows[0]?.cod_enabled; if(cod && !currentState.returnContext){ userStates.set(chatId,{...currentState,step:'CUSTOMER_PAYMENT_SELECT'}); await orderBot?.sendMessage(chatId,'💳 روش پرداخت را انتخاب کنید:',{reply_markup:{keyboard:[[{text:'💳 کارت به کارت'},{text:'📦 پرداخت در محل'}],[{text:'🔙 بازگشت'}]],resize_keyboard:true}}); return; }
        const order=await createOrderFromCart(userId,currentState.cartId!,currentState.storeId!,currentState.selectedAddressId!,currentState.selectedShippingMethodId!,'CARD'); userStates.set(chatId,{step:'CUSTOMER_WAITING_RECEIPT',orderId:Number(order.id),storeId:currentState.storeId}); const card=store.rows[0]; await orderBot?.sendMessage(chatId,joinParagraphs(`✅ سفارش #${order.id} ثبت شد.`,`مبلغ: ${formatNumber(order.total)} تومان`,card?.payment_card_number?`شماره کارت: ${card.payment_card_number}`:'اطلاعات کارت فروشگاه ثبت نشده است.','پس از واریز، تصویر رسید را همین‌جا ارسال کنید.'),customerHomeKeyboard); return;
      }
      if(currentState.step==='CUSTOMER_PAYMENT_SELECT'){
        if(text==='📦 پرداخت در محل'){const userId=await getCanonicalUserId(pool,telegramId,username,firstName);const order=await createOrderFromCart(userId,currentState.cartId!,currentState.storeId!,currentState.selectedAddressId!,currentState.selectedShippingMethodId!,'COD');userStates.set(chatId,{step:'NONE'});await orderBot?.sendMessage(chatId,`✅ سفارش #${order.id} ثبت شد.\n\nمبلغ: ${formatNumber(order.total)} تومان\nپرداخت: در محل`,customerHomeKeyboard);return;}
        if(text==='💳 کارت به کارت'){userStates.set(chatId,{...currentState,step:'CUSTOMER_CHECKOUT_READY',returnContext:'CARD'});await orderBot?.sendMessage(chatId,'برای ثبت سفارش کارت‌به‌کارت، «✅ ثبت سفارش» را بزنید.',{reply_markup:{keyboard:[[{text:'✅ ثبت سفارش'}],[{text:'🔙 بازگشت'}]],resize_keyboard:true}});return;}
      }

      if (text.startsWith('/start')) {
        const parts = text.split(' ');
        const payload = parts[1]?.trim();

        if (payload && payload.startsWith('buy_')) {
          const publicId = payload.substring(4).trim();
          userStates.set(chatId, { step: 'NONE' });

          if (!publicId) {
            bot?.sendMessage(chatId, '⚠️ لینک خرید نامعتبر است.');
            return;
          }

          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const product = await getActiveProductByPublicId(publicId);
          if (!product || product.stock <= 0) {
            bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
            return;
          }

          const cartId = await getOrCreateActiveCart(userId, product.store_id);

          const cartItemRes = await pool.query('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2', [cartId, product.id]);
          const currentCartQty = cartItemRes.rows.length > 0 ? cartItemRes.rows[0].quantity : 0;
          const remainingAddable = product.stock - currentCartQty;

          if (remainingAddable <= 0) {
            const limitMsg = `⚠️ حداکثر تعداد قابل سفارش از این محصول (موجودی کل: ${formatNumber(product.stock)}) در حال حاضر در سبد خرید شما موجود است.`;
            const cartAccessKb = {
              reply_markup: {
                inline_keyboard: [
                  [{ text: '🛒 سبد خرید', callback_data: `view_cart_${product.store_id}` }]
                ]
              }
            };
            await bot?.sendMessage(chatId, limitMsg, cartAccessKb);
            return;
          }

          userStates.set(chatId, {
            step: 'CUSTOMER_WAITING_FOR_QUANTITY',
            productId: product.id,
            publicId: product.public_id,
            storeId: product.store_id,
            cartId,
            productStock: product.stock,
            productSalePrice: product.sale_price,
            productName: product.name,
            currentCartQty
          });

          const qtyKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '❌ انصراف' }]
              ],
              resize_keyboard: true
            }
          };

          const qtyMsg = joinParagraphs(
            '🔢 تعداد محصول',
            `موجودی فعلی: ${formatNumber(product.stock)} عدد`,
            'تعداد موردنظر برای خرید را وارد کن:'
          );

          await bot?.sendMessage(chatId, qtyMsg, qtyKeyboard);
          return;
        }

        if (payload && payload.startsWith('p_')) {
          const publicId = payload.substring(2).trim();
          userStates.set(chatId, { step: 'NONE' });

          if (!publicId) {
            await bot?.sendMessage(chatId, '⚠️ لینک محصول نامعتبر است.');
            return;
          }

          await getCanonicalUserId(pool, telegramId, username, firstName);

          const product = await getActiveProductByPublicId(publicId);
          if (!product) {
            await bot?.sendMessage(chatId, '⚠️ محصول مورد نظر یافت نشد یا در دسترس نیست.');
            return;
          }

          const sentIds = await sendCustomerProductView(chatId, product, customerHomeKeyboard);
          userStates.set(chatId, {
            step: 'CUSTOMER_PRODUCT_VIEW',
            productId: product.id,
            publicId: product.public_id,
            storeId: product.store_id,
            productMessageIds: sentIds
          });
          return;
        }

        // Neutral customer /start in OrderBot
        userStates.set(chatId, { step: 'NONE' });
        await getCanonicalUserId(pool, telegramId, username, firstName);
        const neutralWelcomeText = joinParagraphs(
          '👋 به جِلی خوش اومدی!',
          '',
          'از منوی زیر می‌توانید پروفایل، آدرس‌ها، سفارش‌ها و سبد خرید خود را مدیریت کنید:'
        );
        await bot?.sendMessage(chatId, neutralWelcomeText, customerHomeKeyboard).catch(() => {});
        return;
      }

      // Top-level Customer Menu handling
      if (text === '👤 پروفایل من') {
        userStates.set(chatId, { step: 'CUSTOMER_PROFILE_VIEW' });
        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const profile = await getCustomerProfileByUserId(userId);
        const profileText = joinParagraphs(
          '👤 پروفایل من',
          '',
          `نام و نام خانوادگی: ${profile?.full_name || 'ثبت نشده'}`,
          `شماره موبایل: ${profile?.mobile || 'ثبت نشده'}`,
          `تاریخ تولد: ${formatJalaliFromDate(profile?.birthday)}`
        );
        await bot?.sendMessage(chatId, profileText, profileViewKeyboard);
        return;
      }

      if (text === '📍 آدرسهای من') {
        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const addresses = await getCustomerAddressesByUserId(userId);
        userStates.set(chatId, { step: 'CUSTOMER_ADDRESSES_LIST', customerAddressesList: addresses });
        if (addresses.length === 0) {
          await bot?.sendMessage(chatId, joinParagraphs(
            '📍 آدرسهای من',
            '',
            'هنوز آدرسی ثبت نکردید.'
          ), addressEmptyKeyboard);
        } else {
          const rows: any[] = [];
          addresses.forEach(addr => {
            rows.push([{ text: `${addr.title}` }]);
          });
          rows.push([{ text: '➕ افزودن آدرس' }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const addrListKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '📍 آدرسهای من',
            '',
            'آدرس‌های ثبت‌شده شما:'
          ), addrListKb);
        }
        return;
      }

      if (text === '📦 سفارشهای من') {
        userStates.set(chatId, { step: 'CUSTOMER_ORDERS_VIEW' });
        const userId=await getCanonicalUserId(pool,telegramId,username,firstName); const q=await pool.query(`SELECT o.id,o.status,o.total,o.created_at,s.name store_name FROM orders o JOIN stores s ON s.id=o.store_id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 20`,[userId]);
        if(!q.rowCount){await bot?.sendMessage(chatId,joinParagraphs('📦 سفارشهای من','','هنوز سفارشی ثبت نکردید.'),backwardKeyboard);return;}
        const lines=['📦 سفارشهای من','']; for(const o of q.rows){const fa:any={PLACED:'ثبت شد',PREPARING:'در حال آماده‌سازی',SHIPPED:'ارسال شد',CANCELLED:'لغو شد'};lines.push(`#${o.id} · ${o.store_name}`,`${formatNumber(o.total)} تومان · ${fa[o.status]||o.status}`,'');} await bot?.sendMessage(chatId,lines.join('\n'),backwardKeyboard); return;
      }

      if (text === '🛒 سبد خرید') {
        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const activeCarts = await getActiveCartsWithItemsForUser(userId);
        if (activeCarts.length === 0) {
          userStates.set(chatId, { step: 'NONE' });
          await bot?.sendMessage(chatId, 'سبد خرید شما خالی است.', customerHomeKeyboard);
          return;
        } else if (activeCarts.length === 1) {
          const cart = activeCarts[0];
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId: cart.cart_id, storeId: cart.store_id });
          await renderCustomerCartView(chatId, cart.cart_id, cart.store_id);
          return;
        } else {
          userStates.set(chatId, { step: 'CUSTOMER_CART_STORE_SELECT', customerStoresList: activeCarts });
          const rows: any[] = activeCarts.map(c => [{ text: `🏪 ${c.store_name}` }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const storeSelectKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '🛒 سبد خرید',
            '',
            'سبد خرید کدام فروشگاه را می‌خواهید ببینید؟'
          ), storeSelectKb);
          return;
        }
      }

      if (currentState.step === 'CUSTOMER_CART_CANCEL_CONFIRM') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
          await renderCustomerCartView(chatId, cartId, storeId);
          return;
        }
        if (text === '✅ بله، انصراف') {
          const cartId = currentState.cartId;
          if (cartId) {
            await pool.query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
          }
          userStates.set(chatId, { step: 'NONE' });
          await bot?.sendMessage(chatId, 'سبد خرید خالی شد.', customerHomeKeyboard);
          return;
        }
        bot?.sendMessage(chatId, '⚠️ گزینه نامعتبر است.');
        return;
      }

      if (currentState.step === 'CUSTOMER_CHECKOUT_SHIPPING_EMPTY') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
          await renderCustomerCartView(chatId, cartId, storeId);
          return;
        }
        bot?.sendMessage(chatId, 'لطفاً از دکمه «🔙 بازگشت» استفاده کنید.');
        return;
      }

      if (currentState.step === 'CUSTOMER_CHECKOUT_SHIPPING_SELECT') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
          await renderCustomerCartView(chatId, cartId, storeId);
          return;
        }

        const storeId = currentState.storeId;
        const cartId = currentState.cartId;
        const activeMethods = currentState.activeShippingMethods || [];
        const matchedMethod = activeMethods.find((m: any) => {
          const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
          const c1 = `${m.name} — ${priceText}`;
          const c2 = `${m.name} - ${priceText}`;
          const c3 = `${m.name} – ${priceText}`;
          const normText = normalizeDigits(text).trim();
          const normName = normalizeDigits(m.name).trim();
          return text === c1 || text === c2 || text === c3 || text === m.name || normText === normName || normText.includes(normName);
        });

        if (!matchedMethod) {
          bot?.sendMessage(chatId, '⚠️ لطفاً یکی از روش‌های ارسال موجود را انتخاب کنید.');
          return;
        }

        const verifyRes = await pool.query(
          `SELECT id, name, price FROM shipping_methods WHERE id = $1 AND store_id = $2 AND is_active = true`,
          [matchedMethod.id, storeId]
        );
        if (verifyRes.rows.length === 0) {
          bot?.sendMessage(chatId, '⚠️ روش ارسال انتخابی دیگر معتبر یا فعال نیست.');
          const freshRes = await pool.query(
            `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
            [storeId]
          );
          const freshMethods = freshRes.rows;
          if (freshMethods.length === 0) {
            userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_SHIPPING_EMPTY', cartId, storeId });
            const emptyShippingKb = {
              reply_markup: {
                keyboard: [
                  [{ text: '🔙 بازگشت' }]
                ],
                resize_keyboard: true
              }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🚚 روش ارسال',
              '',
              'در حال حاضر روش ارسالی برای این فروشگاه فعال نیست.'
            ), emptyShippingKb);
            return;
          }
          currentState.activeShippingMethods = freshMethods;
          userStates.set(chatId, currentState);
          return;
        }

        const validMethod = verifyRes.rows[0];
        await startOrContinueCustomerAddressCheckout(chatId, telegramId, username, firstName, cartId, storeId, validMethod.id);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_FULL_NAME') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const shippingRes = await pool.query(
            `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
            [storeId]
          );
          const activeMethods = shippingRes.rows;
          if (activeMethods.length === 0) {
            userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_SHIPPING_EMPTY', cartId, storeId });
            const emptyShippingKb = {
              reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🚚 روش ارسال',
              '',
              'در حال حاضر روش ارسالی برای این فروشگاه فعال نیست.'
            ), emptyShippingKb);
            return;
          }
          userStates.set(chatId, {
            step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT',
            cartId,
            storeId,
            activeShippingMethods: activeMethods
          });
          const rows: any[] = [];
          activeMethods.forEach((m: any) => {
            const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
            rows.push([{ text: `${m.name} — ${priceText}` }]);
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const shippingKeyboard = {
            reply_markup: { keyboard: rows, resize_keyboard: true }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '🚚 انتخاب روش ارسال',
            '',
            'لطفاً یکی از روش‌های ارسال زیر را انتخاب کنید:'
          ), shippingKeyboard);
          return;
        }

        const fullNameInput = text.trim();
        if (!fullNameInput) {
          bot?.sendMessage(chatId, '⚠️ لطفاً نام و نام خانوادگی خود را به صورت معتبر وارد کنید.');
          return;
        }

        const draft = currentState.profileDraft || {};
        draft.full_name = fullNameInput;

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_MOBILE',
          profileDraft: draft
        });
        const kb = {
          reply_markup: {
            keyboard: [
              [{ text: '📱 ارسال شماره موبایل', request_contact: true }],
              [{ text: '🔙 بازگشت' }]
            ],
            resize_keyboard: true
          }
        };
        await bot?.sendMessage(chatId, joinParagraphs(
          '📱 شماره موبایل',
          '',
          'شماره موبایل خود را وارد کنید یا از دکمه زیر استفاده کنید.'
        ), kb);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_MOBILE') {
        if (text === '🔙 بازگشت') {
          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const profile = await getCustomerProfileByUserId(userId);
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const selectedShippingMethodId = currentState.selectedShippingMethodId;

          if (profile && profile.full_name) {
            const shippingRes = await pool.query(
              `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
              [storeId]
            );
            const activeMethods = shippingRes.rows;
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT',
              cartId,
              storeId,
              activeShippingMethods: activeMethods,
              selectedShippingMethodId
            });
            const rows: any[] = [];
            activeMethods.forEach((m: any) => {
              const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
              rows.push([{ text: `${m.name} — ${priceText}` }]);
            });
            rows.push([{ text: '🔙 بازگشت' }]);
            const shippingKeyboard = {
              reply_markup: { keyboard: rows, resize_keyboard: true }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🚚 انتخاب روش ارسال',
              '',
              'لطفاً یکی از روش‌های ارسال زیر را انتخاب کنید:'
            ), shippingKeyboard);
            return;
          } else {
            userStates.set(chatId, {
              ...currentState,
              step: 'CUSTOMER_PROFILE_FULL_NAME'
            });
            const kb = {
              reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '👤 نام و نام خانوادگی',
              '',
              'نام و نام خانوادگی خود را وارد کنید.'
            ), kb);
            return;
          }
        }

        let phoneNum = '';
        if (msg.contact) {
          if (msg.contact.user_id && msg.from?.id && msg.contact.user_id !== msg.from.id) {
            bot?.sendMessage(chatId, '⚠️ شماره تماس ارسال شده با حساب تلگرام شما مطابقت ندارد.');
            return;
          }
          phoneNum = msg.contact.phone_number || '';
        } else {
          phoneNum = normalizeDigits(text);
        }

        let normalizedMobile = phoneNum.replace(/\s+/g, '').replace(/^\+98/, '0').replace(/^98/, '0');
        if (/^0?9\d{9}$/.test(normalizedMobile)) {
          if (!normalizedMobile.startsWith('0')) {
            normalizedMobile = '0' + normalizedMobile;
          }
        } else {
          bot?.sendMessage(chatId, '⚠️ شماره موبایل وارد شده معتبر نیست. لطفاً شماره صحیح خود را وارد کنید (مثال: 09123456789).');
          return;
        }

        const draft = currentState.profileDraft || {};
        draft.mobile = normalizedMobile;

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_BIRTHDAY_DAY',
          profileDraft: draft
        });
        const kb = {
          reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true }
        };
        await bot?.sendMessage(chatId, joinParagraphs(
          '🎂 روز تولد',
          '',
          'روز تولد خود را وارد کنید.'
        ), kb);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_BIRTHDAY_DAY') {
        if (text === '🔙 بازگشت') {
          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const profile = await getCustomerProfileByUserId(userId);

          if (profile && profile.mobile) {
            if (profile.full_name) {
              const storeId = currentState.storeId;
              const cartId = currentState.cartId;
              const shippingRes = await pool.query(
                `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
                [storeId]
              );
              userStates.set(chatId, {
                step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT',
                cartId,
                storeId,
                activeShippingMethods: shippingRes.rows
              });
              const rows: any[] = [];
              shippingRes.rows.forEach((m: any) => {
                const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
                rows.push([{ text: `${m.name} — ${priceText}` }]);
              });
              rows.push([{ text: '🔙 بازگشت' }]);
              await bot?.sendMessage(chatId, joinParagraphs(
                '🚚 انتخاب روش ارسال',
                '',
                'لطفاً یکی از روش‌های ارسال زیر را انتخاب کنید:'
              ), { reply_markup: { keyboard: rows, resize_keyboard: true } });
              return;
            } else {
              userStates.set(chatId, { ...currentState, step: 'CUSTOMER_PROFILE_FULL_NAME' });
              await bot?.sendMessage(chatId, joinParagraphs('👤 نام و نام خانوادگی', '', 'نام و نام خانوادگی خود را وارد کنید.'), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
              return;
            }
          } else {
            userStates.set(chatId, { ...currentState, step: 'CUSTOMER_PROFILE_MOBILE' });
            await bot?.sendMessage(chatId, joinParagraphs('📱 شماره موبایل', '', 'شماره موبایل خود را وارد کنید یا از دکمه زیر استفاده کنید.'), {
              reply_markup: {
                keyboard: [
                  [{ text: '📱 ارسال شماره موبایل', request_contact: true }],
                  [{ text: '🔙 بازگشت' }]
                ],
                resize_keyboard: true
              }
            });
            return;
          }
        }

        const dayNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(dayNum) || dayNum < 1 || dayNum > 31) {
          bot?.sendMessage(chatId, '⚠️ روز تولد باید عددی بین ۱ تا ۳۱ باشد.');
          return;
        }

        const draft = currentState.profileDraft || {};
        draft.birthday_day = dayNum;

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_BIRTHDAY_MONTH',
          profileDraft: draft
        });
        await bot?.sendMessage(chatId, joinParagraphs(
          '🎂 ماه تولد',
          '',
          'شماره ماه تولد خود را وارد کنید.',
          '',
          'مثال: 3'
        ), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_BIRTHDAY_MONTH') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, { ...currentState, step: 'CUSTOMER_PROFILE_BIRTHDAY_DAY' });
          await bot?.sendMessage(chatId, joinParagraphs('🎂 روز تولد', '', 'روز تولد خود را وارد کنید.'), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
          return;
        }

        const monthNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
          bot?.sendMessage(chatId, '⚠️ ماه تولد باید عددی بین ۱ تا ۱۲ باشد.');
          return;
        }

        const draft = currentState.profileDraft || {};
        draft.birthday_month = monthNum;

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_BIRTHDAY_YEAR',
          profileDraft: draft
        });
        await bot?.sendMessage(chatId, joinParagraphs(
          '🎂 سال تولد',
          '',
          'سال تولد خود را به شمسی وارد کنید.',
          '',
          'مثال: 1379'
        ), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_BIRTHDAY_YEAR') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, { ...currentState, step: 'CUSTOMER_PROFILE_BIRTHDAY_MONTH' });
          await bot?.sendMessage(chatId, joinParagraphs('🎂 ماه تولد', '', 'ماه تولد خود را وارد کنید.'), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
          return;
        }

        const yearNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(yearNum) || yearNum < 1300 || yearNum > 1410) {
          bot?.sendMessage(chatId, '⚠️ سال تولد وارد شده معتبر نیست. لطفاً سال شمسی صحیح را وارد کنید (مثال: 1380).');
          return;
        }

        const draft = currentState.profileDraft || {};
        draft.birthday_year = yearNum;

        const jy = draft.birthday_year;
        const jm = draft.birthday_month;
        const jd = draft.birthday_day;

        if (!isValidJalaliDate(jy, jm, jd)) {
          bot?.sendMessage(chatId, '⚠️ تاریخ تولد وارد شده معتبر نیست. لطفاً روز تولد را مجدداً وارد کنید.');
          userStates.set(chatId, { ...currentState, step: 'CUSTOMER_PROFILE_BIRTHDAY_DAY', profileDraft: draft });
          await bot?.sendMessage(chatId, joinParagraphs('🎂 روز تولد', '', 'روز تولد خود را وارد کنید.'), { reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true } });
          return;
        }

        const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
        const formattedDate = `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;

        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const existingProfile = await getCustomerProfileByUserId(userId);
        await upsertCustomerProfile(userId, {
          full_name: draft.full_name || existingProfile?.full_name || '',
          mobile: draft.mobile || existingProfile?.mobile || '',
          birthday: formattedDate
        });

        userStates.set(chatId, {
          step: 'CUSTOMER_CHECKOUT_READY',
          cartId: currentState.cartId,
          storeId: currentState.storeId,
          selectedShippingMethodId: currentState.selectedShippingMethodId
        });

        await bot?.sendMessage(chatId, '✅ اطلاعات ثبت شد. برای ادامه خرید، از ربات سفارش دکان استفاده کنید.', cartReplyKeyboard);
        return;
      }

      if (text === '🔙 بازگشت') {
        if (currentState.step === 'CUSTOMER_CHECKOUT_ADDRESS_SELECT') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const shippingRes = await pool.query(
            `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
            [storeId]
          );
          const activeMethods = shippingRes.rows;
          userStates.set(chatId, {
            step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT',
            cartId,
            storeId,
            activeShippingMethods: activeMethods
          });
          const rows: any[] = [];
          activeMethods.forEach((m: any) => {
            const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
            rows.push([{ text: `${m.name} — ${priceText}` }]);
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const shippingKeyboard = {
            reply_markup: { keyboard: rows, resize_keyboard: true }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '🚚 انتخاب روش ارسال',
            '',
            'روش ارسال را انتخاب کنید.'
          ), shippingKeyboard);
          return;
        }
        if (currentState.step === 'CUSTOMER_CART_MANAGEMENT_SELECT') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
          await renderCustomerCartView(chatId, cartId, storeId);
          return;
        }
        if (currentState.step === 'CUSTOMER_CART_ITEM_ACTION') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const items = await getCartItemsWithDetails(cartId);
          userStates.set(chatId, {
            step: 'CUSTOMER_CART_MANAGEMENT_SELECT',
            cartId,
            storeId,
            cartManagementItems: items
          });
          const rows: any[] = items.map((item: any) => {
            const productTitle = formatProductTitle(item.name, item.tag);
            return [{ text: productTitle }];
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const managementSelectKeyboard = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '⚙️ مدیریت سبد خرید',
            '',
            'محصول مورد نظر رو انتخاب کنید:'
          ), managementSelectKeyboard);
          return;
        }
        if (currentState.step === 'CUSTOMER_PROFILE_VIEW' || currentState.step === 'CUSTOMER_ORDERS_VIEW' || currentState.step === 'CUSTOMER_ADDRESSES_LIST' || currentState.step === 'CUSTOMER_ADDRESSES_EMPTY' || currentState.step === 'CUSTOMER_CART_STORE_SELECT' || currentState.step === 'CUSTOMER_CART_VIEW') {
          userStates.set(chatId, { step: 'NONE' });
          await bot?.sendMessage(chatId, 'منوی مشتری:', customerHomeKeyboard);
          return;
        }
        if (currentState.step?.startsWith('CUSTOMER_PROFILE_EDIT')) {
          userStates.set(chatId, { step: 'CUSTOMER_PROFILE_VIEW' });
          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const profile = await getCustomerProfileByUserId(userId);
          const profileText = joinParagraphs(
            '👤 پروفایل من',
            '',
            `نام و نام خانوادگی: ${profile?.full_name || 'ثبت نشده'}`,
            `شماره موبایل: ${profile?.mobile || 'ثبت نشده'}`,
            `تاریخ تولد: ${formatJalaliFromDate(profile?.birthday)}`
          );
          await bot?.sendMessage(chatId, profileText, profileViewKeyboard);
          return;
        }
        if (currentState.step?.startsWith('CUSTOMER_ADDRESS_') && currentState.step !== 'CUSTOMER_ADDRESSES_LIST') {
          if (currentState.step === 'CUSTOMER_ADDRESS_ADD_TITLE' && currentState.addressDraft?.entryContext === 'FIRST_ADDRESS_CHECKOUT') {
            const cartId = currentState.cartId;
            const storeId = currentState.storeId;
            const shippingRes = await pool.query(
              `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
              [storeId]
            );
            const activeMethods = shippingRes.rows;
            if (activeMethods.length === 0) {
              userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_SHIPPING_EMPTY', cartId, storeId });
              const emptyShippingKb = {
                reply_markup: { keyboard: [[{ text: '🔙 بازگشت' }]], resize_keyboard: true }
              };
              await bot?.sendMessage(chatId, joinParagraphs(
                '🚚 روش ارسال',
                '',
                'در حال حاضر روش ارسالی برای این فروشگاه فعال نیست.'
              ), emptyShippingKb);
              return;
            }
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT',
              cartId,
              storeId,
              activeShippingMethods: activeMethods
            });
            const rows: any[] = [];
            activeMethods.forEach((m: any) => {
              const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
              rows.push([{ text: `${m.name} — ${priceText}` }]);
            });
            rows.push([{ text: '🔙 بازگشت' }]);
            const shippingKeyboard = {
              reply_markup: { keyboard: rows, resize_keyboard: true }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🚚 انتخاب روش ارسال',
              '',
              'روش ارسال را انتخاب کنید.'
            ), shippingKeyboard);
            return;
          }

          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const addresses = await getCustomerAddressesByUserId(userId);
          userStates.set(chatId, { step: 'CUSTOMER_ADDRESSES_LIST', customerAddressesList: addresses });
          const rows: any[] = [];
          addresses.forEach(addr => {
            rows.push([{ text: `${addr.title}` }]);
          });
          rows.push([{ text: '➕ افزودن آدرس' }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const addrListKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '📍 آدرسهای من',
            '',
            'آدرس‌های ثبت‌شده شما:'
          ), addrListKb);
          return;
        }
        userStates.set(chatId, { step: 'NONE' });
        await bot?.sendMessage(chatId, 'منوی مشتری:', customerHomeKeyboard);
        return;
      }

      // Profile Edit flow
      if (text === '✏️ ویرایش پروفایل') {
        userStates.set(chatId, { step: 'CUSTOMER_PROFILE_EDIT_NAME', profileDraft: {} });
        await bot?.sendMessage(chatId, 'لطفاً نام و نام خانوادگی خود را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_EDIT_NAME') {
        const fullName = text.trim();
        if (!fullName) {
          bot?.sendMessage(chatId, '⚠️ نام و نام خانوادگی نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_EDIT_MOBILE',
          profileDraft: { ...currentState.profileDraft, fullName }
        });
        await bot?.sendMessage(chatId, 'لطفاً شماره موبایل خود را وارد کنید (مثلاً 09123456789):', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_EDIT_MOBILE') {
        const mobile = normalizeDigits(text);
        if (!/^0?9\d{9}$/.test(mobile)) {
          bot?.sendMessage(chatId, '⚠️ شماره موبایل معتبر نیست. لطفاً یک شماره موبایل صحیح وارد کنید.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_PROFILE_EDIT_BIRTHDAY',
          profileDraft: { ...currentState.profileDraft, mobile }
        });
        await bot?.sendMessage(chatId, 'لطفاً تاریخ تولد خود را به فرمت شمسی وارد کنید (مثلاً 1375/05/12):', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_PROFILE_EDIT_BIRTHDAY') {
        const parsed = parseJalaliDate(text);
        if (!parsed) {
          bot?.sendMessage(chatId, '⚠️ تاریخ تولد معتبر نیست. لطفاً به فرمت صحیح وارد کنید (مثلاً 1375/05/12):');
          return;
        }
        const gregDateStr = `${parsed.gy}-${String(parsed.gm).padStart(2, '0')}-${String(parsed.gd).padStart(2, '0')}`;
        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const draft = currentState.profileDraft || {};
        await upsertCustomerProfile(userId, {
          full_name: draft.fullName,
          mobile: draft.mobile,
          birthday: gregDateStr
        });

        userStates.set(chatId, { step: 'CUSTOMER_PROFILE_VIEW' });
        const profile = await getCustomerProfileByUserId(userId);
        const profileText = joinParagraphs(
          '✅ پروفایل با موفقیت به‌روزرسانی شد.',
          '',
          `نام و نام خانوادگی: ${profile?.full_name || 'ثبت نشده'}`,
          `شماره موبایل: ${profile?.mobile || 'ثبت نشده'}`,
          `تاریخ تولد: ${formatJalaliFromDate(profile?.birthday)}`
        );
        await bot?.sendMessage(chatId, profileText, profileViewKeyboard);
        return;
      }

      // Address Add flow
      if (text === '➕ افزودن آدرس' && currentState.step === 'CUSTOMER_ADDRESSES_LIST') {
        userStates.set(chatId, { step: 'CUSTOMER_ADDRESS_ADD_TITLE', addressDraft: {} });
        await bot?.sendMessage(chatId, '🏷 عنوان آدرس را وارد کنید (مثلاً: خانه، محل کار):', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_TITLE') {
        const title = text.trim();
        if (!title) {
          bot?.sendMessage(chatId, '⚠️ عنوان آدرس نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_RECIPIENT',
          addressDraft: { ...currentState.addressDraft, title }
        });
        await bot?.sendMessage(chatId, '👤 نام گیرنده را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_RECIPIENT') {
        const recipientName = text.trim();
        if (!recipientName) {
          bot?.sendMessage(chatId, '⚠️ نام گیرنده نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_MOBILE',
          addressDraft: { ...currentState.addressDraft, recipientName }
        });
        await bot?.sendMessage(chatId, '📱 شماره موبایل گیرنده را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_MOBILE') {
        const mobile = normalizeDigits(text);
        if (!/^0?9\d{9}$/.test(mobile)) {
          bot?.sendMessage(chatId, '⚠️ شماره موبایل معتبر نیست.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_PROVINCE',
          addressDraft: { ...currentState.addressDraft, mobile }
        });
        await bot?.sendMessage(chatId, '🏙 استان را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_PROVINCE') {
        const province = text.trim();
        if (!province) {
          bot?.sendMessage(chatId, '⚠️ استان نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_CITY',
          addressDraft: { ...currentState.addressDraft, province }
        });
        await bot?.sendMessage(chatId, '🏙 شهر را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_CITY') {
        const city = text.trim();
        if (!city) {
          bot?.sendMessage(chatId, '⚠️ شهر نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_POSTAL_ADDR',
          addressDraft: { ...currentState.addressDraft, city }
        });
        await bot?.sendMessage(chatId, '📍 آدرس پستی کامل را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_POSTAL_ADDR') {
        const postalAddress = text.trim();
        if (!postalAddress) {
          bot?.sendMessage(chatId, '⚠️ آدرس پستی نمی‌تواند خالی باشد.');
          return;
        }
        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_ADDRESS_ADD_POSTAL_CODE',
          addressDraft: { ...currentState.addressDraft, postalAddress }
        });
        await bot?.sendMessage(chatId, '📮 کد پستی ۱۰ رقمی را وارد کنید:', backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_ADD_POSTAL_CODE') {
        const postalCode = normalizeDigits(text);
        if (!/^\d{10}$/.test(postalCode)) {
          bot?.sendMessage(chatId, '⚠️ کد پستی باید دقیقاً ۱۰ رقم باشد.');
          return;
        }

        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        const draft = currentState.addressDraft || {};
        const existingAddrs = await getCustomerAddressesByUserId(userId);
        const isDefault = existingAddrs.length === 0;

        const insertRes = await pool.query(
          `INSERT INTO customer_addresses (user_id, title, recipient_name, mobile, province, city, postal_address, postal_code, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [userId, draft.title, draft.recipientName, draft.mobile, draft.province, draft.city, draft.postalAddress, postalCode, isDefault]
        );
        const newAddressId = insertRes.rows[0].id;

        const entryContext = draft.entryContext;
        const cartId = currentState.cartId;
        const storeId = currentState.storeId;
        const shippingMethodId = currentState.selectedShippingMethodId;

        if (entryContext === 'FIRST_ADDRESS_CHECKOUT' || entryContext === 'CHECKOUT_ADD_ADDRESS' || cartId) {
          const profRes = await pool.query('SELECT birthday FROM customer_profiles WHERE user_id = $1', [userId]);
          const existingBirthday = profRes.rows.length > 0 ? profRes.rows[0].birthday : null;

          if (existingBirthday) {
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_READY',
              cartId,
              storeId,
              selectedShippingMethodId: shippingMethodId,
              selectedAddressId: newAddressId
            });
            await bot?.sendMessage(chatId, '✅ اطلاعات سفارش آماده است.', {reply_markup:{keyboard:[[{text:'✅ ثبت سفارش'}],[{text:'🔙 بازگشت'}]],resize_keyboard:true}});
            return;
          } else {
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_BIRTHDAY_DAY',
              cartId,
              storeId,
              selectedShippingMethodId: shippingMethodId,
              selectedAddressId: newAddressId,
              profileDraft: {}
            });
            await bot?.sendMessage(chatId, joinParagraphs(
              'تاریخ تولدتان را برای ثبت در باشگاه مشتریان وارد کنید.',
              '',
              '🎂 روز تولد',
              '',
              'روز تولد خود را وارد کنید.',
              '',
              'مثال: 21'
            ), backwardKeyboard);
            return;
          }
        } else {
          await bot?.sendMessage(chatId, '✅ آدرس جدید با موفقیت ثبت شد.');
          const addresses = await getCustomerAddressesByUserId(userId);
          userStates.set(chatId, { step: 'CUSTOMER_ADDRESSES_LIST', customerAddressesList: addresses });
          const rows: any[] = [];
          addresses.forEach(addr => {
            rows.push([{ text: `${addr.title}` }]);
          });
          rows.push([{ text: '➕ افزودن آدرس' }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const addrListKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, 'آدرس‌های ثبت‌شده شما:', addrListKb);
          return;
        }
      }

      // Checkout Address Selection
      if (currentState.step === 'CUSTOMER_CHECKOUT_ADDRESS_SELECT') {
        const addresses = currentState.customerAddressesList || [];
        const matchedAddr = addresses.find((a: any) => text.trim() === a.title.trim());
        if (text === '➕ افزودن آدرس') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_ADDRESS_ADD_TITLE',
            addressDraft: { entryContext: 'CHECKOUT_ADD_ADDRESS' }
          });
          await bot?.sendMessage(chatId, '🏷 عنوان آدرس را وارد کنید (مثلاً: خانه، محل کار):', backwardKeyboard);
          return;
        }
        if (matchedAddr) {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const shippingMethodId = currentState.selectedShippingMethodId;
          const addressId = matchedAddr.id;

          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const profRes = await pool.query('SELECT birthday FROM customer_profiles WHERE user_id = $1', [userId]);
          const existingBirthday = profRes.rows.length > 0 ? profRes.rows[0].birthday : null;

          if (existingBirthday) {
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_READY',
              cartId,
              storeId,
              selectedShippingMethodId: shippingMethodId,
              selectedAddressId: addressId
            });
            await bot?.sendMessage(chatId, '✅ اطلاعات سفارش آماده است.', {reply_markup:{keyboard:[[{text:'✅ ثبت سفارش'}],[{text:'🔙 بازگشت'}]],resize_keyboard:true}});
            return;
          } else {
            userStates.set(chatId, {
              step: 'CUSTOMER_CHECKOUT_BIRTHDAY_DAY',
              cartId,
              storeId,
              selectedShippingMethodId: shippingMethodId,
              selectedAddressId: addressId,
              profileDraft: {}
            });
            await bot?.sendMessage(chatId, joinParagraphs(
              'تاریخ تولدتان را برای ثبت در باشگاه مشتریان وارد کنید.',
              '',
              '🎂 روز تولد',
              '',
              'روز تولد خود را وارد کنید.',
              '',
              'مثال: 21'
            ), backwardKeyboard);
            return;
          }
        }
        bot?.sendMessage(chatId, '⚠️ لطفاً یکی از آدرس‌های ثبت‌شده را انتخاب کنید یا روی افزودن آدرس بزنید.');
        return;
      }

      // Address Selection & Management from list
      if (currentState.step === 'CUSTOMER_ADDRESSES_LIST') {
        const addresses = currentState.customerAddressesList || [];
        const matchedAddr = addresses.find((a: any) => text.includes(a.title));
        if (matchedAddr) {
          userStates.set(chatId, { step: 'CUSTOMER_ADDRESS_DETAIL', selectedAddressId: matchedAddr.id });
          const detailText = joinParagraphs(
            matchedAddr.title,
            `گیرنده: ${matchedAddr.recipient_name}`,
            `موبایل: ${matchedAddr.mobile}`,
            `استان/شهر: ${matchedAddr.province}، ${matchedAddr.city}`,
            `آدرس پستی: ${matchedAddr.postal_address}`,
            `کد پستی: ${matchedAddr.postal_code}`
          );
          const detailRows: any[] = [];
          if (!matchedAddr.is_default) {
            detailRows.push([{ text: '⭐ انتخاب به عنوان پیشفرض' }]);
          }
          detailRows.push([{ text: '🗑 حذف آدرس' }]);
          detailRows.push([{ text: '🔙 بازگشت' }]);
          const detailKb = {
            reply_markup: {
              keyboard: detailRows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, detailText, detailKb);
          return;
        }
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_DETAIL') {
        const addressId = currentState.selectedAddressId;
        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);

        if (text === '⭐ انتخاب به عنوان پیشفرض') {
          await pool.query('UPDATE customer_addresses SET is_default = false WHERE user_id = $1', [userId]);
          await pool.query('UPDATE customer_addresses SET is_default = true WHERE id = $1 AND user_id = $2', [addressId, userId]);
          await bot?.sendMessage(chatId, '⭐ آدرس به عنوان پیش‌فرض انتخاب شد.');

          const addresses = await getCustomerAddressesByUserId(userId);
          const updatedAddr = addresses.find((a: any) => a.id === addressId);
          userStates.set(chatId, { step: 'CUSTOMER_ADDRESS_DETAIL', selectedAddressId: addressId });
          const detailText = joinParagraphs(
            updatedAddr?.title || '',
            `گیرنده: ${updatedAddr?.recipient_name}`,
            `موبایل: ${updatedAddr?.mobile}`,
            `استان/شهر: ${updatedAddr?.province}، ${updatedAddr?.city}`,
            `آدرس پستی: ${updatedAddr?.postal_address}`,
            `کد پستی: ${updatedAddr?.postal_code}`
          );
          const detailKb = {
            reply_markup: {
              keyboard: [
                [{ text: '🗑 حذف آدرس' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, detailText, detailKb);
          return;
        }

        if (text === '🗑 حذف آدرس') {
          userStates.set(chatId, { ...currentState, step: 'CUSTOMER_ADDRESS_DELETE_CONFIRM' });
          const delKb = {
            reply_markup: {
              keyboard: [
                [{ text: '✅ بله، حذف شود' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, 'آیا از حذف این آدرس مطمئن هستید؟', delKb);
          return;
        }
      }

      if (currentState.step === 'CUSTOMER_ADDRESS_DELETE_CONFIRM') {
        if (text === '✅ بله، حذف شود') {
          const addressId = currentState.selectedAddressId;
          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);

          const delRes = await pool.query('DELETE FROM customer_addresses WHERE id = $1 AND user_id = $2 RETURNING is_default', [addressId, userId]);
          if (delRes.rows.length > 0 && delRes.rows[0].is_default) {
            const remaining = await getCustomerAddressesByUserId(userId);
            if (remaining.length > 0) {
              await pool.query('UPDATE customer_addresses SET is_default = true WHERE id = $1', [remaining[0].id]);
            }
          }

          await bot?.sendMessage(chatId, '🗑 آدرس با موفقیت حذف شد.');
          const addresses = await getCustomerAddressesByUserId(userId);
          userStates.set(chatId, { step: 'CUSTOMER_ADDRESSES_LIST', customerAddressesList: addresses });
          const rows: any[] = [];
          addresses.forEach(addr => {
            rows.push([{ text: `${addr.title}` }]);
          });
          rows.push([{ text: '➕ افزودن آدرس' }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const addrListKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, 'آدرس‌های ثبت‌شده شما:', addrListKb);
          return;
        }
      }

      // Cart Store Select
      if (currentState.step === 'CUSTOMER_CART_STORE_SELECT') {
        const stores = currentState.customerStoresList || [];
        const matched = stores.find((s: any) => text.includes(s.store_name));
        if (matched) {
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId: matched.cart_id, storeId: matched.store_id });
          await renderCustomerCartView(chatId, matched.cart_id, matched.store_id);
          return;
        }
      }

      // Cart Management
      if (currentState.step === 'CUSTOMER_CART_VIEW') {
        if (text === '💳 ادامه خرید') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          if (!cartId || !storeId) {
            bot?.sendMessage(chatId, '⚠️ سبد خرید معتبر نیست.', cartReplyKeyboard);
            return;
          }

          const items = await getCartItemsWithDetails(cartId);
          if (items.length === 0) {
            bot?.sendMessage(chatId, 'سبد خرید شما خالی است.', customerHomeKeyboard);
            return;
          }

          for (const item of items) {
            const product = await getActiveProductByPublicId(item.public_id);
            if (!product || product.store_id !== storeId) {
              bot?.sendMessage(chatId, `⚠️ محصول "${item.name}" دیگر در دسترس نیست یا تغییر کرده است.`, cartReplyKeyboard);
              return;
            }
            if (item.quantity > product.stock) {
              bot?.sendMessage(chatId, `⚠️ موجودی محصول "${item.name}" کافی نیست (موجودی: ${formatNumber(product.stock)}). تعداد را کاهش دهید.`, cartReplyKeyboard);
              return;
            }
          }

          const shippingRes = await pool.query(
            `SELECT id, name, price, delivery_time FROM shipping_methods WHERE store_id = $1 AND is_active = true ORDER BY created_at ASC, id ASC`,
            [storeId]
          );
          const activeMethods = shippingRes.rows;

          if (activeMethods.length === 0) {
            userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_SHIPPING_EMPTY', cartId, storeId });
            const emptyShippingKb = {
              reply_markup: {
                keyboard: [
                  [{ text: '🔙 بازگشت' }]
                ],
                resize_keyboard: true
              }
            };
            await bot?.sendMessage(chatId, joinParagraphs(
              '🚚 روش ارسال',
              '',
              'در حال حاضر روش ارسالی برای این فروشگاه فعال نیست.'
            ), emptyShippingKb);
            return;
          }

          userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_SHIPPING_SELECT', cartId, storeId, activeShippingMethods: activeMethods });
          const rows: any[] = activeMethods.map((m: any) => {
            const priceText = m.price === 0 ? 'رایگان' : `${formatNumber(m.price)} تومان`;
            return [{ text: `${m.name} — ${priceText}` }];
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const shippingSelectKb = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '🚚 روش ارسال',
            '',
            'روش ارسال را انتخاب کنید.'
          ), shippingSelectKb);
          return;
        }
        if (text === '⚙️ مدیریت سبد خرید') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          if (!cartId) {
            bot?.sendMessage(chatId, '⚠️ سبد خرید فعال یافت نشد.', { reply_markup: { remove_keyboard: true } });
            return;
          }

          const items = await getCartItemsWithDetails(cartId);
          if (items.length === 0) {
            bot?.sendMessage(chatId, 'سبد خرید شما خالی است.', customerHomeKeyboard);
            return;
          }

          userStates.set(chatId, {
            step: 'CUSTOMER_CART_MANAGEMENT_SELECT',
            cartId,
            storeId,
            cartManagementItems: items
          });

          const rows: any[] = items.map(item => {
            const tagPart = item.tag ? ` ${item.tag}` : '';
            return [{ text: `${item.name}${tagPart}` }];
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const managementSelectKeyboard = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '⚙️ مدیریت سبد خرید',
            '',
            'محصول مورد نظر رو انتخاب کنید:'
          ), managementSelectKeyboard);
          return;
        }
        if (text === '❌ انصراف') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_CANCEL_CONFIRM', cartId, storeId });
          const cancelKb = {
            reply_markup: {
              keyboard: [
                [{ text: '✅ بله، انصراف' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '❌ از خرید انصراف میدهید؟',
            '',
            'با انصراف، محصولات این سبد خرید حذف میشوند.'
          ), cancelKb);
          return;
        }
      }

      // Checkout Birthday Collection Steps
      if (currentState.step === 'CUSTOMER_CHECKOUT_BIRTHDAY_DAY') {
        if (text === '🔙 بازگشت') {
          const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
          const addresses = await getCustomerAddressesByUserId(userId);
          userStates.set(chatId, { step: 'CUSTOMER_CHECKOUT_ADDRESS_SELECT', cartId: currentState.cartId, storeId: currentState.storeId, selectedShippingMethodId: currentState.selectedShippingMethodId, customerAddressesList: addresses });
          const rows: any[] = [];
          addresses.forEach(addr => {
            rows.push([{ text: `${addr.title}` }]);
          });
          rows.push([{ text: '➕ افزودن آدرس' }]);
          rows.push([{ text: '🔙 بازگشت' }]);
          const addrKb = { reply_markup: { keyboard: rows, resize_keyboard: true } };
          await bot?.sendMessage(chatId, joinParagraphs('📍 انتخاب آدرس تحویل', '', 'آدرس خود را انتخاب کنید:'), addrKb);
          return;
        }

        const dayNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(dayNum) || dayNum < 1 || dayNum > 31) {
          await bot?.sendMessage(chatId, '⚠️ روز تولد نامعتبر است. لطفاً عددی بین ۱ تا ۳۱ وارد کنید.');
          return;
        }

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_CHECKOUT_BIRTHDAY_MONTH',
          profileDraft: { ...currentState.profileDraft, birthday_day: dayNum }
        });
        await bot?.sendMessage(chatId, joinParagraphs(
          '🎂 ماه تولد',
          '',
          'شماره ماه تولد خود را وارد کنید.',
          '',
          'مثال: 3'
        ), backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_CHECKOUT_BIRTHDAY_MONTH') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CHECKOUT_BIRTHDAY_DAY'
          });
          await bot?.sendMessage(chatId, joinParagraphs(
            'تاریخ تولدتان را برای ثبت در باشگاه مشتریان وارد کنید.',
            '',
            '🎂 روز تولد',
            '',
            'روز تولد خود را وارد کنید.',
            '',
            'مثال: 21'
          ), backwardKeyboard);
          return;
        }

        const monthNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
          await bot?.sendMessage(chatId, '⚠️ ماه تولد نامعتبر است. لطفاً عددی بین ۱ تا ۱۲ وارد کنید.');
          return;
        }

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_CHECKOUT_BIRTHDAY_YEAR',
          profileDraft: { ...currentState.profileDraft, birthday_month: monthNum }
        });
        await bot?.sendMessage(chatId, joinParagraphs(
          '🎂 سال تولد',
          '',
          'سال تولد خود را به شمسی وارد کنید.',
          '',
          'مثال: 1379'
        ), backwardKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_CHECKOUT_BIRTHDAY_YEAR') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CHECKOUT_BIRTHDAY_MONTH'
          });
          await bot?.sendMessage(chatId, joinParagraphs(
            '🎂 ماه تولد',
            '',
            'شماره ماه تولد خود را وارد کنید.',
            '',
            'مثال: 3'
          ), backwardKeyboard);
          return;
        }

        const yearNum = parseInt(normalizeDigits(text), 10);
        if (isNaN(yearNum) || yearNum < 1300 || yearNum > 1410) {
          await bot?.sendMessage(chatId, '⚠️ سال تولد نامعتبر است. لطفاً عددی بین ۱۳۰۰ تا ۱۴۱۰ وارد کنید.');
          return;
        }

        const day = currentState.profileDraft?.birthday_day || 1;
        const month = currentState.profileDraft?.birthday_month || 1;
        const year = yearNum;

        if (month > 6 && day > 30) {
          await bot?.sendMessage(chatId, '⚠️ ماه های ۷ تا ۱۲ هجری شمسی ۳۰ روزه هستند. لطفاً روز را اصلاح کنید.');
          return;
        }
        if (month === 12 && day > 29) {
          if (day > 30) {
            await bot?.sendMessage(chatId, '⚠️ اسفند حداکثر ۳۰ روز است.');
            return;
          }
        }

        const gregorianDate = jalaliToGregorian(year, month, day);
        const dateStr = `${gregorianDate.gy}-${String(gregorianDate.gm).padStart(2, '0')}-${String(gregorianDate.gd).padStart(2, '0')}`;

        const userId = await getCanonicalUserId(pool, telegramId, username, firstName);
        await pool.query(`
          INSERT INTO customer_profiles (user_id, full_name, mobile, birthday)
          VALUES ($1, COALESCE((SELECT full_name FROM customer_profiles WHERE user_id = $1), $3), COALESCE((SELECT mobile FROM customer_profiles WHERE user_id = $1), $4), $2)
          ON CONFLICT (user_id) DO UPDATE SET birthday = EXCLUDED.birthday, updated_at = CURRENT_TIMESTAMP
        `, [userId, dateStr, firstName || 'کاربر', '09120000000']);

        userStates.set(chatId, {
          step: 'CUSTOMER_CHECKOUT_READY',
          cartId: currentState.cartId,
          storeId: currentState.storeId,
          selectedShippingMethodId: currentState.selectedShippingMethodId,
          selectedAddressId: currentState.selectedAddressId
        });

        await bot?.sendMessage(chatId, '✅ اطلاعات سفارش آماده است.', {reply_markup:{keyboard:[[{text:'✅ ثبت سفارش'}],[{text:'🔙 بازگشت'}]],resize_keyboard:true}});
        return;
      }





      if (currentState.step === 'CUSTOMER_CART_MANAGEMENT_SELECT') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
          await renderCustomerCartView(chatId, cartId, storeId);
          return;
        }

        const cartManagementItems = currentState.cartManagementItems || [];
        const matchedItem = cartManagementItems.find((item: any) => {
          const productTitle = formatProductTitle(item.name, item.tag);
          return productTitle === text || item.name === text;
        });

        if (!matchedItem) {
          bot?.sendMessage(chatId, '⚠️ لطفاً یکی از محصولات موجود در لیست را انتخاب کنید.');
          return;
        }

        userStates.set(chatId, {
          ...currentState,
          step: 'CUSTOMER_CART_ITEM_ACTION',
          selectedCartItemId: matchedItem.cart_item_id,
          selectedCartItemName: matchedItem.name,
          selectedCartItemTag: matchedItem.tag || '',
          selectedCartItemQty: matchedItem.quantity,
          selectedCartItemProductId: matchedItem.product_id
        });

        const productTitle = formatProductTitle(matchedItem.name, matchedItem.tag);
        const itemActionKeyboard = {
          reply_markup: {
            keyboard: [
              [{ text: '🔢 تغییر تعداد' }, { text: '🗑 حذف محصول' }],
              [{ text: '🔙 بازگشت' }]
            ],
            resize_keyboard: true
          }
        };

        await bot?.sendMessage(chatId, joinParagraphs(
          `📦 ${productTitle}`,
          '',
          `تعداد در سبد خرید: ${formatNumber(matchedItem.quantity)} عدد`,
          '',
          'چه کاری میخواهید انجام دهید؟'
        ), itemActionKeyboard);
        return;
      }

      if (currentState.step === 'CUSTOMER_CART_ITEM_ACTION') {
        if (text === '🔙 بازگشت') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const items = await getCartItemsWithDetails(cartId);
          userStates.set(chatId, {
            step: 'CUSTOMER_CART_MANAGEMENT_SELECT',
            cartId,
            storeId,
            cartManagementItems: items
          });
          const rows: any[] = items.map((item: any) => {
            const productTitle = formatProductTitle(item.name, item.tag);
            return [{ text: productTitle }];
          });
          rows.push([{ text: '🔙 بازگشت' }]);
          const managementSelectKeyboard = {
            reply_markup: {
              keyboard: rows,
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '⚙️ مدیریت سبد خرید',
            '',
            'محصول مورد نظر رو انتخاب کنید:'
          ), managementSelectKeyboard);
          return;
        }

        if (text === '🔢 تغییر تعداد') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CART_WAITING_FOR_QUANTITY'
          });
          const qtyKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '🔙 بازگشت' }, { text: '❌ انصراف' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, '✨ تعداد مورد نظر خودتون را وارد کنید', qtyKeyboard);
          return;
        }

        if (text === '🗑 حذف محصول') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CART_DELETE_CONFIRM'
          });

          const productName = currentState.selectedCartItemName || 'محصول';
          const productTag = currentState.selectedCartItemTag || '';
          const productTitle = formatProductTitle(productName, productTag);
          const deleteConfirmKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '✅ بله، حذف شود' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };

          await bot?.sendMessage(chatId, `«${productTitle}» از سبد خرید حذف بشه؟`, deleteConfirmKeyboard);
          return;
        }

        bot?.sendMessage(chatId, '⚠️ گزینه نامعتبر است.');
        return;
      }

      if (currentState.step === 'CUSTOMER_CART_WAITING_FOR_QUANTITY') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CART_ITEM_ACTION'
          });
          const productName = currentState.selectedCartItemName || 'محصول';
          const productTag = currentState.selectedCartItemTag || '';
          const productTitle = formatProductTitle(productName, productTag);
          const itemActionKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '🔢 تغییر تعداد' }, { text: '🗑 حذف محصول' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            `📦 ${productTitle}`,
            '',
            `تعداد در سبد خرید: ${formatNumber(currentState.selectedCartItemQty || 1)} عدد`,
            '',
            'چه کاری میخواهید انجام دهید؟'
          ), itemActionKeyboard);
          return;
        }

        if (text === '❌ انصراف') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_CANCEL_CONFIRM', cartId, storeId });
          const cancelKb = {
            reply_markup: {
              keyboard: [
                [{ text: '✅ بله، انصراف' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '❌ از خرید انصراف میدهید؟',
            '',
            'با انصراف، محصولات این سبد خرید حذف میشوند.'
          ), cancelKb);
          return;
        }

        const newQty = parseInt(normalizeDigits(text), 10);
        if (isNaN(newQty) || newQty < 1) {
          bot?.sendMessage(chatId, '⚠️ لطفاً یک عدد معتبر بزرگتر یا مساوی ۱ وارد کنید.');
          return;
        }

        const productId = currentState.selectedCartItemProductId;
        const prodRes = await pool.query('SELECT stock, is_active, public_id FROM products WHERE id = $1', [productId]);
        if (prodRes.rows.length === 0 || !prodRes.rows[0].is_active) {
          bot?.sendMessage(chatId, '⚠️ محصول مورد نظر دیگر در دسترس نیست.');
          userStates.set(chatId, { step: 'NONE' });
          return;
        }
        const productStock = prodRes.rows[0].stock;
        if (newQty > productStock) {
          bot?.sendMessage(chatId, `⚠️ موجودی کافی نیست. حداکثر تعداد قابل سفارش: ${formatNumber(productStock)}`);
          return;
        }

        const cartItemId = currentState.selectedCartItemId;
        const cartId = currentState.cartId;
        const storeId = currentState.storeId;
        const productName = currentState.selectedCartItemName || 'محصول';
        const productTag = currentState.selectedCartItemTag || '';
        const productTitle = formatProductTitle(productName, productTag);

        await pool.query('UPDATE cart_items SET quantity = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [newQty, cartItemId]);

        await bot?.sendMessage(chatId, `✨ تعداد «${productTitle}» به ${formatNumber(newQty)} عدد تغییر کرد.`);
        userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
        await renderCustomerCartView(chatId, cartId, storeId);
        return;
      }

      if (currentState.step === 'CUSTOMER_CART_DELETE_CONFIRM') {
        if (text === '🔙 بازگشت') {
          userStates.set(chatId, {
            ...currentState,
            step: 'CUSTOMER_CART_ITEM_ACTION'
          });
          const productName = currentState.selectedCartItemName || 'محصول';
          const productTag = currentState.selectedCartItemTag || '';
          const productTitle = formatProductTitle(productName, productTag);
          const itemActionKeyboard = {
            reply_markup: {
              keyboard: [
                [{ text: '🔢 تغییر تعداد' }, { text: '🗑 حذف محصول' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            `📦 ${productTitle}`,
            '',
            `تعداد در سبد خرید: ${formatNumber(currentState.selectedCartItemQty || 1)} عدد`,
            '',
            'چه کاری میخواهید انجام دهید؟'
          ), itemActionKeyboard);
          return;
        }

        if (text === '✅ بله، حذف شود') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          const cartItemId = currentState.selectedCartItemId;
          const productName = currentState.selectedCartItemName || 'محصول';
          const productTag = currentState.selectedCartItemTag || '';
          const productTitle = formatProductTitle(productName, productTag);

          if (!cartId || !cartItemId) {
            bot?.sendMessage(chatId, '⚠️ درخواست نامعتبر است.', cartReplyKeyboard);
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            return;
          }

          const delRes = await pool.query(
            `DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.id AND ci.id = $1 AND c.id = $2 AND c.user_id = (SELECT id FROM users WHERE telegram_id = $3) RETURNING ci.cart_id, c.store_id`,
            [cartItemId, cartId, telegramId]
          );

          if (delRes.rows.length === 0) {
            bot?.sendMessage(chatId, '⚠️ آیتم مورد نظر یافت نشد.', cartReplyKeyboard);
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            return;
          }

          await bot?.sendMessage(chatId, `✨ «${productTitle}» از سبد خرید حذف شد.`);

          const remainingItems = await getCartItemsWithDetails(cartId);
          if (remainingItems.length > 0) {
            userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
            await renderCustomerCartView(chatId, cartId, storeId);
          } else {
            userStates.set(chatId, { step: 'NONE' });
            await bot?.sendMessage(chatId, 'سبد خرید خالی شد.', customerHomeKeyboard);
          }
          return;
        }

        bot?.sendMessage(chatId, '⚠️ گزینه نامعتبر است.');
        return;
      }



      if (currentState.step === 'CUSTOMER_WAITING_FOR_QUANTITY') {
        if (text === '❌ انصراف') {
          const cartId = currentState.cartId;
          const storeId = currentState.storeId;
          userStates.set(chatId, { step: 'CUSTOMER_CART_CANCEL_CONFIRM', cartId, storeId, publicId: currentState.publicId });
          const cancelKb = {
            reply_markup: {
              keyboard: [
                [{ text: '✅ بله، انصراف' }],
                [{ text: '🔙 بازگشت' }]
              ],
              resize_keyboard: true
            }
          };
          await bot?.sendMessage(chatId, joinParagraphs(
            '❌ از خرید انصراف میدهید؟',
            '',
            'با انصراف، محصولات این سبد خرید حذف میشوند.'
          ), cancelKb);
          return;
        }
        const qty = parseInt(normalizeDigits(text), 10);
        if (isNaN(qty) || qty <= 0) {
          bot?.sendMessage(chatId, '⚠️ لطفاً یک عدد معتبر برای تعداد وارد کنید.');
          return;
        }

        const publicId = currentState.publicId;
        const product = publicId ? await getActiveProductByPublicId(publicId) : null;
        if (!product || product.stock <= 0) {
          bot?.sendMessage(chatId, '⚠️ محصول مورد نظر دیگر در دسترس نیست.');
          userStates.set(chatId, { step: 'NONE' });
          return;
        }

        const cartId = currentState.cartId;
        const productId = product.id;
        const storeId = product.store_id;

        const client = await pool.connect();
        let existingQty = 0;
        let hasExisting = false;
        try {
          const existingItemRes = await client.query('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3', [cartId, productId, currentState.selectedVariantId || null]);
          if (existingItemRes.rows.length > 0) {
            existingQty = existingItemRes.rows[0].quantity;
            hasExisting = true;
          }
        } finally {
          client.release();
        }

        const effectiveStock = currentState.selectedVariantId ? Number(currentState.productStock||0) : product.stock;
        const remainingAddable = Math.max(0, effectiveStock - existingQty);
        const resultingQty = existingQty + qty;
        if (resultingQty > effectiveStock) {
          const limitMsg = `⚠️ امکان افزودن این تعداد وجود ندارد.\n\nدر حال حاضر ${formatNumber(existingQty)} عدد از این محصول در سبد خرید شماست.\nحداکثر ${formatNumber(remainingAddable)} عدد دیگر میتوانید اضافه کنید.`;
          await bot?.sendMessage(chatId, limitMsg);
          if (remainingAddable <= 0) {
            userStates.set(chatId, { step: 'NONE' });
            await sendCustomerProductView(chatId, product);
          }
          return;
        }

        const client2 = await pool.connect();
        try {
          if (hasExisting) {
            await client2.query('UPDATE cart_items SET quantity = $1, updated_at = CURRENT_TIMESTAMP WHERE cart_id = $2 AND product_id = $3 AND variant_id IS NOT DISTINCT FROM $4', [resultingQty, cartId, productId, currentState.selectedVariantId || null]);
          } else {
            await client2.query('INSERT INTO cart_items (cart_id, product_id, quantity, variant_id) VALUES ($1, $2, $3, $4)', [cartId, productId, qty, currentState.selectedVariantId || null]);
          }
        } finally {
          client2.release();
        }

        userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
        const productTitle = formatProductTitle(product.name, product.tag);
        await bot?.sendMessage(chatId, joinParagraphs(
          productTitle,
          '',
          'به سبد خرید اضافه شد 🛒'
        ), cartReplyKeyboard);
        await renderCustomerCartView(chatId, cartId, storeId);
        return;
      }
    } catch (err: any) {
      console.error('Error handling message in orderBot:', err);
    }
  });


  async function sendNextVariantOption(chatId:number, product:any, state:UserState) {
    const selections = state.optionSelections || {};
    const index = state.optionStepIndex || 0;
    const option = product.options?.[index];
    if (!option) return false;
    const selectedIds = Object.values(selections).map(Number);
    const viable = product.variants.filter((v:any) => v.stock > 0 && selectedIds.every(id => (v.value_ids||[]).map(Number).includes(id)));
    const viableIds = new Set(viable.flatMap((v:any)=>(v.value_ids||[]).map(Number)));
    const values = option.values.filter((v:any)=>viableIds.has(Number(v.id)));
    await orderBot?.sendMessage(chatId, `${option.name} را انتخاب کنید:`, {reply_markup:{inline_keyboard:values.map((v:any)=>[{text:v.value,callback_data:`opt_${product.public_id}_${index}_${v.id}`}])}});
    return true;
  }

  orderBot.on('callback_query', async (query) => {
    try {
      const chatId = query.message?.chat.id;
      const data = query.data;
      const username = query.from?.username || query.from?.first_name || 'User';
      const telegramId = query.from?.id?.toString() || '';

      addLog('incoming', `[OrderBot] Callback query: "${data}"`, `@${username}`);

      if (data && data.startsWith('view_cart_') && chatId) {
        await bot?.answerCallbackQuery(query.id).catch(() => {});
        const storeId = parseInt(data.substring(10).trim(), 10);
        const userId = await getCanonicalUserId(pool, telegramId, username, query.from?.first_name || 'User');
        const cartId = await getOrCreateActiveCart(userId, storeId);
        userStates.set(chatId, { step: 'CUSTOMER_CART_VIEW', cartId, storeId });
        await renderCustomerCartView(chatId, cartId, storeId);
        return;
      }

      if (data && data.startsWith('opt_') && chatId) {
        await orderBot?.answerCallbackQuery(query.id).catch(()=>{});
        const m = data.match(/^opt_(.+)_(\d+)_(\d+)$/); if(!m) return;
        const [,publicId,indexText,valueText]=m; const product=await getActiveProductByPublicId(publicId); if(!product) return;
        const state=userStates.get(chatId)||{step:'CUSTOMER_VARIANT_SELECT'}; const index=Number(indexText); const valueId=Number(valueText);
        state.optionSelections={...(state.optionSelections||{}),[String(index)]:valueId}; state.optionStepIndex=index+1;
        if(state.optionStepIndex < product.options.length){ userStates.set(chatId,state); await sendNextVariantOption(chatId,product,state); return; }
        const ids=Object.values(state.optionSelections).map(Number); const variant=product.variants.find((v:any)=>ids.every(id=>(v.value_ids||[]).map(Number).includes(id)) && (v.value_ids||[]).length===ids.length && Number(v.stock)>0);
        if(!variant){await orderBot?.sendMessage(chatId,'⚠️ این ترکیب در حال حاضر موجود نیست.');return;}
        const userId=await getCanonicalUserId(pool,telegramId,username,query.from?.first_name||'User'); const cartId=await getOrCreateActiveCart(userId,product.store_id);
        userStates.set(chatId,{...state,step:'CUSTOMER_WAITING_FOR_QUANTITY',cartId,selectedVariantId:Number(variant.id),productStock:Number(variant.stock),productSalePrice:Number(variant.sale_price),productName:product.name,currentCartQty:0});
        await orderBot?.sendMessage(chatId,`تعداد را وارد کنید (حداکثر ${formatNumber(variant.stock)}):`,{reply_markup:{keyboard:[[{text:'❌ انصراف'}]],resize_keyboard:true}}); return;
      }

      if (data && data.startsWith('buy_') && chatId) {
        await bot?.answerCallbackQuery(query.id).catch(() => {});
        const publicId = data.substring(4).trim();
        if (!publicId) {
          bot?.sendMessage(chatId, '⚠️ لینک محصول نامعتبر است.');
          return;
        }
        const product = await getActiveProductByPublicId(publicId);
        if (!product || product.stock <= 0) {
          bot?.sendMessage(chatId, '⚠️ این محصول موجود نیست.');
          return;
        }
        const userId = await getCanonicalUserId(pool, telegramId, username, query.from?.first_name || 'User');
        const cartId = await getOrCreateActiveCart(userId, product.store_id);

        const cartItemRes = await pool.query('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2', [cartId, product.id]);
        const currentCartQty = cartItemRes.rows.length > 0 ? cartItemRes.rows[0].quantity : 0;
        const remainingAddable = product.stock - currentCartQty;

        if (remainingAddable <= 0) {
          const limitMsg = `⚠️ حداکثر تعداد قابل سفارش از این محصول (موجودی کل: ${formatNumber(product.stock)}) در حال حاضر در سبد خرید شما موجود است.`;
          const cartAccessKb = {
            reply_markup: {
              inline_keyboard: [
                [{ text: '🛒 سبد خرید', callback_data: `view_cart_${product.store_id}` }]
              ]
            }
          };
          await bot?.sendMessage(chatId, limitMsg, cartAccessKb);
          return;
        }

        if (product.options?.length) {
          const variantState: UserState = { step:'CUSTOMER_VARIANT_SELECT', productId:product.id, publicId:product.public_id, storeId:product.store_id, cartId, optionSelections:{}, optionStepIndex:0, productOptions:product.options };
          userStates.set(chatId, variantState);
          await sendNextVariantOption(chatId, product, variantState);
          return;
        }
        userStates.set(chatId, {
          step: 'CUSTOMER_WAITING_FOR_QUANTITY',
          productId: product.id,
          publicId: product.public_id,
          storeId: product.store_id,
          productStock: product.stock,
          productSalePrice: product.sale_price,
          productName: product.name,
          currentCartQty,
          cartId
        });
        const qtyKeyboard = {
          reply_markup: {
            keyboard: [
              [{ text: '❌ انصراف' }]
            ],
            resize_keyboard: true
          }
        };
        orderBot?.sendMessage(chatId, '✨ تعداد مورد نظر خودتون را وارد کنید', qtyKeyboard);
        return;
      }
    } catch (err: any) {
      console.error('Error handling callback_query in orderBot:', err);
    }
  });
}

async function initOrderBot() {
  try {
    if (!ORDER_TOKEN || (SELLER_TOKEN && ORDER_TOKEN === SELLER_TOKEN)) {
      isOrderPolling = false;
      addLog('system', `OrderBot polling skipped: TELEGRAM_ORDER_BOT_TOKEN is not set or is identical to SELLER_TOKEN.`);
      return;
    }
    if (orderBot) {
      try {
        await orderBot.stopPolling({ cancel: true });
      } catch (e) {}
    }
    orderBot = new TelegramBot(ORDER_TOKEN, { polling: false });
    try {
      await orderBot.deleteWebHook({ drop_pending_updates: true });
    } catch (e) {}

    orderBot.on('polling_error', (error: any) => {
      if (error.code === 'ETELEGRAM' && error.message && error.message.includes('409 Conflict')) {
        console.warn('OrderBot 409 Conflict: Another polling instance is running.');
        isOrderPolling = false;
      } else {
        console.error('OrderBot polling error:', error.message || error);
      }
    });

    await orderBot.startPolling();
    isOrderPolling = true;
    addLog('system', `OrderBot initialized successfully for ${ORDER_BOT_USERNAME} with polling enabled.`);

    setupOrderBotListeners();
  } catch (err: any) {
    isOrderPolling = false;
    addLog('system', `Failed to initialize OrderBot: ${err.message}`);
  }
}

async function initBots() {
  await initSellerBot();
  await initOrderBot();
}

// API Routes

// Launch release gate: preserve dormant code and data; reject direct API access.
const FUTURE_MESSAGE='این قابلیت در نسخه‌های آینده دکان در دسترس قرار می‌گیرد.';
app.use('/api', (req,res,next)=>{
 const path=req.path.toLowerCase();
 const blocked=/(^|\/)(sms|loyalty|club|installments?|platform-affiliate|affiliate|marketer)(\/|$)/.test(path) ||
  /(^|\/)(payment-providers|store\/online-payments)(\/|$)/.test(path) ||
  /(^|\/)(product-image-watermark|watermark)(\/|$)/.test(path);
 const body=JSON.stringify(req.body||{});
 const forbiddenWrite=req.method!=='GET'&&req.method!=='HEAD'&&(/watermark(enabled|_enabled)?/i.test(body)||/onlinePaymentsEnabled|online_payments_enabled|smsEnabled/i.test(body));
 if(blocked||forbiddenWrite)return res.status(403).json({error:'FEATURE_COMING_SOON',message:FUTURE_MESSAGE});
 next();
});
app.use('/api/seller', createSellerRouter(async (telegramId, code) => {
  if (!sellerBot) throw new Error('SELLER_BOT_NOT_READY');
  await sellerBot.sendMessage(Number(telegramId), `🔐 کد ورود به پنل فروشنده: ${code}\n\nاین کد تا ۱۰ دقیقه معتبر است.`);
}));
app.use('/api/admin', createAdminRouter());
app.use('/api/affiliate', createAffiliateRouter());
app.use('/api/storefront', createStorefrontRouter());

app.get('/api/public/products/:id/image', async (req,res) => {
  try {
    const q=await pool.query(
      `SELECT storage_path,mime,image_data
       FROM product_images pi
       JOIN products p ON p.id=pi.product_id
       WHERE p.id=$1
         AND p.status='PUBLISHED'
         AND p.is_active=true
         AND (pi.storage_path IS NOT NULL OR pi.image_data IS NOT NULL)
       ORDER BY pi.sort_order
       LIMIT 1 OFFSET $2`,
      [req.params.id,Math.max(0,Math.min(9,Number(req.query.index)||0))]
    );

    if(!q.rowCount)return res.status(404).end();

    const image=q.rows[0];
    res.setHeader('Cache-Control','public, max-age=86400');

    if(image.storage_path){
      const fileName=String(image.storage_path);
      if(!/^[0-9a-f-]+\.(jpg|png|webp)$/i.test(fileName)){
        return res.status(404).end();
      }
      return res.sendFile(path.join(PRODUCT_IMAGE_DIR,fileName));
    }

    if(image.image_data){
      res.type(image.mime||'image/jpeg');
      return res.send(image.image_data);
    }

    return res.status(404).end();
  } catch {
    res.status(404).end();
  }
});

// Public growth-demo data: immutable, synthetic, and never backed by a real store.
const growthDemoCatalog = Object.freeze([
  {id:1,name:'ساعت کلاسیک',sale_price:2450000,stock:12},
  {id:2,name:'کیف چرمی',sale_price:1390000,stock:24},
  {id:3,name:'عینک آفتابی',sale_price:980000,stock:18},
  {id:4,name:'کفش اسپرت',sale_price:3100000,stock:8},
  {id:5,name:'پیراهن کتان',sale_price:750000,stock:31},
  {id:6,name:'هدفون بی‌سیم',sale_price:1850000,stock:15},
  {id:7,name:'کت زمستانی',sale_price:4280000,stock:9},
  {id:8,name:'کوله شهری',sale_price:1120000,stock:22}
]);
app.use('/api/demo', (req, res, next) => {
  if(process.env.NODE_ENV==='production')return res.sendStatus(404);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({error:'حساب دمو فقط‌خواندنی است.'});
  next();
});
// Isolated guest data: no database sessions, no seller writes, no access to production store IDs.
app.use('/api/demo/seller', (req, res, next) => {
  res.setHeader('Cache-Control','no-store');
  if(req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({error:'حساب مهمان فقط‌خواندنی است.'});
  next();
});
const demoSellerStore={id:0,name:'فروشگاه نمونه دکان',slug:'dokan-demo',plan:'ROSHD',plan_ends_at:'2099-12-31T00:00:00Z',description:'فروشگاه آزمایشی اشتراک رشد',low_stock_threshold:5,cod_enabled:true,online_payments_enabled:false};
// Synthetic guest records; never fetched from seller or customer tables.
const demoReviews = [
 {id:101,product_id:1,product_name:'ساعت کلاسیک',customer_name:'خریدار نمونه',rating:5,body:'بسته‌بندی مرتب بود و محصول مطابق توضیحات رسید.',created_at:'2026-09-21T12:00:00Z',is_verified_purchase:true,is_visible:true,helpful_count:8,open_reports:0,reply_body:'از اعتمادتان به فروشگاه سپاسگزاریم.'},
 {id:102,product_id:2,product_name:'کیف چرمی',customer_name:'مشتری آزمایشی',rating:4,body:'کیفیت دوخت خوب بود.',created_at:'2026-09-23T12:00:00Z',is_verified_purchase:true,is_visible:true,helpful_count:3,open_reports:0,reply_body:null},
 {id:103,product_id:3,product_name:'عینک آفتابی',customer_name:'خریدار نمونه',rating:5,body:'از خرید راضی بودم.',created_at:'2026-09-25T12:00:00Z',is_verified_purchase:true,is_visible:true,helpful_count:5,open_reports:1,reply_body:null},
];
const demoQuestions = [
 {id:201,product_name:'ساعت کلاسیک',question:'آیا بند ساعت قابل تنظیم است؟',customer_name:'مشتری نمونه',created_at:'2026-09-22T12:00:00Z',is_visible:true,seller_answer_count:1,answer_count:1,report_count:0,answers:[{id:301,isVisible:true,isSeller:true,verifiedBuyer:false,helpful:4,answer:'بله، بند این مدل قابل تنظیم است.'}]},
 {id:202,product_name:'کیف چرمی',question:'ابعاد کیف چقدر است؟',customer_name:'خریدار آزمایشی',created_at:'2026-09-24T12:00:00Z',is_visible:true,seller_answer_count:0,answer_count:0,report_count:0,answers:[]},
];
const demoDiscounts = [
 {id:401,code:'WELCOME10',discount_type:'PERCENT',value:10,scope:'ALL',is_active:true,duration_days:7,created_at:'2026-09-25T12:00:00Z',expires_at:'2099-12-31T00:00:00Z'},
 {id:402,code:'SPECIAL200',discount_type:'FIXED',value:200000,scope:'ALL',is_active:false,duration_days:0,created_at:'2026-09-25T12:00:00Z',expires_at:null},
];
const demoOrders=Array.from({length:6},(_,i)=>({id:i+1,public_id:'DEMO-'+(1001+i),recipient_name:['آرمان رضایی','مریم محمدی','علی احمدی','سارا کریمی','نرگس حسینی','رضا نادری'][i],created_at:new Date(Date.now()-(i+1)*86400000).toISOString(),item_count:1,shipping_method_name:'پست پیشتاز',payment_method:'CARD',payment_status:i===0?'RECEIPT_SUBMITTED':'PAID',status:i%2?'SHIPPED':'PREPARING',total:1250000+i*320000,subtotal:1250000+i*320000,shipping_total:0,discount_total:0,tax_total:0,service_fee_total:0,items:[{id:i+1,product_name:'محصول نمونه',quantity:1,sale_price:1250000+i*320000}]}));
app.get('/api/demo/seller/*',(req,res)=>{
 const demoSegments=String(req.params[0]||'').split('/').filter(Boolean);
 const key=demoSegments[0]||'';
 const products=growthDemoCatalog.map((p:any)=>({...p,store_id:0,tag:'نمونه',description:'محصول آزمایشی برای نمایش امکانات دکان',purchase_price:Math.round(p.sale_price*.7),is_active:true,unlimited_stock:false,images:[],variants:[],options:[],min_sale_price:p.sale_price,max_sale_price:p.sale_price}));
 if(key==='me')return res.json({store:demoSellerStore});
 if(key==='products')return res.json(demoSegments.length>1?(products.find((p:any)=>String(p.id)===demoSegments[1])||products[0]):products);
 if(key==='dashboard')return res.json({sales_today:1980000,sales_month:28400000,profit_today:540000,profit_month:8100000,orders_today:3,orders_month:128,customers_count:47,reviews_count:18,avg_rating:4.7,wishlist_count:62,pendingOrders:demoOrders.filter(o=>o.status==='PREPARING'),topProducts:products.slice(0,3).map((p:any,i:number)=>({product_id:p.id,product_name:p.name,quantity:20-i*4,sales_total:p.sale_price*(20-i*4)})),lowStock:products.filter((p:any)=>p.stock<10),stockWatchers:[],recentOrders:demoOrders.slice(0,4)});
 if(key==='orders')return res.json(demoSegments.length>1?{...demoOrders[0],recipient_mobile:'09120000000',province:'تهران',city:'تهران',postal_address:'خیابان نمونه، پلاک ۱۲، واحد ۳',postal_code:'1234567890',customer_note:'لطفاً قبل از ارسال هماهنگ کنید.',receipts:[{id:9001,status:'PENDING',created_at:new Date().toISOString()}],events:[{id:1,event_type:'CREATED',created_at:demoOrders[0].created_at}]}:demoOrders);
 if(key==='customers')return res.json(demoSegments.length>1?{customer:{id:1,full_name:'مشتری نمونه',mobile:'09120000000',total_spend:3500000,order_count:2,points:50},orders:demoOrders.slice(0,2),ledger:[],reviews:[]}:demoOrders.map((o,i)=>({id:i+1,full_name:o.recipient_name,mobile:'0912000000'+i,order_count:2,total_spend:o.total*2,points:30,review_count:1,last_purchase:o.created_at})));
 if(key==='subscription')return res.json({subscription:{plan:'ROSHD',status:'ACTIVE',ends_at:'2099-12-31T00:00:00Z'},payableToman:4980000,discountToman:0});
 if(key==='shipping')return res.json([{id:1,name:'پست پیشتاز',price:85000,delivery_time:'۲ تا ۴ روز کاری',is_active:true},{id:2,name:'پیک',price:120000,delivery_time:'همان روز',is_active:true}]);
 if(key==='notifications-v2')return res.json([{id:1,title:'سفارش جدید ثبت شد',body:'سفارش نمونه DEMO-1001 در انتظار آماده‌سازی است.',is_read:false,target_path:'orders',entity_type:'order',created_at:'2026-10-08T09:00:00Z'},{id:2,title:'نظر جدید مشتری',body:'برای ساعت کلاسیک یک نظر جدید ثبت شد.',is_read:true,target_path:'reviews',entity_type:'review',created_at:'2026-10-07T09:00:00Z'}]);
 if(key==='payment-cards')return res.json([{id:1,card_number:'**** **** **** ۱۲۳۴',holder_name:'فروشگاه نمونه دکان',is_active:true}]);
 if(key==='reviews'){
   const status=String(req.query.status||'all'),search=String(req.query.search||'').trim();
   const items=demoReviews.filter(x=>(status==='all'||(status==='new'&&!x.reply_body)||(status==='replied'&&!!x.reply_body)||(status==='reported'&&x.open_reports>0)||(status==='hidden'&&!x.is_visible))&&(!search||[x.product_name,x.customer_name,x.body].some(v=>v.includes(search))));
   return res.json({items,summary:{total:demoReviews.filter(x=>x.is_visible).length,average:Math.round(demoReviews.reduce((sum,x)=>sum+x.rating,0)/demoReviews.length*10)/10}});
 }
 if(key==='questions'){
   const status=String(req.query.status||'ALL'),search=String(req.query.search||'').trim();
   return res.json(demoQuestions.filter(x=>(status==='ALL'||(status==='UNANSWERED'&&!x.seller_answer_count)||(status==='ANSWERED'&&!!x.seller_answer_count)||(status==='REPORTED'&&x.report_count>0)||(status==='HIDDEN'&&!x.is_visible))&&(!search||[x.product_name,x.question].some(v=>v.includes(search)))));
 }
 if(key==='discounts')return res.json(demoDiscounts);
 if(key==='discount-products')return res.json(products.map((p:any)=>({id:p.id,name:p.name,sale_price:p.sale_price})));
 if(key==='rules')return res.json([{id:1,title:'شرایط ارسال',description:'سفارش‌ها پس از تأیید پرداخت، آماده و طبق روش انتخابی ارسال می‌شوند.',is_active:true},{id:2,title:'بازگشت کالا',description:'شرایط مرجوعی در زمان خرید به اطلاع مشتری می‌رسد.',is_active:true}]);
 if(key==='faqs')return res.json([{id:1,question:'چطور سفارش ثبت کنم؟',answer:'محصول را به سبد خرید اضافه کنید و مراحل ثبت سفارش را ادامه دهید.',is_active:true},{id:2,question:'سفارش من چه زمانی ارسال می‌شود؟',answer:'زمان تحویل در روش ارسال انتخاب‌شده نمایش داده می‌شود.',is_active:true}]);
 if(key==='payment-providers')return res.json({registry:{ONLINE:{},INSTALLMENT:{}},connections:[]});
 if(key==='platform-affiliate')return res.json({account:{iban:''},monthlySales:0,earned:'0',available:'0',history:[],link:'/demo'});
 if(key==='fees')return res.json({tax_enabled:false,tax_percent:0,service_fee_enabled:false,service_fee_toman:0});
 if(key==='loyalty')return res.json({config:{birthday_enabled:true,birthday_message:'تولدت مبارک! از همراهی شما خوشحالیم.',birthday_gift_enabled:true,birthday_gift_type:'PERCENT',birthday_gift_value:10,birthday_gift_validity_days:7,points_enabled:true,points_spend_amount:100000,points_earned:1,points_value_toman:1000,return_enabled:true,return_after_days:90,return_code:'WELCOME_BACK',return_discount_type:'PERCENT',return_discount_value:15,return_validity_days:7},summary:{upcomingBirthdays:3,activePoints:420,returnCustomers:7,returningCustomers:7}});
 if(key==='sms-center')return res.json({store:{...demoSellerStore,sms_balance:240},packages:[{messages:100,price_toman:150000},{messages:500,price_toman:650000},{messages:1000,price_toman:1200000}],preferences:[{event_type:'NEW_ORDER',is_enabled:true},{event_type:'ORDER_SHIPPED',is_enabled:true},{event_type:'NEW_REVIEW',is_enabled:true},{event_type:'BIRTHDAY',is_enabled:false},{event_type:'RETURN_CUSTOMER',is_enabled:false}],pendingPurchase:null,ledger:[{event_type:'NEW_ORDER',status:'SENT',created_at:'2026-10-07T12:00:00Z'},{event_type:'ORDER_SHIPPED',status:'SENT',created_at:'2026-10-06T12:00:00Z'}]});
 return res.status(404).json({error:'این بخش از داده‌های نمونه هنوز تعریف نشده است.'});
});
app.get('/api/demo/growth', (_req, res) => res.json({
  store:{id:'demo-only',name:'فروشگاه نمونه دکان',plan:'ROSHD',demo:true},
  metrics:{products:8,orders:128,sales_toman:28400000},
  products:growthDemoCatalog
}));
app.get("/api/health", async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await pool.query('SELECT 1');
    if (!databaseReady) return res.status(503).json({ status: 'unavailable' });
    return res.json({ status: 'ok' });
  } catch {
    return res.status(503).json({ status: 'unavailable' });
  }
});

app.use('/api/bot',(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(process.env.NODE_ENV==='production' && req.path==='/simulate')return res.sendStatus(404);
  if(!verifyAdminKey(req.get('X-Admin-Key')))return res.status(401).json({error:'UNAUTHORIZED'});
  next();
});

app.get("/api/bot/status", (req, res) => {
  res.json({
    sellerBot: {
      username: SELLER_BOT_USERNAME,
      configured: Boolean(SELLER_TOKEN),
      isPolling: isSellerPolling
    },
    orderBot: {
      username: ORDER_BOT_USERNAME,
      configured: Boolean(ORDER_TOKEN),
      isPolling: isOrderPolling
    },
    uptime: process.uptime(),
    logsCount: interactionLogs.length
  });
});

app.get("/api/bot/logs", (req, res) => {
  res.json(interactionLogs);
});

app.post("/api/bot/send", async (req, res) => {
  const {chatId,text}=req.body ?? {};
  if(!/^-?\d{1,20}$/.test(String(chatId)) || typeof text!=='string' || !text.trim() || text.length>4096)return res.status(400).json({error:'INVALID_MESSAGE'});
  try {
    const activeBot = sellerBot || orderBot;
    if (activeBot) {
      await activeBot.sendMessage(chatId, text);
      addLog('outgoing', `Manual send to ${chatId}: "${text}"`);
      res.json({ success: true, message: 'Message sent successfully' });
    } else {
      addLog('outgoing', `Simulated send to ${chatId}: "${text}"`);
      res.json({ success: true, message: 'Bot not active, simulated success' });
    }
  } catch (err: any) {
    res.status(502).json({ success: false, error: 'BOT_SEND_FAILED' });
  }
});

const simulatedStates = new Map<string, UserState>();

app.post("/api/bot/simulate", async (req, res) => {
  try {
    const { text = '/start', username = 'TestUser', telegramId = '123456' } = req.body;
    const simTelegramId = `sim_${telegramId}`;
    const currentState = simulatedStates.get(username) || { step: 'NONE' };

    if (text === 'create_store' || text === '/create' || text === '🏪 ساخت فروشگاه') {
      addLog('incoming', `Simulated request: "${text}"`, `@${username}`);
      const userStores = await getStoresForTelegramUser(simTelegramId);
      if (userStores.length > 0) {
        setTimeout(() => {
          addLog('outgoing', `Simulated sent seller main menu to existing seller`, `@${username}`);
        }, 300);
        res.json({ success: true, reply: '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', isSeller: true });
      } else {
        simulatedStates.set(username, { step: 'WAITING_FOR_STORE_NAME' });
        setTimeout(() => {
          addLog('outgoing', `Simulated reply: "🏪 نام فروشگاهت رو وارد کن:"`, `@${username}`);
        }, 300);
        res.json({ success: true, reply: '🏪 نام فروشگاه\n\nنام فروشگاهت رو وارد کن.\n\nمثلاً: فروشگاه من' });
      }
    } else if (text.startsWith('/start') || text.toLowerCase().includes('start') || text.toLowerCase().includes('سلام')) {
      simulatedStates.set(username, { step: 'NONE' });
      addLog('incoming', `Simulated received: "${text}"`, `@${username}`);
      
      // Check PostgreSQL for existing stores
      const userStores = await getStoresForTelegramUser(simTelegramId);
      if (userStores.length > 0) {
        setTimeout(() => {
          addLog('outgoing', `Simulated sent seller main menu to existing seller`, `@${username}`);
        }, 300);
        res.json({ success: true, reply: '👋 خوش آمدید! از منوی زیر می‌توانید فروشگاه خود را مدیریت کنید:', isSeller: true });
      } else {
        setTimeout(() => {
          addLog('outgoing', `Simulated sent general welcome message`, `@${username}`);
        }, 300);
        const generalWelcomeText = joinParagraphs(
          '👋 به جِلی خوش اومدی!',
          '',
          'اینجا میتونی از فروشگاهها خرید کنی یا فروشگاه خودت رو بسازی و محصولاتت رو بفروشی.',
          '',
          'برای خرید، کافیه از لینک محصول یا فروشگاه وارد بشی.',
          'برای راهاندازی فروشگاه خودت هم گزینه زیر رو بزن.'
        );
        res.json({ success: true, reply: generalWelcomeText, isSeller: false });
      }
    } else if (text === '❌ انصراف') {
      simulatedStates.set(username, { step: 'NONE' });
      addLog('incoming', `Simulated cancel product creation`, `@${username}`);
      res.json({ success: true, reply: 'ساخت محصول لغو شد.' });
    } else if (text === '➕ ساخت محصول') {
      const userStores = await getStoresForTelegramUser(simTelegramId);
      if (userStores.length === 0) {
        addLog('incoming', `Simulated unauthorized create product click`, `@${username}`);
        res.json({ success: false, reply: '⚠️ شما هنوز فروشگاهی نساخته‌اید.' });
      } else {
        const store = userStores[0];
        const activeMethodsRes = await pool.query(
          `SELECT id FROM shipping_methods WHERE store_id = $1 AND is_active = true`,
          [store.id]
        );
        const methods = await getShippingMethodsForStore(store.id);
        if (activeMethodsRes.rows.length === 0) {
          simulatedStates.set(username, { step: 'SHIPPING_METHODS', storeId: store.id, storeName: store.name });
          addLog('incoming', `Simulated create product blocked due to zero active shipping methods`, `@${username}`);
          const msg = '➕ ساخت محصول\n\nبرای ساخت محصول، ابتدا روشهای ارسال فروشگاه را اضافه کنید.';
          res.json({ success: true, reply: msg });
          return;
        }
        simulatedStates.set(username, { step: 'WAITING_FOR_PRODUCT_NAME', storeId: store.id, storeName: store.name, productImages: [] });
        addLog('incoming', `Simulated create product clicked`, `@${username}`);
        res.json({ success: true, reply: '📦 نام محصول\n\nنام محصول را وارد کنید.' });
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_NAME') {
      const productName = text.trim();
      if (!productName) {
        res.json({ success: true, reply: '❌ نام محصول را وارد کنید.' });
      } else if (productName.length > 120) {
        res.json({ success: true, reply: '⚠️ نام محصول نباید بیشتر از ۱۲۰ کاراکتر باشد.' });
      } else {
        simulatedStates.set(username, { step: 'WAITING_FOR_PRODUCT_TAG', storeId: currentState.storeId, storeName: currentState.storeName, productName });
        addLog('incoming', `Simulated product name received: "${productName}", asked for product tag`, `@${username}`);
        res.json({ success: true, reply: '🏷️ تگ محصول\n\nتگ محصول را وارد کنید.' });
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_TAG') {
      const productTag = text.trim();
      if (!productTag) {
        res.json({ success: true, reply: '❌ تگ محصول را وارد کنید.' });
      } else if (productTag.length > 50) {
        res.json({ success: true, reply: '⚠️ تگ محصول نباید بیشتر از ۵۰ کاراکتر باشد.' });
      } else {
        simulatedStates.set(username, { 
          step: 'WAITING_FOR_PRODUCT_PURCHASE_PRICE', 
          storeId: currentState.storeId, 
          storeName: currentState.storeName, 
          productName: currentState.productName, 
          productTag 
        });
        addLog('incoming', `Simulated product tag received: "${productTag}", asked for purchase price`, `@${username}`);
        res.json({ success: true, reply: '💰 قیمت خرید\n\nقیمت خرید محصول را به تومان وارد کنید.' });
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_PURCHASE_PRICE') {
      const validation = normalizeAndValidatePrice(text, true, '350000');
      if (!validation.valid) {
        addLog('incoming', `Simulated rejected invalid purchase price: "${text}"`, `@${username}`);
        res.json({ success: true, reply: validation.error || 'قیمت معتبر نیست.' });
      } else {
        const productPurchasePrice = validation.value!;
        simulatedStates.set(username, {
          step: 'WAITING_FOR_PRODUCT_SALE_PRICE',
          storeId: currentState.storeId,
          storeName: currentState.storeName,
          productName: currentState.productName,
          productTag: currentState.productTag,
          productPurchasePrice
        });
        addLog('incoming', `Simulated purchase price recorded: ${productPurchasePrice}, asked for sale price`, `@${username}`);
        res.json({ success: true, reply: '💵 قیمت فروش\n\nقیمت فروش محصول را به تومان وارد کنید.' });
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_SALE_PRICE') {
      const validation = normalizeAndValidatePrice(text, false, '490000');
      if (!validation.valid) {
        addLog('incoming', `Simulated rejected invalid sale price: "${text}"`, `@${username}`);
        res.json({ success: true, reply: validation.error || 'قیمت معتبر نیست.' });
      } else {
        const productSalePrice = validation.value!;
        simulatedStates.set(username, {
          step: 'WAITING_FOR_PRODUCT_DESCRIPTION',
          storeId: currentState.storeId,
          storeName: currentState.storeName,
          productName: currentState.productName,
          productTag: currentState.productTag,
          productPurchasePrice: currentState.productPurchasePrice,
          productSalePrice
        });
        addLog('incoming', `Simulated sale price recorded: ${productSalePrice}, asked for description`, `@${username}`);
        res.json({ success: true, reply: '📝 توضیحات محصول\n\nتوضیحات محصول را وارد کنید.' });
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_DESCRIPTION') {
      if (text === '⏭️ رد کردن') {
        simulatedStates.set(username, {
          step: 'WAITING_FOR_PRODUCT_STOCK',
          storeId: currentState.storeId,
          storeName: currentState.storeName,
          productName: currentState.productName,
          productTag: currentState.productTag,
          productPurchasePrice: currentState.productPurchasePrice,
          productSalePrice: currentState.productSalePrice,
          productDescription: null
        });
        addLog('incoming', `Simulated product description skipped (set to null), asked for stock`, `@${username}`);
        res.json({ success: true, reply: '📦 موجودی محصول\n\nتعداد موجودی محصول را وارد کنید.' });
      } else {
        const desc = text.trim();
        if (!desc) {
          addLog('incoming', `Simulated rejected empty description`, `@${username}`);
          res.json({ success: true, reply: '⚠️ توضیحات محصول نمی‌تواند خالی باشد. متن توضیحات را وارد کنید یا گزینه رد کردن را انتخاب کنید.' });
        } else if (desc.length > 500) {
          addLog('incoming', `Simulated rejected too long description (${desc.length} chars)`, `@${username}`);
          res.json({ success: true, reply: '⚠️ توضیحات محصول نباید بیشتر از ۵۰۰ کاراکتر باشد.' });
        } else {
          simulatedStates.set(username, {
            step: 'WAITING_FOR_PRODUCT_STOCK',
            storeId: currentState.storeId,
            storeName: currentState.storeName,
            productName: currentState.productName,
            productTag: currentState.productTag,
            productPurchasePrice: currentState.productPurchasePrice,
            productSalePrice: currentState.productSalePrice,
            productDescription: desc
          });
          addLog('incoming', `Simulated product description recorded, asked for stock`, `@${username}`);
          res.json({ success: true, reply: '📦 موجودی محصول\n\nتعداد موجودی محصول را وارد کنید.' });
        }
      }
    } else if (currentState.step === 'WAITING_FOR_PRODUCT_STOCK') {
      const validation = normalizeAndValidateStock(text);
      if (!validation.valid) {
        addLog('incoming', `Simulated rejected invalid stock: "${text}"`, `@${username}`);
        res.json({ success: true, reply: validation.error || 'موجودی معتبر نیست.' });
      } else {
        const productStock = validation.value!;
        simulatedStates.set(username, {
          step: 'PRODUCT_STOCK_COMPLETED',
          storeId: currentState.storeId,
          storeName: currentState.storeName,
          productName: currentState.productName,
          productTag: currentState.productTag,
          productPurchasePrice: currentState.productPurchasePrice,
          productSalePrice: currentState.productSalePrice,
          productDescription: currentState.productDescription,
          productStock
        });
        addLog('incoming', `Simulated product stock recorded: ${productStock}`, `@${username}`);
        res.json({ success: true, reply: `✅ موجودی ثبت شد: ${productStock}` });
      }
    } else if (currentState.step === 'WAITING_FOR_STORE_NAME') {
      const storeName = text.trim();
      simulatedStates.set(username, { step: 'WAITING_FOR_STORE_SLUG', storeName });
      addLog('incoming', `Simulated received store name: "${storeName}"`, `@${username}`);
      setTimeout(() => {
        addLog('outgoing', `Simulated reply: "🔗 یک شناسه برای فروشگاهت انتخاب کن:\nمثلاً: myshop"`, `@${username}`);
      }, 300);
      res.json({ success: true, reply: '🔗 یک شناسه برای فروشگاهت انتخاب کن:\nمثلاً: myshop' });
    } else if (currentState.step === 'WAITING_FOR_STORE_SLUG') {
      const slug = text.trim();
      const slugRegex = /^[a-z0-9_]{3,30}$/;
      if (!slugRegex.test(slug)) {
        addLog('incoming', `Simulated invalid slug: "${slug}"`, `@${username}`);
        setTimeout(() => {
          addLog('outgoing', `Simulated error reply for invalid slug`, `@${username}`);
        }, 300);
        res.json({ success: true, reply: '❌ شناسه نامعتبر است.\nشناسه باید بین ۳ تا ۳۰ کاراکتر و فقط شامل حروف انگلیسی کوچک، اعداد و _ باشد.\nدوباره تلاش کن:' });
      } else {
        const storeName = currentState.storeName!;
        const result = await createStoreInDb(simTelegramId, username, username, storeName, slug);

        if (result.success && result.store) {
          simulatedStates.set(username, { step: 'NONE' });
          addLog('incoming', `Simulated received slug: "${slug}"`, `@${username}`);
          const storeLink = `https://t.me/${orderBotHandle}?start=${slug}`;
          const successText = `🎉 فروشگاهت با موفقیت ساخته شد!\n\n🏪 ${result.store.name}\n\n🔗 لینک اختصاصی فروشگاه:\n${storeLink}\n\nاز منوی زیر میتونی فروشگاهت رو مدیریت کنی 👇`;

          setTimeout(() => {
            addLog('outgoing', `Simulated success reply with slug "${slug}" and seller menu`, `@${username}`);
          }, 300);
          res.json({ success: true, reply: successText, isSeller: true });
        } else {
          addLog('incoming', `Simulated duplicate/error slug: "${slug}"`, `@${username}`);
          setTimeout(() => {
            addLog('outgoing', `Simulated duplicate reply`, `@${username}`);
          }, 300);
          res.json({ success: true, reply: result.message });
        }
      }
    } else if (sellerButtons.includes(text)) {
      const userStores = await getStoresForTelegramUser(simTelegramId);
      if (userStores.length === 0) {
        addLog('incoming', `Simulated unauthorized seller action: "${text}"`, `@${username}`);
        res.json({ success: false, reply: '⚠️ شما هنوز فروشگاهی نساخته‌اید.' });
      } else {
        addLog('incoming', `Simulated seller button click: "${text}"`, `@${username}`);
        res.json({ success: true, reply: `مدیریت فروشگاه از پنل وب انجام می‌شود.\n${process.env.APP_URL || 'آدرس پنل وب در تنظیمات سرور ثبت نشده است.'}` });
      }
    } else {
      addLog('incoming', `Simulated received: "${text}"`, `@${username}`);
      setTimeout(() => {
        addLog('outgoing', `Sent reply: "سلام" with inline keyboard`, `@${username}`);
      }, 300);
      res.json({ success: true, reply: 'سلام' });
    }
  } catch (err: any) {
    console.error('Simulation API error:', err);
    res.status(500).json({ success: false, error: err.message || 'Database connection error' });
  }
});

app.post("/api/bot/restart", (req, res) => {
  res.json({ success: false, message: "Bot reinitialization is disabled." });
});

app.all("/api/*all", (req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});


async function bootstrapRuntime() {
  try {
    await runMigrations();
    await restoreLegacyBotStates();
    databaseReady = true;
    return true;
  } catch (err: any) {
    databaseReady = false;
    console.error('Database bootstrap is unavailable:', err?.message || err);
    return false;
  }
}

// Migrations are required for writes, but optional messaging integrations must
// never delay the HTTP listener or prevent the static site from starting.
await bootstrapRuntime();
const useHttps = process.env.HTTPS === "true";
let server: http.Server | https.Server;

if (useHttps) {
  const certPath = process.env.SSL_CERT_PATH;
  const keyPath = process.env.SSL_KEY_PATH;

  if (!certPath || !keyPath) {
    throw new Error("HTTPS enabled but SSL_CERT_PATH/SSL_KEY_PATH is missing");
  }

  server = https.createServer({
    cert: fs.readFileSync(certPath),
    key: fs.readFileSync(keyPath),
  }, app);
} else {
  server = http.createServer(app);
}

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 300000;
let optionalServicesStarted = false;
function startOptionalServices() {
  if (!databaseReady || optionalServicesStarted) return;
  optionalServicesStarted = true;
  void initBots().catch(err => console.error('Bot startup failed:', err?.message || err));
  void syncCustomBotRuntimes().catch(err => console.error('Custom bot startup failed:', err?.message || err));
  const customBotSyncTimer = setInterval(
    () => syncCustomBotRuntimes().catch(err => console.error('Custom bot sync failed:', err)),
    30_000
  );
  (customBotSyncTimer as any).unref?.();
}
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on ${useHttps ? "https" : "http"}://0.0.0.0:${PORT}`);
  startOptionalServices();
  if (!databaseReady) {
    const databaseRetryTimer = setInterval(async () => {
      if (databaseReady) {
        clearInterval(databaseRetryTimer);
        return;
      }
      if (await bootstrapRuntime()) {
        clearInterval(databaseRetryTimer);
        startOptionalServices();
      }
    }, 30_000);
    (databaseRetryTimer as any).unref?.();
  }
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  const deadline = setTimeout(() => {
    console.error("Dokan shutdown timed out");
    process.exit(1);
  }, 15000);
  deadline.unref();

  stopCustomBotRuntimes();
  const closeServer = new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  const botShutdowns = [sellerBot, orderBot]
    .filter(bot => bot?.isPolling())
    .map(bot => bot!.stopPolling({ cancel: true }));

  const results = await Promise.allSettled([
    closeServer.then(async () => { await flushBotStateWrites(); await pool.end(); }),
    ...botShutdowns,
  ]);
  clearTimeout(deadline);
  const failed = results.some(result => result.status === "rejected");
  if (failed) console.error("Dokan shutdown failed");
  process.exit(failed ? 1 : 0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Convert database/network availability failures into an explicit 503 so
// the reverse proxy can serve the independent maintenance page.
app.use((err: any, _req: any, res: any, next: any) => {
  const code = String(err?.code || '');
  if (/^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|57P0[123]|08)/.test(code)) {
    res.set('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'SERVICE_TEMPORARILY_UNAVAILABLE' });
  }
  return next(err);
});

// Setup Vite middleware for development asynchronously
if (process.env.NODE_ENV !== "production") {
  createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  }).then((vite) => {
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      vite.middlewares(req, res, next);
    });
  }).catch((err) => {
    console.error('Failed to start Vite middleware:', err);
  });
} else {
  const distPath = path.join(process.cwd(), 'dist');
  app.use(express.static(distPath, {
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
  }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}
