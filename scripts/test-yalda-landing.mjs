import { readFileSync, existsSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../public/yalda.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../public/yalda.js', import.meta.url), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);

test('seasonal landing uses local assets and links to the existing Dokan routes', () => {
  assert.match(html, /lang="fa" dir="rtl"/);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  for (const [, href] of html.matchAll(/\bhref="#([^"]+)"/g)) assert.ok(ids.includes(href), href);
  for (const [, file] of html.matchAll(/(?:src|href)="\/(yalda[^"]+|light\.svg|icon\.svg)"/g)) {
    assert.ok(existsSync(new URL('../public/' + file, import.meta.url)), file);
  }
  for (const path of ['/demo', '/account', '/affiliate', 'https://store.dokan.one/']) {
    assert.ok(html.includes('href="' + path + '"'), path);
  }
});

function run(search, storage = new Map()) {
  const elements = Object.fromEntries(ids.map((id) => [id, {
    value: id === 'discount' ? '20' : id === 'sales' ? '5' : '',
    textContent: '',
    addEventListener(name, callback) { this[name] = callback; },
  }]));
  const links = Array.from({length: 3}, () => ({href:'https://store.dokan.one/'}));
  vm.runInNewContext(script, {
    location: { search },
    sessionStorage: {
      setItem(key, value) { storage.set(key, value); },
      getItem(key) { return storage.get(key) || null; },
    },
    document: {
      querySelectorAll: () => links,
      getElementById: id => elements[id],
    },
    URLSearchParams, URL,
  });
  return { elements, links, storage };
}

test('affiliate calculator retains the existing prices and validates the totals', () => {
  const { elements } = run('');
  assert.equal(elements.total.textContent, (7470000).toLocaleString('fa-IR') + ' تومان');
  elements.discount.value = '50';
  elements.discount.input();
  assert.equal(elements.total.textContent, (0).toLocaleString('fa-IR') + ' تومان');
  elements.discount.value = '0';
  elements.sales.value = '100';
  elements.sales.input();
  assert.equal(elements.total.textContent, (249000000).toLocaleString('fa-IR') + ' تومان');
});

test('referral and promotion parameters survive the landing and CTA navigation', () => {
  const { links, storage } = run('?promo=YALDA&ref=42');
  assert.equal(links[0].href,'https://store.dokan.one/?promo=YALDA&ref=42');
  assert.equal(storage.get('dokan_promo'),'YALDA');
  assert.equal(storage.get('dokan_ref'),'42');
  assert.equal(run('', storage).links[0].href,links[0].href);
  assert.equal(run('?ref=not-a-number').links[0].href,'https://store.dokan.one/');
});
