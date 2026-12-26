import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { Address } from '@ton/core';

export class PaymentLedger {
  private db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, balance INTEGER NOT NULL CHECK(balance >= 0));
      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, credited INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS deposits (
        hash TEXT PRIMARY KEY, invoice_id TEXT UNIQUE NOT NULL, amount INTEGER NOT NULL, lt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS unmatched (hash TEXT PRIMARY KEY, lt TEXT NOT NULL, amount TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS withdrawal_requests (
        user_id TEXT NOT NULL, request_id TEXT NOT NULL, withdrawal_id TEXT NOT NULL,
        destination TEXT NOT NULL, gross INTEGER NOT NULL, PRIMARY KEY(user_id,request_id)
      );
      CREATE TABLE IF NOT EXISTS withdrawals (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, destination TEXT NOT NULL,
        gross INTEGER NOT NULL, fee INTEGER NOT NULL, net INTEGER NOT NULL,
        status TEXT NOT NULL, created_at INTEGER NOT NULL
      );
    `);
  }
  close() { this.db.close(); }
  private atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  cursor(): string | null {
    return (this.db.prepare("SELECT value FROM meta WHERE key='ton_cursor'").get() as any)?.value || null;
  }
  setInitialCursor(cursor: string) {
    this.db.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES ('ton_cursor',?)").run(cursor);
  }
  bindDepositScope(network: string, treasury: string) {
    const scope=network+':'+Address.parse(treasury).toRawString();
    this.atomic(() => {
      const existing=this.db.prepare("SELECT value FROM meta WHERE key='deposit_scope'").get() as any;
      if (existing && existing.value!==scope) throw new Error('Ledger treasury scope mismatch');
      this.db.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES ('deposit_scope',?)").run(scope);
    });
  }
  creditVerifiedDeposit(row: {hash:string; lt:string; payload:{amount:string; invoice:string|null}}):
    'credited'|'duplicate'|'unmatched' {
    return this.atomic(() => {
      if (!this.db.prepare("SELECT value FROM meta WHERE key='deposit_scope'").get())
        throw new Error('Ledger deposit scope not bound');
      if (!/^[a-f0-9]{64}$/.test(row.hash) || !/^\d+$/.test(row.payload.amount)) throw new Error('Invalid verified deposit');
      const amount=BigInt(row.payload.amount);
      if (amount<=0n || amount>BigInt(Number.MAX_SAFE_INTEGER) || !row.payload.invoice) return 'unmatched';
      const legacyHash=Buffer.from(row.hash,'hex').toString('base64');
      const prior=this.db.prepare('SELECT * FROM deposits WHERE hash IN (?,?)').get(row.hash,legacyHash) as any;
      if (prior) {
        if (prior.invoice_id!==row.payload.invoice || BigInt(prior.amount)!==amount || prior.lt!==row.lt)
          throw new Error('Deposit identity conflict');
        return 'duplicate';
      }
      const inv=this.db.prepare('SELECT * FROM invoices WHERE id=?').get(row.payload.invoice) as any;
      if (!inv || inv.credited || BigInt(inv.amount)!==amount) return 'unmatched';
      const account=this.db.prepare('SELECT balance FROM accounts WHERE id=?').get(inv.user_id) as any;
      const balance=BigInt(account?.balance || 0)+amount;
      if (balance>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Balance overflow');
      this.db.prepare('INSERT INTO deposits VALUES (?,?,?,?)').run(row.hash,row.payload.invoice,Number(amount),row.lt);
      this.db.prepare('UPDATE invoices SET credited=1 WHERE id=?').run(row.payload.invoice);
      this.db.prepare('INSERT INTO accounts(id,balance) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET balance=excluded.balance')
        .run(inv.user_id,Number(balance));
      return 'credited';
    });
  }
  createInvoice(userId: string, amount: number): string {
    if (!userId || !Number.isSafeInteger(amount) || amount <= 0 || (!this.cursor() && !this.db.prepare("SELECT value FROM meta WHERE key='deposit_scope'").get())) throw new Error('Invalid invoice or scanner not initialized');
    const id = 'DA:' + randomBytes(24).toString('hex');
    this.db.prepare('INSERT INTO invoices(id,user_id,amount) VALUES (?,?,?)').run(id, userId, amount);
    return id;
  }
  // Apply the entire scanned batch and cursor in the same transaction.
  applyBatch(expectedCursor: string, nextCursor: string, rows: { hash: string; lt: string; amount: number; invoice: string }[]) {
    this.atomic(() => {
      if (this.cursor() !== expectedCursor) throw new Error('Cursor changed');
      for (const row of rows) {
        if (!Number.isSafeInteger(row.amount) || row.amount <= 0) continue;
        if (this.db.prepare('SELECT hash FROM deposits WHERE hash=?').get(row.hash)) continue;
        const inv = this.db.prepare('SELECT * FROM invoices WHERE id=?').get(row.invoice) as any;
        if (!inv || inv.credited || inv.amount !== row.amount) {
          this.db.prepare('INSERT OR IGNORE INTO unmatched VALUES (?,?,?)').run(row.hash, row.lt, String(row.amount));
          continue;
        }
        const balance = (this.db.prepare('SELECT balance FROM accounts WHERE id=?').get(inv.user_id) as any)?.balance || 0;
        if (!Number.isSafeInteger(balance + row.amount)) throw new Error('Balance overflow');
        this.db.prepare('INSERT INTO deposits VALUES (?,?,?,?)').run(row.hash, row.invoice, row.amount, row.lt);
        this.db.prepare('UPDATE invoices SET credited=1 WHERE id=?').run(row.invoice);
        this.db.prepare('INSERT INTO accounts(id,balance) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET balance=excluded.balance')
          .run(inv.user_id, balance + row.amount);
      }
      this.db.prepare("UPDATE meta SET value=? WHERE key='ton_cursor'").run(nextCursor);
    });
  }
  // Internal only. The caller must authenticate the user and authorize the destination.
  queueWithdrawal(userId: string, destination: string, gross: number, requestId: string): string {
    if (!userId || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)) throw new Error('Invalid request ID');
    const address = Address.parse(destination).toRawString();
    const fee = 100_000_000;
    if (!Number.isSafeInteger(gross) || gross <= fee) throw new Error('Invalid amount');
    return this.atomic(() => {
      const previous = this.db.prepare('SELECT * FROM withdrawal_requests WHERE user_id=? AND request_id=?')
        .get(userId, requestId) as any;
      if (previous) {
        if (previous.destination !== address || previous.gross !== gross) throw new Error('Request ID conflict');
        return previous.withdrawal_id as string;
      }
      const account = this.db.prepare('SELECT balance FROM accounts WHERE id=?').get(userId) as any;
      if (!account || account.balance < gross) throw new Error('Insufficient balance');
      const id = 'wd_' + randomBytes(16).toString('hex');
      this.db.prepare('UPDATE accounts SET balance=balance-? WHERE id=?').run(gross, userId);
      this.db.prepare('INSERT INTO withdrawals VALUES (?,?,?,?,?,?,?,?)')
        .run(id, userId, address, gross, fee, gross-fee, 'queued', Date.now());
      this.db.prepare('INSERT INTO withdrawal_requests VALUES (?,?,?,?,?)')
        .run(userId, requestId, id, address, gross);
      return id;
    });
  }
  pending() {
    return this.db.prepare("SELECT * FROM withdrawals WHERE status IN ('queued','submitted','processing') ORDER BY created_at LIMIT 100").all() as any[];
  }
  // Compare-and-swap prevents two workers claiming a queued payment.
  claim(id: string) {
    return Number(this.db.prepare("UPDATE withdrawals SET status='submitted' WHERE id=? AND status='queued'").run(id).changes) === 1;
  }
  mark(id: string, status: 'processing' | 'paid' | 'review') {
    this.db.prepare("UPDATE withdrawals SET status=? WHERE id=? AND status IN ('submitted','processing')").run(status, id);
  }
}
