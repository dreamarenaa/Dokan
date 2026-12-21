import { Router, type Request, type ErrorRequestHandler } from 'express';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool } from '../db/db.js';
import { splitCustomerAddress, formatCustomerAddress, withAddressSchemaFallback } from '../core/customer-address.js';
import { persianBirthday } from '../core/persian-birthday.js';

const hash = (value:string) => createHash('sha256').update(value).digest('hex');
const token = (req:Request) => req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
export async function customerUser(req:Request, database:Pick<typeof pool,'query'>=pool) {
  const value = token(req);
  if (!value) return null;
  const result = await database.query(
    'SELECT s.user_id FROM customer_web_sessions s JOIN customer_login_accounts a ON a.user_id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>NOW()',
    [hash(value)]
  );
  return result.rows[0]?.user_id ?? null;
}
const digits = (value:unknown) => typeof value === 'string' ? value : '';
const loginError = 'کد ورود نامعتبر است یا منقضی شده است.';
const birthdayError = 'تاریخ تولد شمسی را کامل و درست وارد کنید.';
const accountSql = `SELECT a.phone, COALESCE(p.full_name,'کاربر جدید') name, a.birthdate
  FROM customer_login_accounts a LEFT JOIN customer_profiles p ON p.user_id=a.user_id WHERE a.user_id=$1`;
