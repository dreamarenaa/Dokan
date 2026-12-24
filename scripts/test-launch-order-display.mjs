import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { displayOrderNumber, paymentStatusLabel } from '../src/core/order-display.ts';

assert.equal(displayOrderNumber('1', 'legacy-uuid'), 'DOK-000001');
assert.equal(displayOrderNumber('36'), 'DOK-000010');
assert.equal(displayOrderNumber('1','DEMO-1001'), 'DEMO-1001');
assert.equal(displayOrderNumber('9007199254740992') === displayOrderNumber('9007199254740993'), false);
assert.equal(displayOrderNumber('9223372036854775807'), 'DOK-1Y2P0IJ32E8E7');
const seen = new Set();
for (let i=1;i<=100000;i++) seen.add(displayOrderNumber(String(i)));
assert.equal(seen.size,100000);
for (const state of [' APPROVED ','PAID','PENDING','COD_PENDING','RECEIPT_SUBMITTED','REJECTED','FAILED','REFUNDED','CANCELLED','UNKNOWN']) {
  assert.doesNotMatch(paymentStatusLabel(state), /[A-Za-z]/);
}
assert.equal(paymentStatusLabel('APPROVED'),'پرداخت تأییدشده');
const checkout = readFileSync(new URL('../src/storefront/StorefrontCheckout.tsx',import.meta.url),'utf8');
assert.ok(checkout.includes('{postalRequired&&<label>کد پستی'));
assert.ok(checkout.includes('...(postalRequired?{postalCode:'));
const db = readFileSync(new URL('../src/db/db.ts',import.meta.url),'utf8');
assert.ok(db.includes('REFERENCES shipping_methods(id) ON DELETE SET NULL'));
assert.ok(db.includes('shipping_method_name=COALESCE(o.shipping_method_name,m.name)'));
console.log('Order display: 100,000 unique codes, BIGINT boundaries, payment labels and checkout/migration guards passed.');
