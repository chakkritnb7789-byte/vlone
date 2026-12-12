import sharp from 'sharp';
import { db } from './db.js';

for (const [table, column, type] of [
  ['products','revision','INTEGER DEFAULT 0 NOT NULL'],
  ['orders','revision','INTEGER DEFAULT 0 NOT NULL'],
  ['orders','carrier',"TEXT DEFAULT '' NOT NULL"],
  ['users','joined','TEXT'],
  ['order_items','category','TEXT'],
]) {
  if (!db.prepare('PRAGMA table_info(' + table + ')').all().some(c => c.name === column))
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
db.exec(`
  CREATE TABLE IF NOT EXISTS variants (
    product INTEGER REFERENCES products(id), size TEXT, stock INTEGER NOT NULL CHECK(stock>=0),
    PRIMARY KEY(product,size)
  );
  CREATE TABLE IF NOT EXISTS pictures (
    id INTEGER PRIMARY KEY AUTOINCREMENT, product INTEGER REFERENCES products(id),
    position INTEGER NOT NULL, content BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS product_pictures ON pictures(product,position);
  CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY, product INTEGER, size TEXT, delta INTEGER, reason TEXT,
    created TEXT DEFAULT (datetime('now','+7 hours'))
  );
  CREATE INDEX IF NOT EXISTS product_history ON movements(product,id);
  CREATE TRIGGER IF NOT EXISTS date_new_customer AFTER INSERT ON users
    BEGIN UPDATE users SET joined=datetime('now','+7 hours') WHERE id=NEW.id; END;
  UPDATE order_items SET category=(SELECT category FROM products WHERE id=product_id) WHERE category IS NULL;
`);

export function fail(error='invalidInput', status=400) {
  throw Object.assign(new Error(error), { status, details: {} });
}

const sizes = db.prepare('SELECT size,stock FROM variants WHERE product=? ORDER BY rowid');
const photos = db.prepare('SELECT id FROM pictures WHERE product=? ORDER BY position');
const log = db.prepare('INSERT INTO movements(product,size,delta,reason) VALUES(?,?,?,?)');

export function catalog(row) {
  const variants = sizes.all(row.id);
  return { ...row, variants, images: photos.all(row.id).map(p => p.id),
    low: variants.length ? variants.some(v => v.stock <= 3) : row.stock <= 3 };
}

export function move(id, size, delta, reason) {
  if (!Number.isSafeInteger(delta) || !delta || Math.abs(delta)>100000 || !reason) fail();
  if (sizes.get(id)) {
    const change = db.prepare('UPDATE variants SET stock=stock+? WHERE product=? AND size=? AND stock+?>=0');
    if (!change.run(delta,id,size,delta).changes) fail('stockChanged',409);
  }
  const change = db.prepare('UPDATE products SET stock=stock+?, revision=revision+1 WHERE id=? AND stock+?>=0');
  if (!change.run(delta,id,delta).changes) fail('stockChanged',409);
  log.run(id,size,delta,reason);
}

async function processImages(images) {
  if (!Array.isArray(images) || images.length > 6) fail('badPhoto');
  const result = [];
  for (const image of images) {
    if (Number.isSafeInteger(image)) {
      if (result.includes(image)) fail('badPhoto');
      result.push(image);
      continue;
    }
    if (typeof image !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(image)) fail('badPhoto');
    const data = Buffer.from(image.slice(image.indexOf(',')+1),'base64');
    if (data.length > 5242880) fail('badPhoto');
    try {
      const pipeline = sharp(data,{limitInputPixels:40000000});
      if (!['jpeg','png','webp'].includes((await pipeline.metadata()).format)) fail('badPhoto');
      result.push(await pipeline.rotate().resize(2000,2000,{fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer());
    } catch { fail('badPhoto'); }
  }
  return result;
}

function storePhotos(id, images) {
  const previous = photos.all(id).map(row=>row.id);
  for (const old of previous) {
    if (!images.includes(old)) db.prepare('DELETE FROM pictures WHERE id=?').run(old);
  }
  images.forEach((image, index) => {
    if (Buffer.isBuffer(image)) {
      db.prepare('INSERT INTO pictures(product,position,content) VALUES(?,?,?)').run(id,index,image);
    } else {
      if (!previous.includes(image)) fail('badPhoto');
      db.prepare('UPDATE pictures SET position=? WHERE id=? AND product=?').run(index,image,id);
    }
  });
}

export function inventoryRoutes(app, auth, tx) {
  app.get('/img/photo/:id.webp', (req,res) => {
    const row = db.prepare('SELECT content FROM pictures WHERE id=?').get(req.params.id);
    if (!row) return res.sendStatus(404);
    res.type('image/webp').send(Buffer.from(row.content));
  });
  const product = db.prepare('SELECT * FROM products WHERE id=?');
  function current(req) {
    const row = product.get(req.params.id);
    if (!row || row.revision !== req.body.revision) fail('stockChanged',409);
    return catalog(row);
  }
  const path = '/api/admin/products/:id';
  app.get(path, auth, (req,res) => {
    const row = product.get(req.params.id);
    if (!row) fail('notFound',404);
    res.json({ ...catalog(row), history: db.prepare('SELECT * FROM movements WHERE product=? ORDER BY id DESC LIMIT 100').all(row.id) });
  });
  app.post(path+'/adjust', auth, (req,res) => {
    tx(() => {
      const row = current(req);
      const { size,delta,reason } = req.body;
      if (typeof reason !== 'string' || !reason.trim() || reason.length>200) fail();
      move(row.id, row.variants.length ? size : null,delta,reason.trim());
    });
    res.json({ok:true});
  });
  app.delete(path,auth,(req,res) => {
    tx(() => {
      const row = current(req);
      db.prepare('UPDATE products SET active=0,revision=revision+1 WHERE id=?').run(row.id);
    });
    res.json({ok:true});
  });
  async function save(req,res,next) {
    try {
      const body = req.body;
      const name = String(body.name || '').trim();
      const names = String(body.sizes || '').split(',').map(s=>s.trim().toUpperCase());
      const price = Number(body.price);
      if (!name || name.length>80 || !Number.isInteger(price) || price<1 || price>1000000 ||
          !['tee','hoodie','bottom','accessory'].includes(body.category) ||
          names.length>30 || new Set(names).size!==names.length || names.some(s=>!s || s.length>20 || /[<>&"']/.test(s))) fail();
      const colors = [body.color || '#111111',body.accent || '#e63946'];
      if (colors.some(c=>!/^#[a-f0-9]{6}$/i.test(c))) fail();
      const images = body.images === undefined ? null : await processImages(body.images);
      const id = tx(() => {
        const old = req.params.id ? current(req) : null;
        const split = body.quantities;
        const stock = old ? old.stock : Number(body.stock);
        if (!Number.isInteger(stock) || stock<0 || stock>100000) fail();
        const fields = [name,body.category,price,String(body.description||'').slice(0,500),
          String(body.description_en||'').slice(0,500),...colors,names.join(','),Number(body.active !== false)];
        let id;
        if (old) {
          id = old.id;
          if (old.variants.length || split) {
            const reserved = db.prepare(`SELECT DISTINCT i.size FROM order_items i JOIN orders o ON i.order_id=o.id
              WHERE product_id=? AND status NOT IN ('expired','cancelled')`).all(id);
            if (reserved.some(r=>!names.includes(r.size)) || old.variants.some(v=>v.stock && !names.includes(v.size))) fail('sizeInUse',409);
          }
          db.prepare(`UPDATE products SET name=?,category=?,price=?,description=?,description_en=?,color=?,accent=?,
            sizes=?,active=?,revision=revision+1 WHERE id=?`).run(...fields,id);
        } else {
          id = Number(db.prepare(`INSERT INTO products(name,category,price,description,description_en,color,accent,sizes,active,stock)
            VALUES(?,?,?,?,?,?,?,?,?,?)`).run(...fields,stock).lastInsertRowid);
          if (!split) log.run(id,null,stock,'opening');
        }
        if (split || old?.variants.length) {
          if (old?.variants.length && split) fail('stockChanged',409);
          const values = split ?? names.map(size=>old.variants.find(v=>v.size===size)?.stock ?? 0);
          if (!Array.isArray(values) || values.length!==names.length ||
              values.some(n=>!Number.isInteger(n)||n<0) || values.reduce((a,b)=>a+b,0)!==stock) fail('splitMismatch');
          db.prepare('DELETE FROM variants WHERE product=?').run(id);
          names.forEach((size,i)=>{
            db.prepare('INSERT INTO variants VALUES(?,?,?)').run(id,size,values[i]);
            if (split) log.run(id,size,values[i],old?'allocation':'opening');
          });
        }
        if (images) storePhotos(id,images);
        return id;
      });
      res.json({id});
    } catch (error) { next(error); }
  }
  app.post('/api/admin/products',auth,save);
  app.put(path,auth,save);
}
