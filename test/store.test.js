import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'vlone-store-'));
const password = 'local-test-only';
Object.assign(process.env, { DB_PATH: join(temp, 'store.db'), NODE_ENV: 'test',
  ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: password });
const old = new DatabaseSync(process.env.DB_PATH);
old.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY, stripe_session TEXT UNIQUE, name TEXT, email TEXT,
  address TEXT, total INTEGER, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  INSERT INTO orders(email,total,status) VALUES('buyer@example.com',250,'paid');`);
old.close();
const { app } = await import('../server.js');
const { db } = await import('../db.js');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
after(async () => {
  await new Promise(resolve => server.close(resolve));
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

function request(path, cookie = '', body, headers = {}, method = body ? 'POST' : 'GET') {
  return fetch(base + '/api/' + path, { method, headers: { cookie, origin: base, 'Content-Type': 'application/json', ...headers },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body) });
}
const shipping = { firstName: 'Buyer', lastName: 'Sample', phone: '0812345678', house: '12/1',
  province: '1', district: '1001', subdistrict: '100101', postalCode: '10200' };
const customer = { ...shipping, email: 'buyer@example.com', password, confirmPassword: password };
async function signIn(data, action = 'login') {
  const response = await request('auth/' + action, '', data);
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  return cookie.split(';')[0];
}
const token = () => ({ 'x-order-token': randomBytes(32).toString('hex') });
const checkout = { ...shipping, email: customer.email,
  items: [{ id: 1, qty: 1, size: 'S' }], expectedTotal: 1290, userId: null };
const stock = () => db.prepare('SELECT stock FROM products WHERE id=1').get().stock;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1EAAAAASUVORK5CYII=', 'base64');
const upload = (id, cookie, headers = {}) => request('orders/' + id + '/slip', cookie, png,
  { ...headers, 'Content-Type': 'image/png' }, 'PUT');

test('registration, role boundaries, migrated orders, session expiry and logout', async () => {
  assert.equal((await request('auth/register', '', { ...customer, role: 'admin' })).status, 400);
  const buyer = await signIn(customer, 'register');
  assert.equal((await request('auth/register', '', { ...customer, email: 'BUYER@example.com' })).status, 409);
  assert.equal((await request('auth/login', '', { ...customer, password: 'wrong' })).status, 401);
  assert.equal((await request('auth/logout', buyer, {}, { origin: 'https://other.example' })).status, 403);
  assert.deepEqual(await (await request('account/orders', buyer)).json(), []);
  assert.equal((await request('orders/lookup?id=1&email=buyer@example.com')).status, 200);
  for (const path of ['admin/orders','admin/orders.csv','admin/summary','admin/products','admin/orders/1/slip']) {
    assert.equal((await request(path, buyer)).status, 403);
    assert.equal((await request(path, '', undefined, { 'x-admin-password': password })).status, 401);
  }
  await request('auth/logout', buyer, {});
  assert.equal((await request('account/orders', buyer)).status, 401);
  const session = await signIn(customer);
  db.exec('UPDATE sessions SET expires=0');
  assert.equal((await request('account/orders', session)).status, 401);
  db.prepare('DELETE FROM shipping_profiles WHERE user_id=(SELECT id FROM users WHERE email=?)').run(customer.email);

});

test('customer ownership, protected receipts, staff review and shipment', async () => {
  const buyer = await signIn(customer);
  const other = await signIn({ ...customer, email: 'other@example.com' }, 'register');
  const admin = await signIn({ email: process.env.ADMIN_EMAIL, password });
  const { user } = await (await request('auth/me', buyer)).json();
  const key = token();
  const profile = 'account/profile';
  assert.deepEqual(await (await request(profile, buyer)).json(), { shipping: null });
  assert.equal((await request(profile, buyer, shipping, {}, 'PUT')).status, 200);
  assert.equal((await request(profile)).status, 401);
  const update = data => request(profile, buyer, data, {}, 'PUT');
  for (const invalid of [{ phone: '123' }, { house: ' ' }, { province: '2' }, { postalCode: '123' }, { subdistrict: '99999' }])
    assert.equal((await update({ ...shipping, ...invalid })).status, 400);
  const body = { ...checkout, userId: user.id, house: '99/7', phone: '0912345678' };
  const { id } = await (await request('checkout', buyer, body, key)).json();
  assert.ok(id);
  assert.equal((await (await request(profile, buyer)).json()).shipping.house, '12/1');
  assert.equal((await update({ ...shipping, userId: 100, house: '88', postalCode: '10201' })).status, 200);
  assert.equal((await (await request(profile, buyer)).json()).shipping.house, '88');
  assert.equal((await (await request(profile, other)).json()).shipping.house, '12/1');
  const saved = db.prepare('SELECT address,phone FROM orders WHERE id=?').get(id);
  assert.match(saved.address, /^99\/7 /);
  assert.equal(saved.phone, '0912345678');
  const csv = await (await request('admin/orders.csv', admin)).text();
  assert.match(csv, /0912345678/);
  assert.match(csv, /99\/7/);
  assert.equal((await request('checkout', other, body, token())).status, 409);
  assert.equal((await request('orders/' + id, other, undefined, key)).status, 404);
  assert.equal((await request('orders/lookup?id=' + id + '&email=buyer@example.com')).status, 404);
  assert.equal((await upload(id, other)).status, 404);
  assert.equal((await upload(id, buyer)).status, 200);
  const path = 'admin/orders/' + id;
  assert.equal((await request(path, admin, { status: 'paid' }, {}, 'PUT')).status, 409);
  assert.equal((await request(path + '/slip', buyer)).status, 403);
  assert.equal((await request(path + '/slip', admin)).status, 200);
  assert.equal((await request(path + '/review', admin, { action: 'resubmit', note: 'Clearer image' })).status, 200);
  assert.equal((await upload(id, buyer)).status, 200);
  const approval = { action: 'approve', bankReference: 'TEST123' };
  assert.equal((await request(path + '/review', admin, { ...approval, submittedAt: 1 })).status, 409);
  for (let n = 0; n < 2; n++) assert.equal((await request(path + '/review', admin, approval)).status, 200);
  assert.equal((await request(path, admin, { status: 'shipped', tracking: 'TRACK1' }, {}, 'PUT')).status, 200);
  const orders = await (await request('account/orders', buyer)).json();
  assert.equal(orders.length, 1);
  assert.equal(orders[0].tracking, 'TRACK1');
  assert.deepEqual(await (await request('account/orders', other)).json(), []);
  assert.equal(stock(), 19);
});

test('guest link, reservation rollback, duplicate submission, expiry and cancellation', async () => {
  const key = token();
  const before = stock();
  const repeated = { ...checkout, expectedTotal: 25800, items: ['S','M'].map(size => ({ id: 1, qty: 10, size })) };
  assert.equal((await request('checkout', '', repeated, token())).status, 409);
  assert.equal(stock(), before);
  const { id } = await (await request('checkout', '', checkout, key)).json();
  assert.deepEqual(await (await request('checkout', '', checkout, key)).json(), { id });
  assert.equal(stock(), before - 1);
  assert.equal((await request('orders/' + id)).status, 404);
  assert.equal((await request('orders/' + id, '', undefined, key)).status, 200);
  db.prepare('UPDATE bank_transfers SET expires_at=0 WHERE order_id=?').run(id);
  assert.equal((await upload(id, '', key)).status, 409);
  assert.equal(stock(), before);
  const second = token();
  const next = await (await request('checkout', '', checkout, second)).json();
  assert.equal((await upload(next.id, '', second)).status, 200);
  const admin = await signIn({ email: process.env.ADMIN_EMAIL, password });
  const path = 'admin/orders/' + next.id + '/review';
  assert.equal((await request(path, admin, { action: 'approve', bankReference: 'test123' })).status, 409);
  const cancel = { action: 'cancel', note: 'Cancelled by store' };
  assert.equal((await request(path, admin, cancel)).status, 200);
  assert.equal((await request(path, admin, cancel)).status, 409);
  assert.equal(stock(), before);
});

test('registration checks and local address catalog', async () => {
  const areas = await (await request('shipping/areas')).json();
  assert.equal(areas.length, 77);
  for (const province of areas) {
    assert.ok(province.children.length);
    for (const district of province.children) {
      assert.ok(district.children.length);
      for (const area of district.children) assert.match(area.zip, /^[1-9][0-9]{4}$/);
    }
  }
  for (const invalid of [{ confirmPassword: 'different' }, { house: '' }, { phone: '0000000000' }])
    assert.equal((await request('auth/register', '', { ...customer, ...invalid })).status, 400);
});
