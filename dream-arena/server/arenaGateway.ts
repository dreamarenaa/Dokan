import express, { type Request, type Response, type NextFunction } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { Address } from '@ton/core';
import { ARENA_CATALOG } from './arenaCatalog.js';
import { ArenaSessions } from './arenaSessions.js';
import { ArenaCompetition } from './arenaCompetition.js';
import { PaymentLedger } from './paymentLedger.js';

// Isolated testnet gateway. It is intentionally not mounted by the public demo.
// Mount only behind HTTPS and a trusted reverse proxy, after operator setup.
function requireRequestId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(value)) throw new Error('Invalid request ID');
  return value;
}

export function createArenaGateway(options: { file: string; origin: string; treasury: string }) {
  const origin = new URL(options.origin);
  const treasury = Address.parseFriendly(options.treasury);
  if (process.env.TON_NETWORK !== 'testnet' || origin.protocol !== 'https:' ||
      !treasury.isTestOnly || treasury.address.workChain !== 0)
    throw new Error('Explicit testnet configuration and a test-only treasury are required');
  const sessions = new ArenaSessions(options.file, origin.host);
  const competition = new ArenaCompetition(options.file);
  const payments = new PaymentLedger(options.file);
  const db = new DatabaseSync(options.file);
  const router = express.Router();
  const treasuryAddress = treasury.address.toString({ testOnly: true, bounceable: false });
  // Bound memory use for unauthenticated challenge/proof requests.
  const limits = new Map<string, { count: number; until: number }>();
  router.use(express.json({ limit: '32kb' }));
  router.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('origin') !== origin.origin)
      return res.status(403).json({ error: 'Origin rejected' });
    if (req.path === '/challenge' || req.path === '/proof') {
      const now = Date.now();
      if (limits.size > 10000) for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
      if (limits.size > 10000) return res.status(429).json({ error: 'Try later' });
      const key = req.ip || req.socket.remoteAddress || 'unknown';
      const slot = limits.get(key);
      if (!slot || slot.until <= now) limits.set(key, { count: 1, until: now + 60000 });
      else if (++slot.count > 30) return res.status(429).json({ error: 'Try later' });
    }
    next();
  });
  const auth = (req: Request, res: Response, next: NextFunction) => {
    const header = req.get('authorization') || '';
    const owner = header.startsWith('Bearer ') ? sessions.resolve(header.slice(7)) : null;
    if (!owner) return res.status(401).json({ error: 'Wallet authentication required' });
    res.locals.owner = owner;
    next();
  };
  const handle = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response) => {
    try { return fn(req, res); }
    catch { return res.status(400).json({ error: 'Request could not be completed' }); }
  };
  router.post('/challenge', handle((_req, res) => res.json({ payload: sessions.issue() })));
  router.post('/proof', handle((req, res) => {
    // Network is checked independently of the signed proof.
    if (req.body?.chain !== '-3') return res.status(400).json({ error: 'Testnet wallet required' });
    const result = sessions.authenticate(req.body);
    return result ? res.json(result) : res.status(401).json({ error: 'Invalid wallet proof' });
  }));
  router.post('/logout', auth, handle((req, res) => {
    sessions.revoke((req.get('authorization') || '').slice(7));
    return res.json({ ok: true });
  }));
  router.get('/tournaments', (_req, res) => res.json({ tournaments:
    Object.entries(ARENA_CATALOG).map(([tier, config]) => ({ tier, ...config }))
  }));
  router.get('/state', auth, handle((_req, res) => {
    const owner = res.locals.owner as string;
    const entries = competition.history(owner);
    const account = db.prepare('SELECT balance FROM accounts WHERE id=?').get(owner) as { balance: number } | undefined;
    const withdrawals = db.prepare('SELECT id,gross,fee,net,status FROM withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(owner);
    return res.json({ balanceNano: account?.balance ?? 0, entries, withdrawals, profile: competition.profile(owner), network: 'testnet' });
  }));
  router.post('/invoice', auth, handle((req, res) => {
    const amount = req.body?.amountNano;
    if (!Number.isSafeInteger(amount) || amount < 100000000 || amount > 1000000000000)
      return res.status(400).json({ error: 'Invalid amount' });
    const invoice = payments.createInvoice(res.locals.owner, amount);
    return res.json({ invoice, amountNano: amount, treasury: treasuryAddress });
  }));
  router.post('/withdraw', auth, handle((req, res) => {
    if (process.env.BICYCLE_WITHDRAWALS_ENABLED !== 'true')
      return res.status(503).json({ error: 'Withdrawals are not enabled' });
    // Destination is the authenticated wallet, never a client-provided address.
    const id = payments.queueWithdrawal(res.locals.owner, res.locals.owner, req.body?.amountNano, req.body?.requestId);
    return res.json({ id });
  }));
  router.post('/referral', auth, handle((req, res) => res.json(competition.profile(res.locals.owner, String(req.body?.code ?? '')))));
  router.post('/enter', auth, handle((req, res) => res.json(competition.enter(res.locals.owner, req.body?.tier, Date.now(), requireRequestId(req.body?.requestId)))));
  router.post('/start', auth, handle((req, res) => res.json(competition.start(res.locals.owner, String(req.body?.entry ?? '')))));
  router.post('/answer', auth, handle((req, res) => res.json(competition.answer(
    res.locals.owner, String(req.body?.entry ?? ''), req.body?.round, req.body?.cup
  ))));
  const timer = setInterval(() => {
    try { competition.settle(); } catch { console.error('[Arena] Settlement failed'); }
  }, 30000);
  timer.unref();
  return { router, close: () => { clearInterval(timer); db.close(); payments.close(); competition.close(); sessions.close(); } };
}
