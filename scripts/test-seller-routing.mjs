import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isSellerHost,isDemoPath,isNewDemoPath,isOldSellerPath,publicStoreOrigin,sellerDashboardPath,isSellerDashboardSlug} from '../src/seller/seller-routing.ts';

test('seller host is exact and public shop links stay on Dokan',()=>{
  assert.equal(isSellerHost('store.dokan.one'),true);
  assert.equal(isSellerHost('store.dokan.one.example.com'),false);
  assert.equal(isSellerHost('dokan.one'),false);
  assert.equal(isSellerHost('store.localhost'),true);
  assert.equal(publicStoreOrigin(new URL('https://store.dokan.one/')),'https://dokan.one');
  assert.equal(publicStoreOrigin(new URL('http://store.localhost:3002/')),'http://localhost:3002');
});
test('demo and legacy routes match only their own path segments',()=>{
  for(const path of ['/demo','/demo/','/demo/settings'])assert.equal(isDemoPath(path),true);
  for(const path of ['/','/demo-other','/demonstration','/seller'])assert.equal(isDemoPath(path),false);
  for(const path of ['/seller','/seller/','/seller/settings'])assert.equal(isOldSellerPath(path),true);
  for(const path of ['/seller-other','/s/seller','/demo'])assert.equal(isOldSellerPath(path),false);
});

test('new demo uses a distinct segment while retaining read-only demo guards',()=>{
 for(const path of ['/demo/new','/demo/new/','/demo/new/settings']){assert.equal(isNewDemoPath(path),true);assert.equal(isDemoPath(path),true)}
 for(const path of ['/demo','/demo/settings','/demo/newer','/store/dokan'])assert.equal(isNewDemoPath(path),false);
});

import {normalizeShippingPostalCode,validShippingPostalCode} from '../src/core/shipping-postal.ts';
test('shipping postal code requirement matches seller selection and accepts Persian digits',()=>{
 assert.equal(validShippingPostalCode('',true),false);
 assert.equal(validShippingPostalCode('',false),true);
 assert.equal(validShippingPostalCode('۱۲۳۴۵۶۷۸۹۰',true),true);
 assert.equal(normalizeShippingPostalCode('١٢٣٤٥٦٧٨٩٠'),'1234567890');
 assert.equal(validShippingPostalCode('12345',false),false);
 assert.equal(validShippingPostalCode('123456789a',true),false);
});

test('seller dashboards use the authenticated store slug without /store and preserve legacy entry',()=>{
 assert.equal(sellerDashboardPath('dokan'),'/dokan');
 assert.equal(sellerDashboardPath('shopaddress'),'/shopaddress');
 assert.equal(sellerDashboardPath('my_shop-1'),'/my_shop-1');
 for(const slug of [null,undefined,'','demo','seller','store','api','media','assets','fonts','storefront-products','checkout-preview','../admin','//external','bad/slug','UPPER']){
  assert.equal(isSellerDashboardSlug(slug),false);
  assert.equal(sellerDashboardPath(slug),'/');
 }
});

import {seedDokanSellerSample} from '../src/db/seed-dokan-seller-sample.ts';
import {DOKAN_SAMPLE_ORDER_ID,isDokanSampleOrder} from '../src/core/dokan-seller-sample.ts';

test('showcase seed does not write when the Dokan store is absent or the sample already exists',async()=>{
 for(const store of [null,{id:19}]){
  const calls=[];
  const client={query:async(sql,params)=>{calls.push({sql,params});return calls.length===1?{rows:store?[store]:[]}:{rows:[{id:20}],rowCount:1}}};
  assert.equal(await seedDokanSellerSample(client),false);
  assert.deepEqual(calls[0].params,['dokan']);
  assert.ok(calls.every(({sql})=>sql.startsWith('SELECT')));
 }
});
test('showcase seed inserts one profile and a zero-value order for its exact store only',async()=>{
 const calls=[];
 const client={query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.startsWith('SELECT id FROM stores'))return {rows:[{id:19}],rowCount:1};
  if(sql.startsWith('SELECT id FROM orders'))return {rows:[],rowCount:0};
  if(sql.startsWith('INSERT INTO users'))return {rows:[{id:81}],rowCount:1};
  if(sql.startsWith('INSERT INTO orders'))return {rows:[{id:91}],rowCount:1};
  return {rows:[],rowCount:1};
 }};
 assert.equal(await seedDokanSellerSample(client),true);
 assert.equal(calls.filter(({sql})=>sql.startsWith('INSERT INTO customer_profiles')).length,1);
 const orders=calls.filter(({sql})=>sql.startsWith('INSERT INTO orders'));
 assert.equal(orders.length,1);
 assert.deepEqual(orders[0].params.slice(0,3),[DOKAN_SAMPLE_ORDER_ID,19,81]);
 assert.ok(orders[0].sql.includes("'PENDING',0,0"));
 assert.ok(calls.some(({sql,params})=>sql.startsWith('INSERT INTO order_items')&&params[0]===91));
 assert.ok(!calls.some(({sql})=>/INSERT INTO (?:sms_ledger|notifications|customer_login_accounts|payment_receipts)|UPDATE products/.test(sql)));
 assert.equal(isDokanSampleOrder(DOKAN_SAMPLE_ORDER_ID),true);
 assert.equal(isDokanSampleOrder('real-order'),false);
});
