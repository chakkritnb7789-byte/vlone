'use strict';
const $ = selector => document.querySelector(selector);
const main = $('#main');
const drawer = $('#drawer');
const tr = (th,en) => LANG === 'th' ? th : en;
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = formatBaht;
const labels = {
  dashboard:tr('ภาพรวมร้านค้า','Dashboard'),orders:tr('คำสั่งซื้อ','Orders'),payments:tr('ตรวจสลิป','Payments'),
  shipping:tr('การจัดส่ง','Shipping'),products:tr('สินค้า','Products'),inventory:tr('คลังสินค้า','Inventory'),
  customers:tr('ลูกค้า','Customers'),reports:tr('รายงานยอดขาย','Sales reports'),account:tr('บัญชีผู้ดูแล','Admin account')
};
const icons = {
  dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  orders:'M4 7h16l1 14H3z M8 9V6a4 4 0 0 1 8 0v3',
  payments:'M2 5h20v14H2z M2 10h20 M6 15h4',
  shipping:'M2 17V5h12v12H8 M14 9h5l3 4v4h-2 M14 17h2 M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  products:'M3 3h9l10 10-9 9L3 12z M8 8h.1',
  inventory:'M12 2 2 7v10l10 5 10-5V7z M2 7l10 5 10-5 M12 12v10 M7 4.5l10 5',
  customers:'M12 21v-2a5 5 0 0 0-10 0v2 M11 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a4 4 0 0 1 0 8 M16 15q6 0 6 6',
  reports:'M3 3v18h18 M8 16v-4 M13 16V6 M18 16V9',
  account:'M20 21a8 7 0 0 0-16 0 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 21h4 M12 2v1',
  theme:'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11',
  next:'M9 5l7 7-7 7', close:'M5 5l14 14 M19 5 5 19',menu:'M3 5h18 M3 12h18 M3 19h18',
  logout:'M11 3H3v18h8 M9 12h12 M16 7l5 5-5 5', shop:'M4 10v11h16V10 M2 10l3-7h14l3 7z M9 21v-7h6v7'
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
const square = (id,key,label) => `<button class="square" id="${id}" title="${label}" aria-label="${label}">${icon(key)}</button>`;
const empty = `<p class="empty">${tr('ยังไม่มีข้อมูลในรายการนี้','No results yet')}</p>`;
const save = tr('บันทึก','Save');
const newest = tr('ล่าสุดก่อน','Newest first');
const errors = {
  splitMismatch:tr('ผลรวมทุกไซซ์ต้องตรงกับยอดพร้อมขาย','Sizes must add up to available stock'),
  sizeInUse:tr('มีสต็อกหรือคำสั่งซื้อที่อ้างถึงไซซ์นี้','Size has stock or orders'),
  badPhoto:tr('ใช้รูป JPG, PNG หรือ WebP ไม่เกิน 5 MB สูงสุด 6 รูป','Use up to six JPG, PNG or WebP images of 5 MB each'),
  stockChanged:tr('สต็อกไม่พอหรือข้อมูลเปลี่ยน กรุณาเปิดรายการใหม่','Insufficient stock or stale data. Reopen the item.')
};
let admin,section,query,summary,rows=[],version=0,noticeTimer;
const message = error => errors[error.message] || (Object.hasOwn(I18N[LANG],error.message) ? t(error.message) : t('failed'));
function notify(text) {
  const node=$('#notice');
  node.textContent=text;
  node.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>node.hidden=true,3500);
}
async function api(path,method='GET',body) {
  const response=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if ([401,403].includes(response.status)) location.replace('/account.html');
  const result=await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
function table(head,body) {
  if (!body.length) return empty;
  return `<table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>
    ${body.map(row=>`<tr>${row.map((value,i)=>`<td data-label="${esc(head[i])}"><div>${value}</div></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function input(label,name,value='',attrs='') {
  return `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
}
function select(name,options,value,label) {
  return `<label>${label}<select name="${name}">${Object.entries(options).map(([key,text])=>
    `<option value="${esc(key)}" ${key===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
}
function panel(title,content,action='') {
  return `<section class="panel"><div class="row"><h2>${title}</h2>${action}</div>${content}</section>`;
}
function heading(actions='') {
  return `<div class="row title"><h1>${labels[section]}</h1>${actions}</div>`;
}
function openPanel(title,content) {
  drawer.innerHTML=`<div class="row"><h2>${title}</h2>${square('close','close',t('close'))}</div>
    <div class="pad stack">${content}<p class="error" role="alert"></p></div>`;
  $('#close').onclick=()=>drawer.close();
  if (!drawer.open) drawer.showModal();
  drawer.scrollTop=0;
}
async function mutate(button,action) {
  if (drawer.dataset.busy) return;
  drawer.dataset.busy='1';
  button.disabled=true;
  try {
    await action();
    drawer.close();
    notify(tr('บันทึกแล้ว','Saved'));
    await render();
  } catch (error) {
    if (drawer.open) drawer.querySelector('.error').textContent=message(error);
    else notify(message(error));
  } finally {
    delete drawer.dataset.busy;
    button.disabled=false;
  }
}
function sidebar(open) {
  $('#sidebar').classList.toggle('open',open);
  $('#shade').hidden=!open;
}
function navigation() {
  const counts={payments:summary.toReview,shipping:summary.toShip,inventory:summary.lowStock.length};
  $('#menu').innerHTML=Object.keys(labels).map(key=>`${key==='products'?`<small>${tr('จัดการร้าน','MANAGE')}</small>`:''}
    <a href="#${key}" class="${key===section?'selected':''}">${icon(key)}${labels[key]}${counts[key]?`<b>${counts[key]}</b>`:''}</a>`).join('');
  $('#bell').classList.toggle('dot',Object.values(counts).some(Boolean));
}
function shell() {
  applyI18n();
  $('#shell').hidden=false;
  $('#bottom').innerHTML=`<a href="/">${icon('shop')}${tr('หน้าร้าน','Storefront')}</a><button id="out">${icon('logout')}${t('logout')}</button>`;
  $('#top').innerHTML=`${square('hamburger','menu',tr('เมนู','Menu'))}
    <form id="quick"><button aria-label="${t('search')}">${icon('search')}</button>
    <input type="search" name="q" placeholder="${tr('ค้นหาออเดอร์ ชื่อ เบอร์โทร…','Find orders, names, phones…')}" aria-label="${t('search')}"></form>
    <button id="lang">${LANG==='th'?'EN':'TH'}</button>${square('theme','theme',t('theme'))}
    ${square('bell','bell',tr('งานที่รอจัดการ','Tasks'))}<a href="#account" class="button">${icon('account')}${esc(t('admin'))}</a>`;
  $('#quick').onsubmit=e=>{e.preventDefault();go('orders',new URLSearchParams(new FormData(e.target)));};
  $('#hamburger').onclick=()=>sidebar(true);
  $('#shade').onclick=()=>sidebar(false);
  $('#menu').onclick=()=>sidebar(false);
  $('#theme').onclick=toggleTheme;
  $('#lang').onclick=()=>setLang(LANG==='th'?'en':'th');
  $('#bell').onclick=()=>openPanel(tr('งานที่รอจัดการ','Tasks'),tasks());
  $('#out').onclick=async()=>{
    try { await api('auth/logout','POST',{}); location.replace('/account.html'); }
    catch(error){ notify(message(error)); }
  };
}
function tasks() {
  return [['payments',summary.toReview],['shipping',summary.toShip],['inventory',summary.lowStock.length]].map(([key,n])=>
    `<a class="queue" href="#${key}${key==='inventory'?'?filter=low':''}">${icon(key)}${key==='inventory'?t('lowStock'):labels[key]}<b>${n}</b>${icon('next')}</a>`).join('');
}
function go(key,params) {
  const hash='#'+key+'?'+params;
  if (location.hash===hash) render();
  else location.hash=hash;
}
const dateAt = offset => new Date(Date.now()+7*3600000+offset*86400000).toISOString().slice(0,10);
function dates(params,required=false) {
  return ['from','to'].map((key,i)=>input(i?tr('ถึง','To'):tr('ตั้งแต่','From'),key,params.get(key),
    'type="date" '+(required?'required':''))).join('');
}
const download = (resource,params) => `<a class="button" download href="/api/admin/${resource}.csv?lang=${LANG}&amp;${esc(params)}">↓ ${tr('ส่งออก','Export')} CSV</a>`;
const apply = `<button class="primary">${tr('แสดงผล','Apply')}</button>`;
function filters(event) {
  event.preventDefault();
  const params=new URLSearchParams(new FormData(event.target));
  if (params.get('to') && params.get('from')>params.get('to')) return notify(t('invalidInput'));
  go(section,params);
}
function orderTable(list) {
  return table([t('orderNo'),tr('ลูกค้า','Customer'),t('status'),t('total')],list.map(o=>[
    `<button class="link" data-order="${o.id}">${o.no}</button><small>${esc(displayDate(o.created_at))}</small>`,
    esc(o.name || '—')+`<small>${esc(o.phone)}</small>`,badge(o.status),money(o.total)
  ]));
}
function badge(status) {
  const tone=['paid','delivered','shipped'].includes(status)?'good':['cancelled','expired'].includes(status)?'bad':'warn';
  return `<span class="pill ${tone}">${esc(t(status))}</span>`;
}
function reportView(report,params,recent) {
  const {days,products,categories,customers}=report;
  const metrics=[
    ['reports',tr('ยอดขาย','Revenue'),money(days.reduce((sum,d)=>sum+d.revenue,0))],
    ['orders',tr('ออเดอร์ที่ขายได้','Sales'),days.reduce((sum,d)=>sum+d.orders,0)],
    ['customers',tr('สมาชิกใหม่','New members'),customers],
    ['products',tr('จำนวนชิ้นที่ขาย','Units sold'),products.reduce((sum,p)=>sum+p.units,0)]
  ];
  const start=Date.parse(params.get('from'));
  const span=Math.floor((Date.parse(params.get('to'))-start)/86400000)+1;
  const step=Math.ceil(span/31);
  const buckets=Array(Math.ceil(span/step)).fill(0);
  for (const d of days) buckets[Math.floor((Date.parse(d.day)-start)/86400000/step)]+=d.revenue;
  const max=Math.max(...buckets);
  const chart=max ? `<div class="chart">${buckets.map((n,i)=>{
    const label=new Date(start+i*step*86400000).toISOString().slice(0,10)+' · '+money(n);
    return `<i title="${label}" aria-label="${label}" style="height:${n/max*100}%"></i>`;
  }).join('')}</div><div class="row muted">${params.get('from')} <span>${tr('สูงสุด','Peak')} ${money(max)}</span> ${params.get('to')}</div>` : empty;
  const ranking=(list,title)=>panel(title,table([t('product'),t('qty'),t('total')],list.map(row=>[esc(productName(row.label)),row.units,money(row.revenue)])));
  const best=ranking(recent?products.slice(0,5):products,tr('สินค้าขายดี','Best sellers'));
  const graph=panel(tr('ยอดขายตามวันที่สั่งซื้อ','Sales by order date'),chart,`<small>${step} ${tr('วันต่อแท่ง','days per bar')}</small>`);
  return heading(`<form class="actions" id="filters">${dates(params,true)}${apply}${download('reports',params)}</form>`)+
    `<div class="metrics">${metrics.map(([key,label,n])=>`<div class="metric"><div class="row">${label}${icon(key)}</div><strong>${n}</strong></div>`).join('')}</div>`+
    (recent ? `<div class="split">${graph}${panel(tr('งานที่รอจัดการ','Open tasks'),tasks())}</div>
      ${panel(tr('คำสั่งซื้อล่าสุด','Latest orders'),orderTable(recent),`<a class="link" href="#orders">${t('viewAll')}</a>`)}${best}` :
      graph+best+ranking(categories.map(c=>({...c,label:catName(c.label)})),t('category'))+
      panel(tr('ยอดรายวัน','Daily totals'),table([tr('วันที่','Date'),labels.orders,t('total')],days.map(d=>[d.day,d.orders,money(d.revenue)]))));
}
const categories = Object.fromEntries(['tee','hoodie','bottom','accessory'].map(k=>[k,catName(k)]));
const all = tr('ทั้งหมด','All');
function listView(result,params) {
  const product = ['inventory','products'].includes(section);
  const customers = section==='customers';
  const sort = {newest};
  let fields='',action='',content;
  if (product) {
    Object.assign(sort,{name:tr('ชื่อสินค้า','Name'),price:tr('ราคาสูงสุด','Highest price'),stock:tr('สต็อกน้อยสุด','Lowest stock')});
    fields=select('category',{'':all,...categories},query.get('category'),t('category'))+
      select('filter',{'':all,low:t('lowStock'),out:t('soldOut'),active:tr('เปิดขาย','Active'),hidden:tr('ซ่อน','Hidden')},query.get('filter'),t('status'));
    if (section==='products') action=`<button class="primary" id="addProduct">＋ ${tr('เพิ่มสินค้า','Add product')}</button>`;
    content=table([t('product'),t('price'),tr('พร้อมขาย','Available'),t('status'),tr('จัดการ','Manage')],rows.map(p=>[
      `<div class="actions"><img src="/img/${p.id}.svg" alt=""><div><strong>${esc(productName(p.name))}</strong><small>#${p.id} · ${catName(p.category)}</small></div></div>`,
      money(p.price),`<strong>${p.stock}</strong><small>${p.variants.length?p.variants.map(v=>esc(sizeName(v.size))+' × '+v.stock).join(' · '):tr('รวมทุกไซซ์','Shared')}</small>`,
      `<span class="pill ${!p.active?'':p.low?'warn':'good'}">${!p.active?tr('ซ่อน','Hidden'):!p.stock?t('soldOut'):p.low?t('lowStock'):t('inStock')}</span>`,
      `<button data-product="${p.id}">${section==='inventory'?tr('ปรับสต็อก','Adjust'):tr('แก้ไข','Edit')}</button>`
    ]));
  } else if (customers) {
    Object.assign(sort,{name:tr('ชื่อ','Name'),spent:tr('ยอดซื้อสูงสุด','Top spenders')});
    content=table([labels.customers,t('email'),tr('โทรศัพท์','Phone'),labels.orders,tr('ยอดซื้อสะสม','Total spent')],rows.map(c=>[
      `<button class="link" data-customer="${c.id}">${esc(c.name)}</button>`,esc(c.email),esc(c.phone||'—'),c.purchases,money(c.spent)
    ]));
  } else {
    Object.assign(sort,{oldest:tr('เก่าสุดก่อน','Oldest first'),total:tr('ยอดสูงสุด','Highest total')});
    const statuses=section==='shipping'?['paid','shipped','delivered']:['awaiting_transfer','pending_review','paid','shipped','delivered','cancelled','expired','pending'];
    if (section!=='payments') fields=select('status',{'':all,...Object.fromEntries(statuses.map(k=>[k,t(k)]))},query.get('status')??(section==='shipping'?'paid':''),t('status'));
    fields+=dates(query);
    if (query.get('customer')) fields+=`<input type="hidden" name="customer" value="${esc(query.get('customer'))}">`;
    action=download('orders',params);
    content=orderTable(rows);
  }
  const pager=`<div class="row"><small>${result.count} ${tr('รายการ','results')}</small><div class="actions">
    <button data-page="${result.page-1}" ${result.page===1?'disabled':''}>‹ ${tr('ก่อนหน้า','Back')}</button>
    ${result.page} / ${result.pages}<button data-page="${result.page+1}" ${result.page===result.pages?'disabled':''}>${tr('ถัดไป','Next')} ›</button></div></div>`;
  return heading(action)+`<section class="panel"><form id="filters" class="tools">
    <input type="search" name="q" aria-label="${t('search')}" placeholder="${t('search')}" value="${esc(query.get('q'))}">
    ${fields}${select('sort',sort,query.get('sort'),tr('เรียงตาม','Sort'))}${apply}<a class="button" href="#${section}">${tr('ล้าง','Clear')}</a>
    </form>${content}${pager}</section>`;
}
function orderPanel(o) {
  const path='admin/orders/'+o.id;
  const address=[o.name,o.phone,addressText(o)].filter(Boolean).join('\n');
  const reviewing=o.status==='pending_review';
  const paid=['paid','shipped','delivered'].includes(o.status);
  const receipt=o.has_slip ? `<a href="/api/${path}/slip" target="_blank" rel="noopener">
    <img class="slip" src="/api/${path}/slip" alt="${tr('สลิปโอนเงิน','Receipt')}"><span class="link">${tr('ขยายสลิป','Open full receipt')} ↗</span></a>` : '';
  const carriers=['Thailand Post','Flash Express','J&T Express','KEX','DHL','SPX Express','Other'];
  const nextStatus={paid:'shipped',shipped:'delivered'}[o.status];
  openPanel(o.no,`<div class="row">${badge(o.status)}<small>${esc(displayDate(o.created_at))}</small></div>
    <div class="box"><strong>${esc(o.name)}</strong><span>${esc(o.phone)} · ${esc(o.email)}</span><p>${esc(addressText(o))}</p>
    <div class="actions"><button id="copy">${tr('คัดลอกที่อยู่','Copy address')}</button>
    <button id="printLabel">${tr('พิมพ์ใบจัดส่ง','Print label')}</button></div></div>
    ${table([t('product'),t('size'),t('qty'),t('total')],o.items.map(i=>[esc(productName(i.name)),esc(sizeName(i.size)),i.qty,money(i.qty*i.price)]))}
    <div class="row">${t('total')}<h2>${money(o.total)}</h2></div>
    ${o.review_note?`<p>${esc(o.review_note)}</p>`:''}${receipt}
    ${o.bank_reference?`<p>${tr('เลขอ้างอิง','Reference')} ${esc(o.bank_reference)}</p>`:''}
    ${reviewing?`<form class="stack" id="approve">${input(tr('เลขอ้างอิงที่ตรวจจากธนาคาร','Verified bank reference'),'bankReference','','required maxlength="120"')}
    <button class="primary">${tr('ยืนยันยอดเงินเข้า','Approve payment')}</button></form>`:''}
    ${reviewing||o.status==='awaiting_transfer'?`<form class="stack" id="review">${input(tr('เหตุผลที่แจ้งลูกค้า','Reason for customer'),'note','','required maxlength="500"')}
    <div class="actions">${reviewing?`<button value="resubmit">${tr('ขอสลิปใหม่','Request another receipt')}</button>`:''}
    <button class="danger" value="cancel">${tr('ยกเลิกออเดอร์','Cancel order')}</button></div></form>`:''}
    ${paid?`<form class="stack" id="shipment">
      ${select('carrier',{'':tr('เลือกขนส่ง','Choose carrier'),...Object.fromEntries(carriers.map(k=>[k,carrierName(k)]))},o.carrier,tr('ขนส่ง','Carrier'))}
      ${input(t('trackingNo'),'tracking',o.tracking,'maxlength="80" required')}
      <div class="actions">${nextStatus?`<button class="primary" value="${nextStatus}">${tr('ยืนยัน','Mark as')} ${t(nextStatus)}</button>`:''}
      <button value="${o.status}">${save}</button></div></form><button class="danger" id="cancelPaid">${tr('ยกเลิกและคืนสต็อก','Cancel and restock')}</button>`:''}`);
  $('#copy').onclick=async event=>{
    const button=event.currentTarget;
    try { await navigator.clipboard.writeText(address); button.textContent=t('copied'); }
    catch { prompt(tr('ที่อยู่','Address'),address); }
  };
  $('#printLabel').onclick=()=>{
    $('#print').textContent=['VLONE   '+o.no,address,carrierName(o.carrier)+' '+o.tracking,...o.items.map(i=>productName(i.name)+' / '+sizeName(i.size)+' × '+i.qty)].join('\n');
    window.print();
  };
  const cancelText=tr('ยกเลิกและคืนสต็อกใช่ไหม? หากรับเงินแล้ว ให้คืนเงินผ่านธนาคารแยกต่างหาก','Cancel and restock? Refund any payment separately through the bank.');
  drawer.querySelectorAll('form').forEach(form=>{
    if (form.id==='shipment') form.elements.carrier.required=true;
    form.onsubmit=event=>{
      event.preventDefault();
      const body={...Object.fromEntries(new FormData(form)),revision:o.revision};
      const button=event.submitter;
      if (form.id==='shipment') {
        return mutate(button,()=>api(path,'PUT',{...body,status:button.value}));
      }
      const action=form.id==='approve'?'approve':button.value;
      if (action==='cancel' && !confirm(cancelText)) return;
      if (action==='approve' && !confirm(tr('ตรวจยอดเงินเข้าแล้ว ยืนยัน','Confirm received payment of')+' '+money(o.total)+'?')) return;
      mutate(button,()=>api(path+'/review','POST',{...body,action,submittedAt:o.submitted_at}));
    };
  });
  if (paid) $('#cancelPaid').onclick=event=>{
    if (confirm(cancelText)) mutate(event.currentTarget,()=>api(path,'PUT',{status:'cancelled',revision:o.revision}));
  };
}
function customerPanel(c) {
  openPanel(esc(c.name),`<p>${esc(c.email)}</p><p>${esc(c.phone)}</p><p>${esc(addressText(c)||'—')}</p>
    <strong>${tr('ยอดซื้อสะสม','Total spent')} ${money(c.spent)}</strong>
    <a class="button primary" href="#orders?customer=${c.id}">${tr('ดูประวัติคำสั่งซื้อ','View orders')} (${c.purchases})</a>`);
}
function stockPanel(p) {
  const split=p.variants.length>0;
  const names=p.sizes.split(',');
  const reasons={opening:tr('ยอดเริ่มต้น','Opening'),allocation:tr('แบ่งไซซ์','Allocation'),reserve:tr('จอง','Reserve'),release:tr('คืนสต็อก','Restock')};
  openPanel(esc(productName(p.name)),`<strong>${t('inStock')} · ${p.stock}</strong>
    <form id="adjust" class="stack box">
    ${split?select('size',Object.fromEntries(p.variants.map(v=>[v.size,sizeName(v.size)+' · '+v.stock])),null,t('size')):''}
    ${input(tr('จำนวนที่ปรับ เช่น 5 หรือ -2','Adjustment, e.g. 5 or -2'),'delta','','type="number" min="-100000" max="100000" required')}
    ${input(tr('เหตุผล','Reason'),'reason','','maxlength="200" required')}<button class="primary">${save}</button></form>
    ${!split?`<form class="stack box" id="allocate"><h3>${tr('แบ่งสต็อกตามไซซ์','Allocate by size')}</h3>
      <small>${tr('ยอดรวมต้องเท่ากับ','Total must equal')} ${p.stock}</small>
      <div class="pair">${names.map((v,i)=>input(esc(sizeName(v)),'v'+i,0,'type="number" min="0" required')).join('')}</div>
      <button>${tr('ยืนยันการแบ่งไซซ์','Confirm allocation')}</button></form>`:''}
    <h3>${tr('ประวัติ 100 รายการล่าสุด','Last 100 movements')}</h3>
    ${table([tr('วันเวลา','Time'),t('size'),tr('เหตุผล','Reason'),t('qty')],p.history.map(row=>{
      const [code,id]=row.reason.split(':');
      const reason=Object.hasOwn(reasons,code)?reasons[code]+(id?' #'+id:''):row.reason;
      return [esc(displayDate(row.created)),esc(sizeName(row.size)||'—'),esc(reason),row.delta];
    }))}`);
  $('#adjust').onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target));
    mutate(e.submitter,()=>api('admin/products/'+p.id+'/adjust','POST',{...data,delta:Number(data.delta),revision:p.revision}));
  };
  if (!split) $('#allocate').onsubmit=e=>{
    e.preventDefault();
    const quantities=Array.from(new FormData(e.target).values(),Number);
    if (quantities.reduce((a,b)=>a+b,0)!==p.stock) return drawer.querySelector('.error').textContent=errors.splitMismatch;
    if (confirm(tr('เปลี่ยนเป็นสต็อกแยกไซซ์ถาวร?','Switch permanently to size inventory?')))
      mutate(e.submitter,()=>api('admin/products/'+p.id,'PUT',{...p,active:Boolean(p.active),quantities}));
  };
}
function productPanel(p={}) {
  const images=[...(p.images||[])];
  const title=p.id?tr('แก้ไขสินค้า','Edit product'):tr('เพิ่มสินค้า','Add product');
  openPanel(title,`<form id="productForm" class="stack">
    ${input(t('product'),'name',p.name,'required maxlength="80"')}
    <div class="pair">${select('category',categories,p.category,t('category'))}
      ${input(t('price')+tr(' (บาท)',' (THB)'),'price',p.price,'type="number" min="1" max="1000000" required')}</div>
    <div class="pair">${input(t('size'),'sizes',p.sizes||'S,M,L,XL','required')}
      ${input(tr('สต็อกพร้อมขาย','Available stock'),'stock',p.stock??0,'type="number" min="0" max="100000" required '+(p.id?'readonly':''))}</div>
    ${p.id?`<button type="button" id="stockLink">${tr('ปรับสต็อก / แบ่งไซซ์','Adjust or allocate stock')}</button>`:''}
    <label>${t('description')} (${tr('ภาษาไทย','Thai')})<textarea name="description" maxlength="500">${esc(p.description)}</textarea></label>
    <label>${t('description')} (${tr('ภาษาอังกฤษ','English')})<textarea name="description_en" maxlength="500">${esc(p.description_en)}</textarea></label>
    <div class="pair">${input(tr('สีหลัก','Color'),'color',p.color||'#111111','type="color"')}
      ${input(tr('สีลาย','Accent'),'accent',p.accent||'#ff6a00','type="color"')}</div>
    <label>${tr('รูปสินค้า','Photos')}<small>${errors.badPhoto}</small>
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple id="photos"></label>
    <div class="photos" id="preview"></div>
    ${select('active',{'yes':tr('เปิดขาย','Active'),'no':tr('ซ่อน','Hidden')},p.active===0?'no':'yes',t('status'))}
    <button class="primary" type="submit">${save}</button></form>`);
  const form=$('#productForm');
  const preview=$('#preview');
  const button=form.querySelector('[type=submit]');
  if (p.id) $('#stockLink').onclick=()=>stockPanel(p);
  function showPhotos() {
    preview.innerHTML=images.map((image,i)=>`<div class="box"><img alt="${i+1}" src="${typeof image==='number'?'/img/photo/'+image+'.webp':image}">
      <small>${i===0?tr('รูปปก','Cover'):i+1}</small>
      <div class="actions"><button type="button" data-pos="${i}" data-step="-1" aria-label="${tr('เลื่อนขึ้น','Move up')}" ${i===0?'disabled':''}>←</button>
      <button type="button" data-pos="${i}" data-step="1" aria-label="${tr('เลื่อนลง','Move down')}" ${i===images.length-1?'disabled':''}>→</button>
      <button type="button" data-pos="${i}" class="danger" aria-label="${t('remove')}">×</button></div></div>`).join('');
  }
  showPhotos();
  preview.onclick=e=>{
    const control=e.target.closest('button');
    if (!control) return;
    const index=Number(control.dataset.pos);
    const [image]=images.splice(index,1);
    if (control.dataset.step) images.splice(index+Number(control.dataset.step),0,image);
    showPhotos();
  };
  const resetPicker=localizePicker($('#photos'));
  $('#photos').onchange=async e=>{
    const picker=e.target;
    const files=[...picker.files];
    const warning=drawer.querySelector('.error');
    warning.textContent='';
    picker.disabled=button.disabled=true;
    try {
      if (files.length+images.length>6 || files.some(file=>file.size>5242880 || !['image/jpeg','image/png','image/webp'].includes(file.type)))
        throw new Error('badPhoto');
      const encoded=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('badPhoto'));
        reader.readAsDataURL(file);
      })));
      images.push(...encoded);
      showPhotos();
    } catch(error){ warning.textContent=message(error); }
    finally { picker.value=''; resetPicker(); picker.disabled=button.disabled=false; }
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    if (p.active && data.active==='no' && !confirm(tr('ซ่อนสินค้าจากหน้าร้าน?','Hide from store?'))) return;
    mutate(button,()=>api('admin/products'+(p.id?'/'+p.id:''),p.id?'PUT':'POST',
      {...data,revision:p.revision,images,active:data.active==='yes'}));
  };
}
function accountView() {
  return heading()+panel(esc(t('admin')),`<form class="stack pad" id="passwordForm" style="max-width:540px">
    <p>${esc(admin.email)}</p><h3>${tr('เปลี่ยนรหัสผ่าน','Change password')}</h3>
    ${input(tr('รหัสผ่านปัจจุบัน','Current password'),'current','','type="password" required autocomplete="current-password"')}
    ${input(tr('รหัสผ่านใหม่อย่างน้อย 8 ตัว','New password, at least 8 characters'),'password','','type="password" minlength="8" maxlength="256" required autocomplete="new-password"')}
    ${input(tr('ยืนยันรหัสผ่านใหม่','Confirm password'),'confirm','','type="password" required autocomplete="new-password"')}
    <button class="primary">${save}</button><p class="error" role="alert"></p></form>`);
}
async function render() {
  const ticket=++version;
  drawer.close();
  sidebar(false);
  const [key,search]=location.hash.slice(1).split('?');
  section=Object.hasOwn(labels,key)?key:'dashboard';
  query=new URLSearchParams(search);
  const params=new URLSearchParams(query);
  document.title=labels[section]+' · VLONE';
  main.innerHTML=`<p class="empty" role="status">${tr('กำลังโหลด…','Loading…')}</p>`;
  try {
    const stats=await api('admin/summary');
    if (ticket!==version) return;
    summary=stats;
    navigation();
    let content;
    if (section==='account') content=accountView();
    else if (['dashboard','reports'].includes(section)) {
      if (!params.get('from')) params.set('from',dateAt(-29));
      if (!params.get('to')) params.set('to',dateAt(0));
      const [report,recent]=await Promise.all([api('admin/reports?'+params),
        section==='dashboard'?api('admin/orders?page=1'):null]);
      if (ticket!==version) return;
      rows=recent?.rows.slice(0,5)||[];
      content=reportView(report,params,recent?rows:null);
    } else {
      const resource=['products','inventory'].includes(section)?'products':section==='customers'?'customers':'orders';
      if (section==='payments') params.set('status','pending_review');
      if (section==='shipping' && !params.get('status')) params.set('status',params.has('status')?'paid,shipped,delivered':'paid');
      params.set('page',params.get('page')||'1');
      const result=await api('admin/'+resource+'?'+params);
      if (ticket!==version) return;
      rows=result.rows;
      content=listView(result,params);
    }
    main.innerHTML=content;
    if ($('#filters')) $('#filters').onsubmit=filters;
    if ($('#passwordForm')) $('#passwordForm').onsubmit=async event=>{
      event.preventDefault();
      const form=event.target;
      const data=Object.fromEntries(new FormData(form));
      const button=event.submitter;
      button.disabled=true;
      try {
        if (data.password!==data.confirm) throw new Error('invalidInput');
        await api('admin/password','POST',{current:data.current,password:data.password});
        form.reset();
        form.querySelector('.error').textContent='';
        notify(tr('เปลี่ยนรหัสผ่านแล้ว','Password changed'));
      } catch(error){form.querySelector('.error').textContent=message(error);}
      finally {button.disabled=false;}
    };
  } catch(error) {
    if (ticket!==version) return;
    main.innerHTML=`<p class="error">${esc(message(error))}</p><button id="retry">${t('refresh')}</button>`;
  }
}
main.onclick=async event=>{
  const button=event.target.closest('button');
  if (!button) return;
  const {order,product,customer,page}=button.dataset;
  const ticket=version;
  try {
    if (button.id==='retry') return render();
    if (button.id==='addProduct') productPanel();
    if (order) orderPanel(rows.find(o=>o.id===Number(order)));
    if (product) {
      const item=await api('admin/products/'+product);
      if (ticket===version) section==='inventory'?stockPanel(item):productPanel(item);
    }
    if (customer) {
      const buyer=await api('admin/customers/'+customer);
      if (ticket===version) customerPanel(buyer);
    }
    if (page) { query.set('page',page); go(section,query); }
  } catch(error){notify(message(error));}
};
drawer.onclick=event=>{ if (event.target.closest('a[href^="#"]')) drawer.close(); };
window.addEventListener('hashchange',render);
window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
async function start() {
  try {
    admin=(await api('auth/me')).user;
    if (admin?.role!=='admin') return location.replace('/account.html');
    shell();
    await render();
    setInterval(async()=>{
      if (document.hidden || drawer.open) return;
      const ticket=version;
      try {
        const result=await api('admin/summary');
        if (ticket===version) {summary=result;navigation();}
      } catch { /* The next refresh retries the summary. */ }
    },60000);
  } catch(error) {
    $('#shell').hidden=false;
    main.innerHTML=`<p>${esc(message(error))}</p><a class="button" href="/admin.html">${t('refresh')}</a>`;
  }
}
start();
