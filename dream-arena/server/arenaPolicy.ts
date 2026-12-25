export const UNIT = 1_000_000_000;
export const WITHDRAWAL_FEE_NANO = 100_000_000;
export const ROOM_CAPACITY = 100;
export const FILL_WINDOW_MS = 40 * 24 * 60 * 60 * 1000;
export const RECORD_WINDOW_MS = 24 * 60 * 60 * 1000;

export function withdrawalQuote(grossNano: number) {
  if (!Number.isSafeInteger(grossNano) || grossNano <= WITHDRAWAL_FEE_NANO) return null;
  return { grossNano, feeNano: WITHDRAWAL_FEE_NANO, netNano: grossNano - WITHDRAWAL_FEE_NANO };
}

export function referralLink(origin: string, code: string, role: 'standard' | 'partner') {
  const url = new URL(origin);
  url.search = '';
  url.hash = '';
  url.searchParams.set('ref', code);
  if (role === 'partner') url.searchParams.set('membership', 'gold');
  return url.toString();
}

export function roomCanFinalize(
  count: number, submitted: number, filledAt: string | null | undefined, now = Date.now()
) {
  return count === ROOM_CAPACITY && (submitted === count ||
    Boolean(filledAt && now >= Date.parse(filledAt) + RECORD_WINDOW_MS));
}
