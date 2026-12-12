import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, renameSync } from 'node:fs';

const fp = (rel) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
mkdirSync(fp('./data/'), { recursive: true });
// ย้ายฐานข้อมูลจากชื่อเดิม (zlone.db) มาเป็น vlone.db โดยเก็บออเดอร์เดิมไว้
if (!process.env.DB_PATH && existsSync(fp('./data/zlone.db')) && !existsSync(fp('./data/vlone.db'))) renameSync(fp('./data/zlone.db'), fp('./data/vlone.db'));
export const db = new DatabaseSync(process.env.DB_PATH || fp('./data/vlone.db'));

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,          -- THB
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#111111',
  accent TEXT NOT NULL DEFAULT '#c1121f',
  sizes TEXT NOT NULL DEFAULT 'S,M,L,XL',
  stock INTEGER NOT NULL DEFAULT 20,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stripe_session TEXT UNIQUE,
  email TEXT,
  name TEXT,
  address TEXT,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price INTEGER NOT NULL
);
`);

try { db.exec("ALTER TABLE products ADD COLUMN description_en TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE orders ADD COLUMN tracking TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE orders ADD COLUMN updated_at TEXT"); } catch {}
db.exec(`
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('customer','admin'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bank_transfers (
    order_id INTEGER PRIMARY KEY REFERENCES orders(id), token_hash TEXT UNIQUE NOT NULL,
    request_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, slip BLOB, slip_type TEXT,
    submitted_at INTEGER, bank_reference TEXT UNIQUE, checked_at INTEGER, review_note TEXT
  );
  CREATE INDEX IF NOT EXISTS transfer_expiry ON bank_transfers(expires_at);
`);
if (!db.prepare('PRAGMA table_info(orders)').all().some(column => column.name === 'user_id')) {
  db.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER REFERENCES users(id)');
}
db.exec('CREATE INDEX IF NOT EXISTS customer_orders ON orders(user_id,id)');
const EN = {
  'VLONE Static Tee': 'Oversized 240gsm cotton tee with a V logo print on the chest.',
  'VLONE Ghost Tee': 'White tee with a ghost graphic printed on the back.',
  'VLONE Flame Tee': 'Vintage-washed tee with flames around the logo.',
  'VLONE Core Hoodie': 'Heavy 400gsm fleece hoodie with embroidered logo.',
  'VLONE Ash Hoodie': 'Smoke-grey hoodie with prints on both sleeves.',
  'VLONE Blood Hoodie': 'Blood-red hoodie, special collection.',
  'VLONE Cargo Pants': 'Six-pocket cargo pants with drawstring hems.',
  'VLONE Track Shorts': 'Nylon shorts with side stripes.',
  'VLONE Logo Cap': 'Adjustable cap with an embroidered V logo.',
};

const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
if (count === 0) {
  const ins = db.prepare('INSERT INTO products (name,category,price,description,color,accent) VALUES (?,?,?,?,?,?)');
  [
    ['VLONE Static Tee', 'tee', 1290, 'เสื้อยืดคอตตอน 240gsm ทรง oversized สกรีนโลโก้ V หน้าอก', '#0d0d0d', '#e63946'],
    ['VLONE Ghost Tee', 'tee', 1290, 'เสื้อยืดสีขาวพิมพ์ลายกราฟิก ghost ด้านหลัง', '#f1f1f1', '#111111'],
    ['VLONE Flame Tee', 'tee', 1490, 'เสื้อยืดฟอกสีวินเทจ ลายเปลวไฟรอบโลโก้', '#2b2b2b', '#ff7b00'],
    ['VLONE Core Hoodie', 'hoodie', 2890, 'ฮู้ดดี้ผ้าฟลีซหนา 400gsm ปักโลโก้', '#111111', '#e63946'],
    ['VLONE Ash Hoodie', 'hoodie', 2890, 'ฮู้ดดี้สีเทาควันบุหรี่ สกรีนแขนสองข้าง', '#6c6c6c', '#0d0d0d'],
    ['VLONE Blood Hoodie', 'hoodie', 3190, 'ฮู้ดดี้สีแดงเลือดหมู คอลเลกชันพิเศษ', '#7a0c16', '#f1f1f1'],
    ['VLONE Cargo Pants', 'bottom', 2490, 'กางเกงคาร์โก้ 6 กระเป๋า ปลายขารูดได้', '#1f1f1f', '#e63946'],
    ['VLONE Track Shorts', 'bottom', 1590, 'กางเกงขาสั้นผ้าไนลอน แถบข้าง', '#0d0d0d', '#f1f1f1'],
    ['VLONE Logo Cap', 'accessory', 890, 'หมวกแก๊ปปักโลโก้ V ปรับขนาดได้', '#0d0d0d', '#e63946'],
  ].forEach((p) => ins.run(...p));
  db.prepare("UPDATE products SET sizes='FREE' WHERE category='accessory'").run();
}
const setEn = db.prepare("UPDATE products SET description_en=? WHERE name=? AND description_en=''");
Object.entries(EN).forEach(([n, d]) => setEn.run(d, n));

db.exec(`CREATE TABLE IF NOT EXISTS shipping_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  firstName TEXT NOT NULL, lastName TEXT NOT NULL, phone TEXT NOT NULL,
  house TEXT NOT NULL, building TEXT, village TEXT, moo TEXT, soi TEXT, road TEXT,
  province TEXT NOT NULL, district TEXT NOT NULL, subdistrict TEXT NOT NULL, postalCode TEXT NOT NULL
)`);
if (!db.prepare('PRAGMA table_info(orders)').all().some(column => column.name === 'phone')) {
  db.exec("ALTER TABLE orders ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
}
