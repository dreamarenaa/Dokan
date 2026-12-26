import { describe, expect, it } from 'vitest';
import { PaymentLedger } from '../../server/paymentLedger';

describe('payment ledger', () => {
  it('credits an invoice once and reserves the withdrawal fee atomically', () => {
    const ledger = new PaymentLedger(':memory:');
    try {
      ledger.setInitialCursor('start');
      const invoice = ledger.createInvoice('user-1', 1_200_000_000);
      ledger.applyBatch('start', 'next', [{ hash: 'tx1', lt: '10', amount: 1_200_000_000, invoice }]);
      ledger.applyBatch('next', 'end', [{ hash: 'tx1', lt: '10', amount: 1_200_000_000, invoice }]);
      const id = ledger.queueWithdrawal('user-1', 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c', 1_200_000_000, 'request_1234567890');
      expect(ledger.queueWithdrawal('user-1', 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c', 1_200_000_000, 'request_1234567890')).toBe(id);
      expect(ledger.pending()[0]).toMatchObject({ id, fee: 100_000_000, net: 1_100_000_000 });
      expect(() => ledger.queueWithdrawal('user-1', 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c', 200_000_000, 'request_abcdefghij')).toThrow();
      expect(ledger.claim(id)).toBe(true);
      expect(ledger.claim(id)).toBe(false);
    } finally { ledger.close(); }
  });
  it('does not credit a mismatched amount or advance a stale cursor', () => {
    const ledger = new PaymentLedger(':memory:');
    try {
      ledger.setInitialCursor('start');
      const invoice = ledger.createInvoice('user-2', 500);
      ledger.applyBatch('start', 'next', [{ hash: 'tx2', lt: '20', amount: 499, invoice }]);
      expect(() => ledger.applyBatch('start', 'end', [])).toThrow();
      expect(ledger.cursor()).toBe('next');
    } finally { ledger.close(); }
  });
});
