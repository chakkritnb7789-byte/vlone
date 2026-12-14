import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../public/', import.meta.url);
const source = file => readFileSync(new URL(file,root),'utf8');

function load(lang) {
  const document = {
    documentElement: { dataset:{} },
    addEventListener() {},
    querySelector() { return null; }
  };
  const window = { addEventListener() {} };
  const localStorage = { getItem(key) { return key === 'vlone_lang' ? lang : null; } };
  return vm.runInNewContext(source('i18n.js')+'\n'+source('shipping.js')+
    '\n;({I18N, LANG, productName, desc, sizeName, carrierName, formatBaht, addressText, t})',
    { document, window, localStorage, matchMedia:()=>({matches:false}) });
}

test('Thai and English cover all static UI labels and page titles', () => {
  const {I18N} = load('en');
  assert.deepEqual(Object.keys(I18N.en).sort(),Object.keys(I18N.th).sort());
  for (const file of readdirSync(root).filter(name=>/\.(html|js)$/.test(name))) {
    for (const [,key] of source(file).matchAll(/(?:\bt\(['"]|data-(?:i18n|title)=")([\w]+)['"]/g)) {
      assert.ok(Object.hasOwn(I18N.en,key),file+' missing '+key);
    }
  }
  for (const [key,value] of Object.entries(I18N.en)) {
    const text = typeof value==='function' ? value(1) : String(value);
    assert.doesNotMatch(text,/[ก-๙]/,key);
  }
});

test('labels switch without changing canonical product and shipping data', () => {
  const th=load('th'), en=load('en');
  const p={name:'VLONE Logo Cap',description:'หมวก',size:'FREE'};
  assert.match(th.productName(p.name),/หมวก/);
  assert.equal(en.productName(p.name),p.name);
  assert.equal(th.sizeName(p.size),'ฟรีไซซ์');
  assert.equal(en.sizeName(p.size),'One size');
  assert.equal(en.desc(p),en.t('noDescription'));
  assert.equal(th.desc(p),'หมวก');
  assert.equal(th.carrierName('Thailand Post'),'ไปรษณีย์ไทย');
  assert.equal(en.addressText({address:'กรุงเทพมหานคร',address_en:'Bangkok'}),'Bangkok');
  assert.equal(load('invalid').LANG,'th');
});
