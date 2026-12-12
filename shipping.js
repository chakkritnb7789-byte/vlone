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
  return { ...data, name: data.firstName + ' ' + data.lastName, address };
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
