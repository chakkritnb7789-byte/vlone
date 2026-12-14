import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

const password = 'admin-test-only';
const email = 'admin@example.com';
Object.assign(process.env,{DB_PATH:':memory:',NODE_ENV:'test',TRUST_PROXY:'loopback',ADMIN_EMAIL:email,ADMIN_PASSWORD:password});
const { app } = await import('../server.js');
const { db } = await import('../db.js');
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const origin = 'http://127.0.0.1:'+server.address().port;
after(async()=>{
  await new Promise(resolve=>server.close(resolve));
  db.close();
});
let cookie='';
function request(path,body,method=body?'POST':'GET',headers={}) {
  return fetch(origin+'/api/'+path,{method,headers:{cookie,origin,'Content-Type':'application/json',...headers},
    body:Buffer.isBuffer(body)?body:JSON.stringify(body)});
}
async function json(...args) {
  const response=await request(...args);
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data));
  return data;
}
async function login(password) {
  const response=await request('auth/login',{email,password});
  assert.equal(response.status,200);
  return response.headers.get('set-cookie').split(';')[0];
}

test('catalog photos, size reservations, stale writes, payment totals and restocking',async()=>{
  assert.equal((await request('admin/reports')).status,401);
  cookie=await login(password);
  const image=await sharp({create:{width:12,height:10,channels:3,background:'red'}}).png().toBuffer();
  const photo='data:image/png;base64,'+image.toString('base64');
  const body={name:'New Tee',category:'tee',price:100,sizes:'S,M',stock:3};
  const products='admin/products';
  for(const images of [[photo.slice(0,40)],Array(7).fill(photo)])
    assert.equal((await request(products,{...body,images})).status,400);
  const {id}=await json(products,{...body,images:[photo,photo]});
  const path=products+'/'+id;
  const initial=await json(path);
  assert.equal(initial.images.length,2);
  const images=initial.images.slice().reverse();
  await json(path,{...initial,images},'PUT');
  const product=await json(path);
  assert.deepEqual(product.images,images);
  const cover=await fetch(origin+'/img/'+id+'.svg');
  assert.equal(cover.headers.get('content-type'),'image/webp');
  assert.ok(cover.url.endsWith('/'+images[0]+'.webp'));
  assert.equal((await request(path,{...product,quantities:[1,1]},'PUT')).status,400);
  await json(path,{...product,images:images.slice(0,1),quantities:[1,2]},'PUT');
  assert.equal((await fetch(origin+'/img/photo/'+images[1]+'.webp')).status,404);
  assert.equal((await request(path,product,'PUT')).status,409);
  const split=await json(path);
  await json(path+'/adjust',{revision:split.revision,size:'M',delta:2,reason:'delivery'});
  const admin=cookie;
  cookie='';
  const checkout={email:'buyer@example.com',firstName:'Test',lastName:'Buyer',phone:'0812345678',
    house:'99',province:'1',district:'1001',subdistrict:'100101',postalCode:'10200',
    items:[{id,qty:1,size:'S'}],expectedTotal:100,userId:null};
  const keys=[0,1].map(()=>({'x-order-token':randomBytes(32).toString('hex')}));
  const attempts=await Promise.all(keys.map(key=>request('checkout',checkout,'POST',key)));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const index=attempts.findIndex(r=>r.ok);
  const order='orders/'+(await attempts[index].json()).id;
  await json(order+'/slip',image,'PUT',{...keys[index],'Content-Type':'image/png'});
  cookie=admin;
  assert.deepEqual((await json(path)).variants.map(v=>v.stock),[0,4]);
  await json('admin/'+order+'/review',{action:'approve',bankReference:'BANK1234'});
  assert.equal((await json('admin/reports')).products[0].revenue,100);
  assert.match(await (await request('admin/reports.csv')).text(),/New Tee/);
  const thaiCSV=await (await request('admin/orders.csv?lang=th')).text();
  assert.match(thaiCSV,/เลขคำสั่งซื้อ/);
  assert.match(thaiCSV,/ชำระแล้ว/);
  assert.match(await (await request('admin/orders.csv?lang=en')).text(),/Bangkok/);
  assert.match(await (await request('admin/reports.csv?lang=th')).text(),/เสื้อยืด/);
  assert.equal((await json('admin/orders?page=1&status=paid,shipped')).count,1);
  await json('admin/'+order,{status:'cancelled'},'PUT');
  assert.equal((await json('admin/reports')).days.length,0);
  const restocked=await json(path);
  assert.deepEqual(restocked.variants.map(v=>v.stock),[1,4]);
  assert.equal(restocked.stock,5);
  assert.ok(restocked.history.some(h=>h.reason==='delivery'));
  await json(path,{revision:restocked.revision},'DELETE');
  assert.equal((await json(path)).active,0);
});

test('same-host tunnel accepts HTTPS origin and rejects unrelated origins',async()=>{
  const headers={'x-forwarded-proto':'https',origin:origin.replace('http:', 'https:')};
  const response=await request('auth/login',{email,password},'POST',headers);
  assert.equal(response.status,200);
  assert.match(response.headers.get('set-cookie'),/; Secure/);
  const tunnel=await request('auth/login',{email,password},'POST',{origin:headers.origin});
  assert.equal(tunnel.status,200);
  assert.match(tunnel.headers.get('set-cookie'),/; Secure/);
  const unrelated=await request('auth/logout',{},'POST',{origin:'https://other.example'});
  assert.equal(unrelated.status,403);
  const bad=await request('auth/logout',{},'POST',{...headers,origin:'https://other.example'});
  assert.equal(bad.status,403);
});

test('password change invalidates other sessions',async()=>{
  const old=await login(password);
  cookie=await login(password);
  const next='different-password';
  await json('admin/password',{current:password,password:next});
  await json('admin/summary');
  cookie=old;
  assert.equal((await request('admin/summary')).status,401);
  cookie=await login(next);
});
