import { db } from './db.js';
import { catalog, fail } from './inventory.js';
import { shippingData, englishOrderAddress } from './shipping.js';

const sold = "status IN ('paid','shipped','delivered')";
const low = `(CASE WHEN EXISTS(SELECT 1 FROM variants WHERE product=p.id)
  THEN EXISTS(SELECT 1 FROM variants WHERE product=p.id AND stock<=3) ELSE p.stock<=3 END)`;
const date = "date(o.created_at)";
const today = "date('now','+7 hours')";
const buyerQuery = `SELECT u.id,u.name,u.email,u.joined,s.phone,
  (SELECT COUNT(*) FROM orders WHERE user_id=u.id) AS purchases,
  (SELECT COALESCE(SUM(total),0) FROM orders WHERE user_id=u.id AND ${sold}) AS spent
  FROM users u LEFT JOIN shipping_profiles s ON s.user_id=u.id WHERE u.role='customer'`;

function period(query) {
  const from = query.from || '0001-01-01';
  const to = query.to || '9999-12-31';
  for (const value of [from,to]) {
    if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0,10)!==value) fail();
  }
  if (from>to) fail();
  return [from,to];
}

function paginate(sql, args, query, sorting, all=false) {
  const pageSize = 15;
  const count = db.prepare('SELECT COUNT(*) n FROM ('+sql+')').get(...args).n;
  const pages = Math.max(1,Math.ceil(count/pageSize));
  const page = Math.min(pages,Math.max(1,parseInt(query.page,10)||1));
  const order = Object.hasOwn(sorting,query.sort) ? sorting[query.sort] : sorting.newest;
  const rows = db.prepare(sql+' ORDER BY '+order+' LIMIT ? OFFSET ?')
    .all(...args,all ? -1 : pageSize,all ? 0 : (page-1)*pageSize);
  return {rows,page,pages,count};
}
const term = query => '%' + String(query.q || '').trim().slice(0,150).replace(/[!%_]/g,'!$&') + '%';

export function orderList(query, orderQuery, all=false) {
  const args = period(query);
  let sql = orderQuery + ` WHERE ${date} BETWEEN ? AND ?`;
  if (query.status) {
    const statuses = String(query.status).split(',').slice(0,10);
    sql+=' AND o.status IN ('+statuses.map(()=>'?').join(',')+')';
    args.push(...statuses);
  }
  if (query.customer) { sql+=' AND o.user_id=?'; args.push(query.customer); }
  if (query.q) {
    sql+=` AND (printf('VL%05d',o.id)||' '||coalesce(o.name,'')||' '||coalesce(o.email,'')||' '||
      coalesce(o.phone,'')||' '||o.tracking||' '||coalesce(t.bank_reference,'')) LIKE ? ESCAPE '!'`;
    args.push(term(query));
  }
  const result = paginate(sql,args,query,{newest:'o.id DESC',oldest:'o.id',total:'o.total DESC,o.id DESC'},all);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?');
  for (const row of result.rows) {
    row.no='VL'+String(row.id).padStart(5,'0');
    row.items=items.all(row.id);
    row.address_en=englishOrderAddress(row.address);
    delete row.stripe_session;
  }
  return result;
}

export function csv(res, name, rows) {
  const quote = value => '"' + String(value ?? '').replace(/^(\s*[=+@-])/, "'$1").replace(/"/g,'""') + '"';
  res.type('text/csv; charset=utf-8').attachment(name+'.csv').send('\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n'));
}

// Preserve the original export schema for integrations that omit lang.
const thaiStatuses = {
  pending:'รอชำระ', awaiting_transfer:'รอโอนและส่งสลิป', pending_review:'รอร้านตรวจสอบยอดโอน',
  paid:'ชำระแล้ว', shipped:'จัดส่งแล้ว', delivered:'ได้รับสินค้าแล้ว', cancelled:'ยกเลิก', expired:'หมดอายุ'
};
const thaiCategories = {tee:'เสื้อยืด',hoodie:'ฮู้ดดี้',bottom:'กางเกง',accessory:'เครื่องประดับ'};

