import { readFileSync } from 'node:fs';
import { db } from './db.js';

const areas = JSON.parse(readFileSync(new URL('./thai-areas.json', import.meta.url), 'utf8'));
const limits = { firstName: 60, lastName: 60, phone: 10, house: 80, building: 100,
  village: 80, moo: 20, soi: 80, road: 80, province: 8, district: 8, subdistrict: 8, postalCode: 5 };
const fields = Object.keys(limits);
const save = db.prepare(`INSERT INTO shipping_profiles(user_id, ${fields.join(',')})
  VALUES (?, ${fields.map(() => '?').join(',')})
  ON CONFLICT(user_id) DO UPDATE SET ${fields.map(key => key + '=excluded.' + key).join(',')}`);
const read = db.prepare(`SELECT ${fields.join(',')} FROM shipping_profiles WHERE user_id=?`);

function invalid(field) {
  throw Object.assign(new Error('invalidInput'), { status: 400, details: { field } });
}

export function shippingData(body) {
  const data = {};
  for (const key of fields) {
    const value = body?.[key] ?? '';
    if (typeof value !== 'string' || value.length > limits[key]) invalid(key);
    data[key] = value.trim();
  }
  for (const key of ['firstName','lastName','house']) if (!data[key]) invalid(key);
  if (!/^0[689]\d{8}$/.test(data.phone)) invalid('phone');
  const province = areas.find(row => row.id === data.province);
  if (!province) invalid('province');
  const district = province.children.find(row => row.id === data.district);
  if (!district) invalid('district');
  const subdistrict = district.children.find(row => row.id === data.subdistrict);
  if (!subdistrict) invalid('subdistrict');
  // Some delivery routes have a different postal code from the subdistrict default.
  if (!/^[1-9]\d{4}$/.test(data.postalCode)) invalid('postalCode');
  const bangkok = province.th === 'กรุงเทพมหานคร';
  const address = [data.house, data.building, data.village, data.moo && 'หมู่ ' + data.moo,
    data.soi && 'ซอย' + data.soi, data.road && 'ถนน' + data.road,
    (bangkok ? 'แขวง' : 'ตำบล') + subdistrict.th, (bangkok ? 'เขต' : 'อำเภอ') + district.th,
    province.th, data.postalCode].filter(Boolean).join(' ');
  const address_en = [data.house, data.building, data.village, data.moo && 'Moo ' + data.moo,
    data.soi && 'Soi ' + data.soi, data.road && data.road + ' Road',
    subdistrict.en, district.en, province.en, data.postalCode].filter(Boolean).join(', ');
  return { ...data, name: data.firstName + ' ' + data.lastName, address, address_en };
}

// Historic orders store a formatted address. Match only the generated geographic suffix.
const locations = new Map();
for (const province of areas) {
  const bkk = province.th === 'กรุงเทพมหานคร';
  for (const district of province.children) for (const sub of district.children) {
    locations.set((bkk ? 'แขวง' : 'ตำบล') + sub.th + (bkk ? ' เขต' : ' อำเภอ') + district.th + ' ' + province.th,
      [sub.en, district.en, province.en].join(', '));
  }
}
export function englishOrderAddress(address) {
  if (!address) return address;
  const parts = address.match(/^(.+) ((?:แขวง|ตำบล).+) (\d{5})$/);
  if (!parts || !locations.has(parts[2])) return address;
  const prefix = parts[1].replace(' หมู่ ', ' Moo ').replace(' ซอย', ' Soi ').replace(' ถนน', ' Road ');
  return [prefix, locations.get(parts[2]), parts[3]].join(', ');
}

export function saveShipping(id, data) {
  save.run(id, ...fields.map(key => data[key]));
}

export function shippingRoutes(app) {
  app.get('/api/shipping/areas', (req, res) => res.json(areas));
  app.get('/api/account/profile', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'loginRequired' });
    const row = read.get(req.user.id);
    res.json({ shipping: row ? shippingData(row) : null });
  });
  app.put('/api/account/profile', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'loginRequired' });
    if (req.user.role !== 'customer') return res.status(403).json({ error: 'forbidden' });
    const data = shippingData(req.body);
    db.exec('BEGIN IMMEDIATE');
    try {
      saveShipping(req.user.id, data);
      db.prepare('UPDATE users SET name=? WHERE id=?').run(data.name, req.user.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    res.json({ shipping: data });
  });
}