const testMode = (phone:string) => (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')
  && process.env.CUSTOMER_LOGIN_TEST_PHONE === phone;
const systemdAppKey = () => {
  const directory = process.env.CREDENTIALS_DIRECTORY;
  if (!directory) return '';
  try { return readFileSync(join(directory,'appkey'),'utf8').trim(); } catch { return ''; }
};
const secret = () => process.env.APP_ENCRYPTION_KEY || systemdAppKey() || (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development' ? 'dokan-development-only' : '');
const codeHash = (phone:string, code:string) => createHmac('sha256', secret()).update(phone + ':' + code).digest('hex');

export function createCustomerAccountRouter() {
  const router = Router();
  router.use((_req,res,next) => { res.set('Cache-Control','no-store'); next(); });

  router.post('/start', async (req,res,next) => {
    const phone = digits(req.body?.phone);
    if (!/^09\d{9}$/.test(phone)) return res.status(400).json({error:'شماره تماس معتبر وارد کنید.'});
    // Live SMS stays off until the production connector is configured.
    const key = process.env.MELIPAYAMAK_ENABLED==='true' ? process.env.MELIPAYAMAK_API_KEY : undefined;
    const bodyId = Number(process.env.MELIPAYAMAK_OTP_BODY_ID);
    const testing = testMode(phone);
    if (!secret() || (!testing && (!key || !Number.isSafeInteger(bodyId) || bodyId < 1))) {
      return res.status(503).json({error:'ارسال کد ورود فعلاً در دسترس نیست.'});
    }
    const code = testing ? '1234' : String(randomInt(100000,1000000));
    const digest = codeHash(phone,code);
    const localProxy = ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
    const source = hash((localProxy && req.get('X-Forwarded-For')?.split(',').at(-1)?.trim()) || req.ip || 'unknown');
    const challenge = randomBytes(16).toString('hex');
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['customer-otp-source:'+source]);
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['customer-otp-phone:'+phone]);
        const quota = await client.query(`SELECT COUNT(*) FILTER(WHERE source=$1)::int count,
          COUNT(*) FILTER(WHERE phone=$2)::int phone_count FROM customer_login_requests
          WHERE (source=$1 OR phone=$2) AND created_at>NOW()-INTERVAL '1 hour'`,[source,phone]);
        if (quota.rows[0].count >= 15 || quota.rows[0].phone_count >= 5) {
          await client.query('ROLLBACK');
          return res.status(429).json({error:'تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.'});
        }
        const requested = await client.query(`INSERT INTO customer_login_codes(phone,digest,challenge,expires_at)
          VALUES($1,$2,$3,NOW()+INTERVAL '5 minutes')
          ON CONFLICT(phone) DO UPDATE SET digest=EXCLUDED.digest, challenge=EXCLUDED.challenge,
            requested_at=NOW(),expires_at=EXCLUDED.expires_at,attempts=0,consumed_at=NULL
          WHERE customer_login_codes.requested_at<NOW()-INTERVAL '60 seconds'
          RETURNING phone`,[phone,digest,challenge]);
        if (!requested.rowCount) {
          await client.query('ROLLBACK');
          return res.status(429).json({error:'برای دریافت دوبارهٔ کد یک دقیقه صبر کنید.'});
        }
        await client.query("DELETE FROM customer_login_requests WHERE created_at<NOW()-INTERVAL '1 day'");
        await client.query('INSERT INTO customer_login_requests(source,phone) VALUES($1,$2)',[source,phone]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
      if (!testing) {
        let smsHttpStatus: number | undefined;
        let smsContentType: string | undefined;
        let smsResponseKeys: string[] = [];
        let smsProviderStatus: string | undefined;
        let smsProviderMessage: string | undefined;
        const scrubProviderText = (value: unknown) => {
          if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return undefined;
          let text = String(value);
          for (const sensitive of [key, phone, code]) {
            if (sensitive) text = text.split(sensitive).join('[redacted]');
          }
          return text.replace(/\b09\d{9}\b/g, '[phone]').slice(0, 160) || undefined;
        };
        let smsFailure = 'NETWORK_OR_TIMEOUT';
        try {
          const response = await fetch('https://console.melipayamak.com/api/send/shared/'+encodeURIComponent(key!),{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({bodyId,to:phone,args:[code]}),
            redirect:'error',signal:AbortSignal.timeout(10_000)
          });
          smsHttpStatus = response.status;
          smsContentType = response.headers.get('content-type') || undefined;
          let result: any;
          try {
            result = await response.json();
          } catch {
            smsFailure = 'NON_JSON_RESPONSE';
            throw new Error('SMS provider returned non-JSON');
          }
          smsResponseKeys = result && typeof result === 'object' ? Object.keys(result).slice(0,8) : [];
          smsProviderStatus = scrubProviderText(result?.status);
          smsProviderMessage = scrubProviderText(
            result?.message ?? result?.error ?? result?.description ?? result?.statusMessage ?? result?.status_message
          );
          if (!response.ok) {
            smsFailure = 'HTTP_REJECTED';
            throw new Error('SMS provider HTTP error');
          }
          const recId = String(result?.recId ?? '');
          if (!/^\d+$/.test(recId)) {
            smsFailure = 'MISSING_OR_INVALID_REC_ID';
            throw new Error('SMS provider response missing recId');
          }
          if (BigInt(recId) <= 0n) {
            smsFailure = 'PROVIDER_REJECTED';
            throw new Error('SMS provider rejected request');
          }
        } catch (error) {
          const reason = smsFailure === 'NETWORK_OR_TIMEOUT'
            ? (error instanceof Error ? error.name : 'UNKNOWN')
            : smsFailure;
          console.error('[MELIPAYAMAK] SMS request failed', {
            httpStatus: smsHttpStatus,
            contentType: smsContentType,
            responseKeys: smsResponseKeys,
            providerStatus: smsProviderStatus,
            providerMessage: smsProviderMessage,
            reason
          });
          await pool.query('UPDATE customer_login_codes SET consumed_at=NOW() WHERE phone=$1 AND challenge=$2',[phone,challenge]);
          return res.status(502).json({error:'ارسال پیامک انجام نشد. کمی بعد دوباره تلاش کنید.'});
        }
      }
      res.json({ok:true,codeLength:code.length});
    } catch (error) { next(error); }
  });

  router.post('/verify', async (req,res,next) => {
    const phone = digits(req.body?.phone), code = digits(req.body?.code);
    if (!/^09\d{9}$/.test(phone) || !/^\d{4,10}$/.test(code) || !secret()) return res.status(400).json({error:loginError});
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(`UPDATE customer_login_codes SET attempts=attempts+1,
          consumed_at=CASE WHEN digest=$2 THEN NOW() ELSE consumed_at END
          WHERE phone=$1 AND expires_at>NOW() AND attempts<5 AND consumed_at IS NULL
          RETURNING consumed_at`,[phone,codeHash(phone,code)]);
        if (!result.rows[0]?.consumed_at) {
          await client.query('COMMIT');
          return res.status(400).json({error:loginError});
        }
        const user = await client.query(`INSERT INTO users(telegram_id,first_name) VALUES($1,'کاربر جدید')
          ON CONFLICT(telegram_id) DO UPDATE SET telegram_id=EXCLUDED.telegram_id RETURNING id`,['web-phone:'+phone]);
        const userId = user.rows[0].id;
        const guestToken = token(req);
        if (guestToken) {
          await client.query(`UPDATE orders o SET user_id=$1 FROM customer_web_sessions session, users guest
            WHERE session.token_hash=$2 AND session.revoked_at IS NULL AND session.expires_at>NOW()
              AND guest.id=session.user_id AND guest.telegram_id LIKE 'web:%'
              AND o.user_id=guest.id AND o.recipient_mobile=$3`,[userId,hash(guestToken),phone]);
        }
        await client.query('INSERT INTO customer_login_accounts(user_id,phone) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING',[userId,phone]);
        const session = randomBytes(32).toString('hex');
        await client.query(`INSERT INTO customer_web_sessions(user_id,token_hash,expires_at)
          VALUES($1,$2,NOW()+INTERVAL '30 days')`,[userId,hash(session)]);
        const account = (await client.query(accountSql,[userId])).rows[0];
        await client.query('COMMIT');
        res.json({token:session,account});
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    } catch (error) { next(error); }
  });

  router.use(async (req,res,next) => {
    try {
      const userId = await customerUser(req);
      const account = userId && (await pool.query(accountSql,[userId])).rows[0];
      if (!account) return res.status(401).json({error:'دوباره وارد حساب شوید.'});
      res.locals.userId = userId;
      res.locals.account = account;
      next();
    } catch (error) { next(error); }
  });

  router.get('/',(_req,res) => res.json(res.locals.account));
  router.post('/logout',async (req,res,next) => {
    try {
      await pool.query('UPDATE customer_web_sessions SET revoked_at=NOW() WHERE token_hash=$1',[hash(token(req)!)]);
      res.sendStatus(204);
    } catch (error) { next(error); }
  });
  router.patch('/',async (req,res,next) => {
    const birthday = persianBirthday(req.body?.birthdate);
    if (!birthday) return res.status(400).json({error:birthdayError});
    const name = digits(req.body?.name).trim().slice(0,80) || res.locals.account.name;
    const userId = res.locals.userId, phone = res.locals.account.phone;
    try {
      const result = await pool.query(`WITH profile AS (
        INSERT INTO customer_profiles(user_id,full_name,mobile,birthday) VALUES($1,$2,$3,$4)
        ON CONFLICT(user_id) DO UPDATE SET full_name=EXCLUDED.full_name,birthday=EXCLUDED.birthday,updated_at=NOW()
      ) UPDATE customer_login_accounts SET birthdate=$5 WHERE user_id=$1 RETURNING phone,birthdate`,
      [userId,name,phone,birthday.iso,birthday.value]);
      res.json({...result.rows[0],name});
    } catch (error) { next(error); }
  });

  router.get('/orders',async (_req,res,next) => {
    try {
      const orders = await pool.query(`SELECT o.id,o.public_id,o.created_at,o.status,o.payment_method,o.payment_status,
        o.shipping_method_name,o.postal_address,o.shipping_total,o.gift_wrap_total,o.tax_total,o.service_fee_total,o.discount_total,o.total,
        s.name store,s.slug "storeSlug",COALESCE((SELECT json_agg(json_build_object(
          'id',i.id,'name',i.product_name,'publicId',p.public_id,'quantity',i.quantity,'unitPrice',i.sale_price) ORDER BY i.id)
          FROM order_items i LEFT JOIN products p ON p.id=i.product_id WHERE i.order_id=o.id),'[]') items
        FROM orders o JOIN stores s ON s.id=o.store_id WHERE o.user_id=$1 ORDER BY o.created_at DESC,o.id DESC`,[res.locals.userId]);
      res.json(orders.rows);
    } catch (error) { next(error); }
  });
  router.post('/orders/:id/received',async (req,res,next) => {
    if (!/^\d+$/.test(req.params.id)) return res.sendStatus(404);
    try {
      const result = await pool.query(`WITH delivered AS (
          UPDATE orders SET status='DELIVERED',updated_at=NOW() WHERE id=$1 AND user_id=$2 AND status='SHIPPED'
          RETURNING id,store_id,user_id
        ), events AS (
          INSERT INTO order_activity_events(order_id,store_id,event_type,actor_type,actor_user_id)
          SELECT id,store_id,'DELIVER','CUSTOMER',user_id FROM delivered
        ) SELECT id FROM delivered UNION SELECT id FROM orders WHERE id=$1 AND user_id=$2 AND status='DELIVERED'`,[req.params.id,res.locals.userId]);
      if (!result.rowCount) return res.status(404).json({error:'سفارش ارسال‌شده پیدا نشد.'});
      res.sendStatus(204);
    } catch (error) { next(error); }
  });

  router.get('/addresses',async (_req,res,next) => {
    try {
      const result = await pool.query(`SELECT a.id::text,a.title,a.recipient_name recipient,a.mobile phone,a.postal_address address,
        to_jsonb(a)->>'address_line' AS address_line,to_jsonb(a)->>'building_number' AS building_number,to_jsonb(a)->>'unit' AS unit,
        a.postal_code postal,a.province,a.city
        FROM customer_addresses a WHERE a.user_id=$1 ORDER BY a.is_default DESC,a.id DESC`,[res.locals.userId]);
      res.json(result.rows.map(({address,address_line,building_number,unit,...row})=>({...row,...splitCustomerAddress(address_line??address,building_number,unit)})));
    } catch (error) { next(error); }
  });
  router.put('/addresses',async (req,res,next) => {
    const {id,title,recipient,phone,address,postal,province,city,buildingNumber,unit} = req.body ?? {};
    if (![title,recipient,address,province,city].every(x=>typeof x==='string' && x.trim() && x.length<=600)
      || !/^09\d{9}$/.test(digits(phone)) || !/^\d{10}$/.test(digits(postal))
      || [buildingNumber,unit].some(part=>part!==undefined&&(typeof part!=='string'||part.length>60||/[,،\r\n]/.test(part)))
      || (id && !/^\d+$/.test(digits(id)))) return res.status(400).json({error:'اطلاعات نشانی را کامل و درست وارد کنید.'});
    try {
      const parts=splitCustomerAddress(address,buildingNumber,unit);
      if(!parts.address)return res.status(400).json({error:'نشانی کامل را وارد کنید.'});
      const params = [res.locals.userId,title.trim(),recipient.trim(),phone,formatCustomerAddress(parts),postal,province.trim(),city.trim(),parts.address,parts.buildingNumber,parts.unit];
      // Keep the new fields when available, but never block checkout on a pending schema migration.
      const result=await withAddressSchemaFallback(
        ()=>id
          ? pool.query(`UPDATE customer_addresses SET title=$2,recipient_name=$3,mobile=$4,postal_address=$5,postal_code=$6,province=$7,city=$8,address_line=$9,building_number=$10,unit=$11,updated_at=NOW()
            WHERE user_id=$1 AND id=$12 RETURNING id`,[...params,id])
          : pool.query(`INSERT INTO customer_addresses(user_id,title,recipient_name,mobile,postal_address,postal_code,province,city,address_line,building_number,unit)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,params),
        ()=>id
          ? pool.query(`UPDATE customer_addresses SET title=$2,recipient_name=$3,mobile=$4,postal_address=$5,postal_code=$6,province=$7,city=$8,updated_at=NOW()
            WHERE user_id=$1 AND id=$9 RETURNING id`,[...params.slice(0,8),id])
          : pool.query(`INSERT INTO customer_addresses(user_id,title,recipient_name,mobile,postal_address,postal_code,province,city)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,params.slice(0,8))
      );
      if (!result.rowCount) return res.status(404).json({error:'نشانی پیدا نشد.'});
      res.status(id?200:201).json({id:String(result.rows[0].id),title:title.trim(),recipient:recipient.trim(),phone,postal,province:province.trim(),city:city.trim(),...parts});
    } catch (error) { next(error); }
  });
  router.delete('/addresses/:id',async (req,res,next) => {
    if (!/^\d+$/.test(req.params.id)) return res.sendStatus(404);
    try {
      await pool.query('DELETE FROM customer_addresses WHERE user_id=$1 AND id=$2',[res.locals.userId,req.params.id]);
      res.sendStatus(204);
    } catch (error) { next(error); }
  });
  router.get('/favorites',async (_req,res,next) => {
    try {
      const result = await pool.query('SELECT product_id FROM customer_favorite_products WHERE user_id=$1 ORDER BY product_id',[res.locals.userId]);
      res.json(result.rows.map(row=>row.product_id));
    } catch (error) { next(error); }
  });
  router.put('/favorites/:id',async (req,res,next) => {
    if (!/^\d{1,10}$/.test(req.params.id) || Number(req.params.id)>2147483647 || typeof req.body?.favorite!=='boolean') return res.sendStatus(400);
    try {
      const args=[res.locals.userId,req.params.id];
      if (req.body.favorite) await pool.query(`INSERT INTO customer_favorite_products(user_id,product_id)
        SELECT $1,id FROM products WHERE id=$2 AND is_active AND status='PUBLISHED' ON CONFLICT DO NOTHING`,args);
      else await pool.query('DELETE FROM customer_favorite_products WHERE user_id=$1 AND product_id=$2',args);
      res.sendStatus(204);
    } catch (error) { next(error); }
  });

  const accountError:ErrorRequestHandler=(error,req,res,next)=>{
    if(res.headersSent){next(error);return;}
    const code=typeof error?.code==='string'?error.code:'unknown';
    console.error('[customer-account] request failed',{method:req.method,route:req.route?.path??'account',code});
    res.status(503).json({error:req.path.startsWith('/addresses')?'ذخیره یا دریافت نشانی موقتاً در دسترس نیست؛ دوباره تلاش کنید.':'ارتباط با حساب دکان موقتاً برقرار نشد؛ دوباره تلاش کنید.'});
  };
  router.use(accountError);
  return router;
}