export function operations(app,auth,orderQuery) {
  app.get('/api/admin/customers',auth,(req,res)=>{
    const sql = buyerQuery+" AND (u.name||' '||u.email||' '||coalesce(s.phone,'')) LIKE ? ESCAPE '!'";
    res.json(paginate(sql,[term(req.query)],req.query,{newest:'u.id DESC',name:'u.name',spent:'spent DESC,u.id'}));
  });
  app.get('/api/admin/customers/:id',auth,(req,res)=>{
    const buyer = db.prepare(buyerQuery+' AND u.id=?').get(req.params.id);
    if (!buyer) fail('notFound',404);
    const shipping = db.prepare('SELECT * FROM shipping_profiles WHERE user_id=?').get(buyer.id);
    if (shipping) {
      const {address,address_en}=shippingData(shipping);
      Object.assign(buyer,{address,address_en});
    } else buyer.address='';
    res.json(buyer);
  });
  app.get('/api/admin/products',auth,(req,res)=>{
    const query=req.query;
    let sql = "SELECT p.* FROM products p WHERE (name||' '||id) LIKE ? ESCAPE '!'";
    const args=[term(query)];
    if (query.category) { sql+=' AND category=?'; args.push(query.category); }
    if (query.filter==='low') sql+=' AND active=1 AND '+low;
    if (query.filter==='out') sql+=' AND (stock=0 OR EXISTS(SELECT 1 FROM variants WHERE product=p.id AND stock=0))';
    if (query.filter==='hidden') sql+=' AND active=0';
    if (query.filter==='active') sql+=' AND active=1';
    const result=paginate(sql,args,query,{newest:'id DESC',name:'name,id',stock:'stock,id',price:'price DESC,id'},!query.page);
    result.rows=result.rows.map(catalog);
    res.json(query.page ? result : result.rows);
  });
  app.get('/api/admin/orders',auth,(req,res)=>{
    const result=orderList(req.query,orderQuery,!req.query.page);
    res.json(req.query.page ? result : result.rows);
  });
  app.get('/api/admin/orders.csv',auth,(req,res)=>{
    const rows=orderList(req.query,orderQuery,true).rows;
    const th=req.query.lang==='th';
    const en=req.query.lang==='en';
    const status=code=>th ? thaiStatuses[code] || code : en ? code.replaceAll('_',' ') : code;
    csv(res,'vlone-orders',[
      th ? ['เลขคำสั่งซื้อ','วันที่','สถานะ','ชื่อ','อีเมล','โทรศัพท์','ที่อยู่','สินค้า','ยอดรวม (บาท)','ขนส่ง','เลขพัสดุ'] :
      ['order','date','status','name','email','phone','address','items','total_thb','carrier','tracking'],
      ...rows.map(o=>[o.no,o.created_at,status(o.status),o.name,o.email,o.phone,en ? o.address_en : o.address,
        o.items.map(i=>i.name+' ('+i.size+') x'+i.qty).join('; '),o.total,o.carrier,o.tracking])
    ]);
  });
  app.get('/api/admin/summary',auth,(req,res)=>{
    const stats=db.prepare(`SELECT COUNT(*) orders,COALESCE(SUM(total),0) revenue,
      COUNT(*) FILTER(WHERE date(created_at)=${today}) today,
      COUNT(*) FILTER(WHERE status='paid') toShip FROM orders WHERE ${sold}`).get();
    stats.toReview=db.prepare("SELECT COUNT(*) n FROM orders WHERE status='pending_review'").get().n;
    stats.lowStock=db.prepare('SELECT id,name,stock FROM products p WHERE active=1 AND '+low+' ORDER BY stock,id').all();
    res.json(stats);
  });
  app.get(['/api/admin/reports','/api/admin/reports.csv'],auth,(req,res)=>{
    const args=period(req.query);
    const where=` WHERE ${sold} AND ${date} BETWEEN ? AND ?`;
    const days=db.prepare(`SELECT ${date} day,COUNT(*) orders,SUM(total) revenue FROM orders o ${where} GROUP BY day ORDER BY day`).all(...args);
    const customers=db.prepare("SELECT COUNT(*) n FROM users WHERE role='customer' AND date(joined) BETWEEN ? AND ?").get(...args).n;
    const group = key => db.prepare(`SELECT ${key} label,SUM(i.qty) units,SUM(i.qty*i.price) revenue
      FROM order_items i JOIN orders o ON o.id=i.order_id ${where} GROUP BY label ORDER BY units DESC,label`).all(...args);
    const products=group("i.name||' #'||i.product_id");
    const categories=group("COALESCE(i.category,'—')");
    const th=req.query.lang==='th';
    if (req.path.endsWith('.csv')) return csv(res,'vlone-report',[
      th ? ['วันที่','คำสั่งซื้อ','ยอดขาย (บาท)'] : ['day','orders','revenue_thb'],...days.map(d=>[d.day,d.orders,d.revenue]),
      [th ? 'สมาชิกใหม่' : 'new_customers',customers],th ? ['สินค้า','จำนวน','ยอดขาย (บาท)'] : ['product','units','revenue_thb'],...products.map(p=>[p.label,p.units,p.revenue]),
      th ? ['หมวดหมู่','จำนวน','ยอดขาย (บาท)'] : ['category','units','revenue_thb'],...categories.map(p=>[th ? thaiCategories[p.label] || p.label : p.label,p.units,p.revenue])
    ]);
    res.json({days,customers,products,categories});
  });
}
