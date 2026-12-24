// Derive a compact display number from the exact BIGSERIAL key. UUIDs and URLs stay intact.
export function displayOrderNumber(id: unknown, publicId?: unknown): string {
  const legacy = String(publicId ?? '');
  if (legacy.startsWith('DEMO-')) return legacy;
  const raw = String(id ?? '');
  if (/^[1-9][0-9]*$/.test(raw) && (typeof id !== 'number' || Number.isSafeInteger(id))) {
    return 'DOK-' + BigInt(raw).toString(36).toUpperCase().padStart(6, '0');
  }
  return legacy ? 'DOK-' + legacy : '—';
}
const paymentLabels: Record<string, string> = {
 PENDING:'در انتظار پرداخت', COD_PENDING:'پرداخت هنگام تحویل', RECEIPT_SUBMITTED:'رسید در انتظار بررسی',
 APPROVED:'پرداخت تأییدشده', PAID:'پرداخت‌شده', REJECTED:'رسید ردشده', FAILED:'پرداخت ناموفق',
 REFUNDED:'مبلغ بازگردانده شد', CANCELLED:'پرداخت لغوشده', UNPAID:'پرداخت‌نشده', EXPIRED:'مهلت پرداخت تمام شده'
};
export function paymentStatusLabel(status: unknown): string {
 return paymentLabels[String(status ?? '').trim().toUpperCase()] || 'وضعیت پرداخت نامشخص';
}
