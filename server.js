import { inventoryRoutes, catalog, move } from './inventory.js';
import { operations } from './operations.js';
import { shippingData, shippingRoutes } from './shipping.js';
import dotenv from 'dotenv';
import express from 'express';
dotenv.config({ path: new URL('./.env', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1') });
import { auth, digest, setupAccounts } from './auth.js';
import { db } from './db.js';
import { productSvg } from './svg.js';

const PORT = process.env.PORT || 3000;
const BASE_URL = `http://localhost:${PORT}`;
const app = express();
app.disable('x-powered-by');
const proxy = process.env.TRUST_PROXY;
app.set('trust proxy', proxy === '1' ? 1 : !proxy || proxy === '0' ? false : proxy);
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});


app.use(express.static(new URL('./public', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')));

// ---------- helpers ----------
const orderNo = (id) => 'VL' + String(id).padStart(5, '0');
const STATUSES = ['pending', 'awaiting_transfer', 'pending_review', 'paid', 'shipped', 'delivered', 'cancelled', 'expired'];


function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const parseJson = express.json({limit:'100kb'});
app.use((req,res,next) => req.path.startsWith('/api/admin/products') ? next() : parseJson(req,res,next));
await setupAccounts(app);
app.use('/api/admin/products', auth, express.json({limit:'41mb'}));

shippingRoutes(app);
const day = 86400000;
const items = db.prepare('SELECT name,size,qty,price FROM order_items WHERE order_id=?');
const orderQuery = `SELECT o.*, t.expires_at,t.review_note,t.submitted_at,t.bank_reference,
  t.slip IS NOT NULL AS has_slip FROM orders o LEFT JOIN bank_transfers t ON t.order_id=o.id`;
const getOrder = db.prepare(orderQuery + ' WHERE o.id=?');
function releaseStock(id) {
  for (const row of db.prepare('SELECT product_id,size,qty FROM order_items WHERE order_id=?').all(id))
    move(row.product_id,row.size,row.qty,'release:'+id);
}
function setStatus(id, status) {
  db.prepare("UPDATE orders SET status=?,revision=revision+1,updated_at=datetime('now','+7 hours') WHERE id=?").run(status, id);
}
function expireOld() {
  const due = db.prepare(`SELECT o.id FROM orders o JOIN bank_transfers t ON o.id=t.order_id
    WHERE o.status='awaiting_transfer' AND expires_at<=?`);
  const now = Date.now();
  if (due.get(now)) tx(() => {
    for (const row of due.all(now)) {
      releaseStock(row.id);
      setStatus(row.id, 'expired');
    }
  });
}
expireOld();
setInterval(() => {
  try { expireOld(); } catch (error) { console.error(error); }
}, 60000).unref();
app.use('/api', (req, res, next) => { expireOld(); next(); });
app.get('/api/health', (req, res) => res.json({ ok: true, payment: 'bank_transfer' }));

app.get('/api/products', (req, res) => {
  const { category, q, sort } = req.query;
  let sql = 'SELECT * FROM products WHERE active=1';
  const args = [];
  if (category) { sql += ' AND category=?'; args.push(String(category)); }
  if (q) {
    const qs = String(q);
    // รองรับคำค้นภาษาไทยสำหรับหมวดหมู่
    const thCat = { 'ฮู้ด': 'hoodie', 'เสื้อยืด': 'tee', 'เสื้อ': 'tee', 'กางเกง': 'bottom', 'หมวก': 'accessory', 'คาร์โก้': 'cargo' };
    const k = Object.keys(thCat).find((x) => qs.includes(x));
    const l = `%${qs}%`, k2 = k ? `%${thCat[k]}%` : l;
    sql += ' AND (name LIKE ? OR description LIKE ? OR description_en LIKE ? OR category LIKE ? OR name LIKE ? OR category LIKE ?)';
    args.push(l, l, l, l, k2, k2);
  }
  sql += sort === 'price_asc' ? ' ORDER BY price ASC' : sort === 'price_desc' ? ' ORDER BY price DESC' : ' ORDER BY id DESC';
  res.json(db.prepare(sql).all(...args).map(catalog));
});

app.get('/api/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(req.params.id);
  p ? res.json(catalog(p)) : res.status(404).json({ error: 'not found' });
});

app.get('/img/:id.svg', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).end();
  const images = catalog(p).images;
  if (images.length) return res.redirect('/img/photo/' + (req.query.v === 'back' ? images[1] ?? images[0] : images[0]) + '.webp');
  res.type('image/svg+xml').send(productSvg(p, req.query.v === 'back'));
});

function reject(error, status = 400, details = {}) {
  throw Object.assign(new Error(error), { status, details });
}
const field = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : '';
function orderToken(req) {
  const key = req.get('x-order-token');
  return /^[a-f0-9]{64}$/.test(key || '') ? digest(key) : null;
}
app.post('/api/checkout', (req, res) => {
  const body = req.body ?? {};
  const { name, phone, address } = shippingData(body);
  const email = field(body.email, 254);
  const key = orderToken(req);
  if (!key || !name || !address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reject('invalidInput');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) reject('invalidCart');
  const owner = req.user?.id ?? null;
  if (body.userId !== owner) reject('sessionChanged', 409);
  const fingerprint = digest(JSON.stringify([owner,name,email,phone,address,body.items,body.expectedTotal]));
  const result = tx(() => {
    const old = db.prepare('SELECT order_id,request_hash FROM bank_transfers WHERE token_hash=?').get(key);
    if (old) {
      if (old.request_hash !== fingerprint) reject('sessionChanged', 409);
      return { id: old.order_id };
    }
    const seen = new Set();
    const lines = body.items.map(item => {
      if (!Number.isSafeInteger(item?.id) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 10)
        reject('invalidCart');
      const product = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(item.id);
      const variant = JSON.stringify([item.id, item.size]);
      if (!product || !product.sizes.split(',').includes(item.size) || seen.has(variant)) reject('invalidCart');
      seen.add(variant);
      return { id: product.id, name: product.name, price: product.price, category: product.category, size: item.size, qty: item.qty };
    });
    const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
    if (total !== body.expectedTotal) reject('priceChanged', 409, { items: lines, total });
    const order = db.prepare("INSERT INTO orders(user_id,name,email,phone,address,total,status,created_at) VALUES(?,?,?,?,?,?,'awaiting_transfer',datetime('now','+7 hours'))")
      .run(owner, name, email, phone, address, total);
    const id = Number(order.lastInsertRowid);
    const insert = db.prepare('INSERT INTO order_items(order_id,product_id,name,size,qty,price,category) VALUES(?,?,?,?,?,?,?)');
    for (const line of lines) {
      move(line.id,line.size,-line.qty,'reserve:'+id);
      insert.run(id,line.id,line.name,line.size,line.qty,line.price,line.category);
    }
    db.prepare('INSERT INTO bank_transfers(order_id,token_hash,request_hash,expires_at) VALUES(?,?,?,?)')
      .run(id, key, fingerprint, Date.now() + day);
    return { id };
  });
  res.json(result);
});

function customerView(order) {
  const { id,total,status,tracking,created_at,expires_at,review_note } = order;
  return { id, no: orderNo(id), carrier: order.carrier, total,status,tracking,created_at,expires_at,review_note,items: items.all(id) };
}
app.get('/api/account/orders', (req, res) => {
  if (!req.user) reject('loginRequired', 401);
  res.json(db.prepare(orderQuery + ' WHERE o.user_id=? ORDER BY o.id DESC').all(req.user.id).map(customerView));
});
function authorizedOrder(req) {
  const order = getOrder.get(req.params.id);
  if (!order) reject('orderNotFound', 404);
  const allowed = order.user_id !== null ? order.user_id === req.user?.id :
    db.prepare('SELECT 1 FROM bank_transfers WHERE order_id=? AND token_hash=?').get(order.id, orderToken(req));
  if (!allowed) reject('orderNotFound', 404);
  return order;
}
app.get('/api/orders/:id(\\d+)', (req, res) => {
  res.json({ ...customerView(authorizedOrder(req)), serverTime: Date.now(), account: '1893362327' });
});
app.put('/api/orders/:id/slip', express.raw({ type: ['image/png','image/jpeg'], limit: '5mb', inflate: false }), (req, res) => {
  const data = req.body;
  const png = Buffer.isBuffer(data) && data.length >= 45 &&
    data.subarray(0,16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
    data.subarray(-12).toString('hex') === '0000000049454e44ae426082';
  const jpeg = Buffer.isBuffer(data) && data.length > 20 &&
    data.subarray(0,3).toString('hex') === 'ffd8ff' && data.subarray(-2).toString('hex') === 'ffd9';
  if (!(png && req.is('image/png')) && !(jpeg && req.is('image/jpeg'))) reject('invalidSlip', 415);
  tx(() => {
    const order = authorizedOrder(req);
    if (order.status === 'pending_review' &&
        db.prepare('SELECT 1 FROM bank_transfers WHERE order_id=? AND slip=?').get(order.id, data)) return;
    if (order.status !== 'awaiting_transfer' || order.expires_at <= Date.now()) reject('orderChanged', 409);
    db.prepare('UPDATE bank_transfers SET slip=?,slip_type=?,submitted_at=?,review_note=NULL WHERE order_id=?')
      .run(data, png ? 'image/png' : 'image/jpeg', Date.now(), order.id);
    setStatus(order.id, 'pending_review');
  });
  res.json({ ok: true });
});
app.get('/api/admin/orders/:id/slip', auth, (req, res) => {
  const row = db.prepare('SELECT slip,slip_type FROM bank_transfers WHERE order_id=?').get(req.params.id);
  if (!row?.slip) reject('orderNotFound', 404);
  res.type(row.slip_type).send(Buffer.from(row.slip));
});
app.post('/api/admin/orders/:id/review', auth, (req, res) => {
  tx(() => {
    const order = getOrder.get(req.params.id);
    if (!order?.expires_at) reject('orderNotFound', 404);
    const { id, status } = order;
    const action = req.body.action;
    const note = field(req.body.note, 500);
    const reference = field(req.body.bankReference, 120).replace(/\s+/g,'').toUpperCase();
    if (action === 'approve' && status === 'paid' && order.bank_reference === reference) return;
    if (req.body.revision !== undefined && req.body.revision !== order.revision) reject('orderChanged',409);
    if (req.body.submittedAt !== undefined && req.body.submittedAt !== order.submitted_at) reject('orderChanged', 409);
    if (status !== 'pending_review' && !(status === 'awaiting_transfer' && action === 'cancel'))
      reject('orderChanged', 409);
    if (action === 'approve') {
      if (!reference || !order.has_slip) reject('invalidInput');
      if (db.prepare('SELECT 1 FROM bank_transfers WHERE bank_reference=?').get(reference)) reject('referenceUsed',409);
      db.prepare('UPDATE bank_transfers SET bank_reference=?,checked_at=? WHERE order_id=?').run(reference,Date.now(),id);
      setStatus(id, 'paid');
    } else if (action === 'resubmit' && note) {
      db.prepare(`UPDATE bank_transfers SET review_note=?,expires_at=?,slip=NULL,slip_type=NULL,submitted_at=NULL,
        checked_at=? WHERE order_id=?`).run(note, Date.now()+day, Date.now(), id);
      setStatus(id, 'awaiting_transfer');
    } else if (action === 'cancel' && note) {
      db.prepare('UPDATE bank_transfers SET review_note=?,checked_at=? WHERE order_id=?').run(note,Date.now(),id);
      releaseStock(id);
      setStatus(id, 'cancelled');
    } else reject('invalidInput');
  });
  res.json({ ok: true });
});

// ติดตามคำสั่งซื้อ: ต้องรู้ทั้งเลขออเดอร์และอีเมลที่ใช้ชำระเงิน
app.get('/api/orders/lookup', (req, res) => {
  const id = parseInt(String(req.query.id || '').trim().replace(/^#?VL/i, ''), 10);
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!id || !email) return res.status(400).json({ error: 'missing' });
  const o = db.prepare('SELECT id,total,status,tracking,carrier,created_at,updated_at,email FROM orders WHERE id=? AND user_id IS NULL').get(id);
  if (!o || (o.email || '').toLowerCase() !== email) return res.status(404).json({ error: 'not found' });
  delete o.email;
  o.no = orderNo(o.id);
  o.items = db.prepare('SELECT name,size,qty,price FROM order_items WHERE order_id=?').all(o.id);
  res.json(o);
});

// ---------- admin API ----------
inventoryRoutes(app,auth,tx);
operations(app,auth,orderQuery);

app.put('/api/admin/orders/:id', auth, (req, res) => {
  tx(() => {
    const order = getOrder.get(req.params.id);
    if (!order) reject('orderNotFound', 404);
    if (req.body.revision !== undefined && req.body.revision !== order.revision) reject('orderChanged',409);
    const allowed = { paid: ['paid','shipped','cancelled'], shipped: ['shipped','delivered','cancelled'],
      delivered: ['delivered','cancelled'] };
    const status = req.body.status ?? order.status;
    if (!allowed[order.status]?.includes(status)) reject('orderChanged', 409);
    if (status === 'cancelled') releaseStock(order.id);
    const tracking = field(req.body.tracking ?? order.tracking, 80);
    const carrier = field(req.body.carrier ?? order.carrier, 80);
    if (status==='shipped' && !tracking) reject('invalidInput');
    db.prepare('UPDATE orders SET tracking=?,carrier=? WHERE id=?').run(tracking,carrier,order.id);
    setStatus(order.id, status);
  });
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));
app.use((err, req, res, next) => {
  if (err.details) return res.status(err.status).json({ error: err.message, ...err.details });
  if (err.status === 413) return res.status(413).json({ error: 'invalidSlip' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.type === 'entity.parse.failed' ? 'invalid json' : 'server error' });
});

export { app };
if (process.env.NODE_ENV !== 'test') app.listen(PORT, () => console.log('VLONE running at ' + BASE_URL));
