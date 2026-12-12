import http from 'k6/http';
import { check, sleep, fail } from 'k6';

const BASE_URL = (__ENV.BASE_URL || '').replace(/\/$/, '');
const STORE_SLUG = __ENV.STORE_SLUG || '';
const PRODUCT_PUBLIC_ID = __ENV.PRODUCT_PUBLIC_ID || '';
const SELLER_USERNAME = __ENV.SELLER_USERNAME || '';
const SELLER_PASSWORD = __ENV.SELLER_PASSWORD || '';

const ramp = [];
for (const target of [10, 25, 50, 100, 250, 500]) {
  ramp.push({ target, duration: '30s' });
  ramp.push({ target, duration: '90s' });
}

export const options = {
  stages: ramp,
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.02', abortOnFail: true, delayAbortEval: '30s' }],
    http_req_duration: [
      { threshold: 'p(95)<2000', abortOnFail: true, delayAbortEval: '30s' },
      { threshold: 'p(99)<5000', abortOnFail: true, delayAbortEval: '30s' },
    ],
  },
};

function jsonOrFail(response, label) {
  try {
    return response.json();
  } catch (_) {
    fail(label + ' returned non-JSON HTTP ' + response.status);
  }
}

export function setup() {
  if (__ENV.CONFIRM_ISOLATED !== 'YES') {
    fail('Refusing to run: set CONFIRM_ISOLATED=YES only for a disposable test environment.');
  }
  if (!BASE_URL || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE_URL)) {
    fail('Refusing non-local BASE_URL. Use only a local isolated Dokan instance.');
  }
  if (!STORE_SLUG || !PRODUCT_PUBLIC_ID) {
    fail('Set STORE_SLUG and PRODUCT_PUBLIC_ID for synthetic test fixtures.');
  }

  const catalogRes = http.get(BASE_URL + '/api/storefront/catalog', { tags: { name: 'catalog' } });
  if (catalogRes.status !== 200) fail('Synthetic test catalog unavailable.');
  const catalog = jsonOrFail(catalogRes, 'catalog');
  const products = catalog.products || [];
  if (!products.length || !products.some((product) => String(product.public_id) === PRODUCT_PUBLIC_ID)) {
    fail('The configured synthetic product must be published and appear in the catalog.');
  }

  const storeRes = http.get(BASE_URL + '/api/storefront/stores/' + encodeURIComponent(STORE_SLUG), {
    tags: { name: 'store' },
  });
  if (storeRes.status !== 200) fail('Synthetic test store unavailable.');
  const productRes = http.get(BASE_URL + '/api/storefront/products/' + encodeURIComponent(PRODUCT_PUBLIC_ID), {
    tags: { name: 'product' },
  });
  if (productRes.status !== 200) fail('Synthetic test product unavailable.');
  const detail = jsonOrFail(productRes, 'product');
  const variant = (detail.variants || []).find((item) => item.unlimited_stock || Number(item.stock) > 0);
  const shipping = (detail.shipping || [])[0];
  if (!variant || !shipping || !detail.payment?.card) {
    fail('Fixture needs an in-stock variant, a shipping method, and card-transfer enabled.');
  }
  return {
    variantId: Number(variant.id),
    shippingMethodId: Number(shipping.id),
    catalogNames: products.map((product) => String(product.name || '')).slice(0, 1000),
  };
}

export default function (data) {
  const headers = { 'Cache-Control': 'no-cache' };

  const home = http.get(BASE_URL + '/', { tags: { name: 'storefront_html' } });
  check(home, { 'storefront HTML returns 200': (r) => r.status === 200 });

  const catalogRes = http.get(BASE_URL + '/api/storefront/catalog', { tags: { name: 'catalog' } });
  check(catalogRes, { 'catalog returns 200': (r) => r.status === 200 });
  if (catalogRes.status === 200) {
    const products = jsonOrFail(catalogRes, 'catalog').products || [];
    // Search/filter currently run in the browser against the fetched catalog.
    products.filter((p) => String(p.name || '').toLocaleLowerCase().includes('test'));
  }

  const storeRes = http.get(BASE_URL + '/api/storefront/stores/' + encodeURIComponent(STORE_SLUG), {
    tags: { name: 'store' },
  });
  check(storeRes, { 'store returns 200': (r) => r.status === 200 });

  const productRes = http.get(BASE_URL + '/api/storefront/products/' + encodeURIComponent(PRODUCT_PUBLIC_ID), {
    tags: { name: 'product' },
  });
  check(productRes, { 'product returns 200': (r) => r.status === 200 });

  if (SELLER_USERNAME && SELLER_PASSWORD) {
    const login = http.post(BASE_URL + '/api/seller/auth/login',
      JSON.stringify({ username: SELLER_USERNAME, password: SELLER_PASSWORD }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'seller_login' } });
    check(login, { 'synthetic seller login succeeds': (r) => r.status === 200 });
  }

  // Cart state is localStorage in the current app. Model one cart line and,
  // once every five iterations, submit one order to the disposable test DB.
  const testCart = { variantId: data.variantId, quantity: 1 };
  if (__ITER % 5 === 0) {
    const order = http.post(BASE_URL + '/api/storefront/orders', JSON.stringify({
      items: [{ variantId: testCart.variantId, quantity: testCart.quantity }],
      recipientName: 'Load Test',
      mobile: '09120000000',
      province: 'Test',
      city: 'Test',
      address: 'Disposable load-test address',
      postalCode: '1111111111',
      shippingMethodId: data.shippingMethodId,
      paymentMethod: 'CARD',
      paymentProvider: '',
      giftWrap: false,
    }), {
      headers: { ...headers, 'Content-Type': 'application/json' },
      tags: { name: 'test_order' },
    });
    check(order, { 'test order accepted without payment': (r) => r.status === 200 || r.status === 201 });
  }
  sleep(1);
}
