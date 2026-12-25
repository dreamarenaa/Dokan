import { describe, expect, it } from 'vitest';
import { withdrawalQuote, referralLink, roomCanFinalize, RECORD_WINDOW_MS } from '../../server/arenaPolicy';

describe('withdrawal quotes', () => {
  it('deducts exactly 0.10 from the requested amount', () => {
    expect(withdrawalQuote(1_200_000_000)).toEqual({
      grossNano: 1_200_000_000, feeNano: 100_000_000, netNano: 1_100_000_000
    });
  });
  it('rejects invalid and fee-only amounts', () => {
    for (const amount of [0, -1, 100_000_000, NaN, 1.5, Number.MAX_SAFE_INTEGER + 1])
      expect(withdrawalQuote(amount)).toBeNull();
  });
});

describe('room completion', () => {
  const filled = '2026-12-25T00:00:00.000Z';
  const time = Date.parse(filled);
  it('waits for the last record after all seats fill', () => {
    expect(roomCanFinalize(99, 99, filled, time)).toBe(false);
    expect(roomCanFinalize(100, 99, filled, time)).toBe(false);
    expect(roomCanFinalize(100, 100, filled, time)).toBe(true);
  });
  it('expires the record window without waiting forever', () => {
    expect(roomCanFinalize(100, 99, filled, time + RECORD_WINDOW_MS)).toBe(true);
    expect(roomCanFinalize(99, 99, filled, time + RECORD_WINDOW_MS)).toBe(false);
  });
});

describe('referral links', () => {
  it('marks gold partners without trusting the link for authorization', () => {
    const standard = new URL(referralLink('https://example.com', 'ABC123', 'standard'));
    const partner = new URL(referralLink('https://example.com', 'ABC123', 'partner'));
    expect(standard.searchParams.get('ref')).toBe('ABC123');
    expect(standard.searchParams.has('membership')).toBe(false);
    expect(partner.searchParams.get('membership')).toBe('gold');
  });
});
