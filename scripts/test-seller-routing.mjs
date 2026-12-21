import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isSellerHost,isDemoPath,isNewDemoPath,isOldSellerPath,publicStoreOrigin} from '../src/seller/seller-routing.ts';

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
