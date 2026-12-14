// ส่วนกลาง: หน้าโหลด, header, โลโก้ 3D, ค้นหา, ตะกร้า, footer, แอนิเมชัน
// ต้องโหลด i18n.js ก่อนไฟล์นี้
const baht = formatBaht;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
};

const Cart = {
  get() { try { const entries = JSON.parse(localStorage.getItem('vlone_cart'));
    return Array.isArray(entries) ? entries.filter(item => Number.isSafeInteger(item?.id) && Number.isSafeInteger(item.qty) &&
      item.qty > 0 && Number.isSafeInteger(item.price) && typeof item.size === 'string') : []; } catch { return []; } },
  set(c) { try { localStorage.setItem('vlone_cart', JSON.stringify(c)); } catch {} renderCount(); renderDrawer(); window.dispatchEvent(new Event('cart:update')); },
  add(item) {
    const c = Cart.get();
    const f = c.find((x) => x.id === item.id && x.size === item.size);
    f ? (f.qty = Math.min(10, f.qty + item.qty)) : c.push(item);
    Cart.set(c);
    const b = document.getElementById('count'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  },
  clear() { Cart.set([]); },
};

// โลโก้ตัวอักษร 3D: ซ้อนหลายชั้นตามแกน Z เพื่อให้มีความหนา แล้วหมุนรอบแกน Y ตลอดเวลา
function logo3d(cls = '') {
  // โลโก้ตัว Z ตัวเดียว: ชั้นหลังให้ความหนา, ด้านหน้า/หลังใส่เท็กซ์เจอร์โครเมียม+สเปรย์
  const depth = 14;
  let layers = '';
  for (let i = depth; i >= 1; i--) layers += `<span class="ly" style="transform:translateZ(${-i * 0.9}px)" aria-hidden="true">V</span>`;
  return `<span class="logo3d z ${cls}"><span class="spin"><span class="ly back" style="transform:translateZ(${-(depth + 1) * 0.9}px) rotateY(180deg)" aria-hidden="true">V</span>${layers}<span class="ly front">V</span></span></span>`;
}

const tick = t('ticker');
document.body.insertAdjacentHTML('afterbegin', `
<div id="loader">${logo3d('big')}</div>
<header id="hdr">
  <nav class="left"><a href="/shop.html">${t('shopAll')}</a><a href="/shop.html?c=tee">${t('tees')}</a><a href="/shop.html?c=hoodie">${t('hoodies')}</a><a href="/shop.html?c=bottom">${t('bottoms')}</a></nav>
  <a class="logo" href="/" aria-label="VLONE">${logo3d()}</a>
  <nav class="right">
    <div class="lang" role="group" aria-label="${t('language')}"><button data-l="th" class="${LANG === 'th' ? 'on' : ''}">TH</button><button data-l="en" class="${LANG === 'en' ? 'on' : ''}">EN</button></div>
    <button class="theme-btn" id="themeBtn" aria-label="${t('theme')}" title="${t('theme')}"><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg></button>
    <button class="sbar" id="openSearch" aria-label="${t('search')}">
      <span class="sb-ic">${ICON.search}</span>
      <span class="sb-track" aria-hidden="true"><span class="sb-run">${(() => { const items = [...tick, ...t('searchPh')].map((x) => `<span>${x}</span><i>✦</i>`).join(''); return items + items; })()}</span></span>
      <kbd class="sb-key">/</kbd>
    </button>
    <button class="icon-btn cart-link" id="openCart" aria-label="${t('cart')}">${ICON.bag}<span class="lbl">${t('cart')}</span><b id="count">0</b></button>
    <a id="accountLink" class="icon-btn" href="/account.html" aria-label="${t('login')}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/></svg>
      <span>${t('login')}</span>
    </a>
  </nav>
</header>
<div id="search" aria-hidden="true">
  <button class="icon-btn close" id="closeSearch">${t('close')} ✕</button>
  <div class="in">
    <div class="sfield"><span class="sicon">${ICON.search}</span><input id="sq" autocomplete="off" aria-label="${t('search')}"><span class="ph" id="sph"></span><i class="uline"></i><span class="spinner" id="sspin"></span></div>
    <p class="hint">${t('searchHint')}</p>
    <p class="hint" style="margin:0 0 10px">${t('popular')}</p>
    <div class="tags">${(LANG === 'th' ? ['ฮู้ดดี้', 'เสื้อยืด', 'คาร์โก้', 'หมวก', 'แดง', 'ดำ'] : ['hoodie', 'tee', 'cargo', 'cap', 'red', 'black']).map((x, i) => `<button style="--d:${i * 60}ms">${x}</button>`).join('')}</div>
    <p class="sub" id="scount" style="margin-top:26px"></p>
    <div class="grid" id="sres" style="margin-top:14px"></div>
  </div>
</div>
<div id="shade"></div>
<aside id="drawer"><div class="dh"><span>${t('yourCart')} (<span id="dcount">0</span>)</span><button class="icon-btn" id="closeCart" aria-label="${t('close')}">✕</button></div><div class="db" id="dbody"></div><div class="df" id="dfoot"></div></aside>
<div id="toast"></div>`);

document.body.insertAdjacentHTML('beforeend', `<footer class="ft">
  <div class="ft-main">
    <div class="ft-brand">
      <div class="ft-logo">${logo3d('huge')}</div>
      <p class="ft-tag"><span class="stk s1">${t('established')} ${new Date().getFullYear()}</span><span class="stk s2">${t('locationTag')}</span><span class="stk s3">${t('collection')}</span></p>
    </div>
    <div class="ft-grid">
      <div class="ft-col"><h4><i>01</i>${t('shop')}</h4><a href="/shop.html?c=tee">${t('tees')}</a><a href="/shop.html?c=hoodie">${t('hoodies')}</a><a href="/shop.html?c=bottom">${t('bottoms')}</a><a href="/shop.html?c=accessory">${t('accessories')}</a></div>
      <div class="ft-col"><h4><i>02</i>${t('help')}</h4><a href="/cart.html">${t('cart')}</a><a href="/track.html">${t('trackOrder')}</a><a href="#">${t('shipping')}</a><a href="#">${t('returns')}</a></div>
      <div class="ft-col ft-nl"><h4><i>03</i>${t('newsletter')}</h4><p>${t('nlTxt')}</p>
        <form class="nl2" onsubmit="event.preventDefault();toast(t('thanksNl'));this.reset()"><input type="email" required placeholder="${t('email')}"><button aria-label="${t('join')}">→</button></form>
        <div class="ft-social">${['IG', 'TT', 'YT', 'X'].map((s) => `<a href="#" aria-label="${s}">${s}</a>`).join('')}</div>
      </div>
    </div>
  </div>
  <div class="ft-bottom"><span>© ${new Date().getFullYear()} ${t('copy')}</span><button class="ft-top" onclick="scrollTo({top:0,behavior:'smooth'})">↑ ${t('toTop')}</button></div>
</footer>`);

document.getElementById('themeBtn').onclick = toggleTheme;
document.querySelector('.lang').onclick = (e) => { const l = e.target.dataset.l; if (l && l !== LANG) setLang(l); };
applyI18n();

function toast(x) { const el = document.getElementById('toast'); el.textContent = x; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); }
function renderCount() { const n = Cart.get().reduce((s, x) => s + x.qty, 0); const el = document.getElementById('count'); if (el) el.textContent = n; const d = document.getElementById('dcount'); if (d) d.textContent = n; }

function card(p) {
  const tag = p.stock <= 0 ? `<span class="tag out">${t('soldOut')}</span>` : (p.low ?? p.stock <= 3) ? `<span class="tag">${t('lowStock')}</span>` : '';
  return `<a class="card rv" href="/product.html?id=${p.id}">
    <div class="ph">${tag}<img class="a" src="${p.images?.length ? `./img/photo/${p.images[0]}.webp` : `./img/${p.id}.svg`}" alt="${esc(productName(p.name))}" loading="lazy"><img class="b" src="${p.images?.length ? `./img/photo/${p.images[1] ?? p.images[0]}.webp` : `./img/${p.id}.svg?v=back`}" alt="" loading="lazy"><span class="qa">${t('viewProduct')}</span></div>
    <div class="meta"><span>${esc(productName(p.name))}</span><span>${baht(p.price)}</span></div></a>`;
}
const skeleton = (n) => Array(n).fill('<div><div class="skel"></div></div>').join('');

// แอนิเมชันเมื่อเลื่อนมาถึง
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
function reveal(root = document) { root.querySelectorAll('.rv:not(.in)').forEach((el, i) => { el.style.transitionDelay = (i % 4) * 80 + 'ms'; io.observe(el); }); }
new MutationObserver(() => reveal()).observe(document.body, { childList: true, subtree: true });
addEventListener('scroll', () => document.getElementById('hdr').classList.toggle('small', scrollY > 40), { passive: true });

// ---------- ค้นหา ----------
const S = document.getElementById('search'), sq = document.getElementById('sq'), sres = document.getElementById('sres'), sph = document.getElementById('sph');
// placeholder แบบพิมพ์ทีละตัว
let phI = 0, phC = 0, phDel = false, phTimer;
function typePh() {
  const words = t('searchPh'), w = words[phI % words.length];
  sph.textContent = w.slice(0, phC);
  if (!phDel && phC < w.length) phC++;
  else if (!phDel) { phDel = true; phTimer = setTimeout(typePh, 1400); return; }
  else if (phC > 0) phC--;
  else { phDel = false; phI++; }
  phTimer = setTimeout(typePh, phDel ? 35 : 80);
}
sq.addEventListener('input', () => sph.style.opacity = sq.value ? 0 : 1);
function openSearch() { S.classList.add('open'); S.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; clearTimeout(phTimer); typePh(); setTimeout(() => sq.focus(), 300); }
function closeSearch() { S.classList.remove('open'); S.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; clearTimeout(phTimer); }
document.getElementById('openSearch').onclick = openSearch;
document.getElementById('closeSearch').onclick = closeSearch;
S.querySelector('.tags').onclick = (e) => { if (e.target.tagName === 'BUTTON') { sq.value = e.target.textContent; sph.style.opacity = 0; runSearch(); } };
let st;
function runSearch() {
  const q = sq.value.trim(), sc = document.getElementById('scount'), sp = document.getElementById('sspin');
  sph.style.opacity = sq.value ? 0 : 1;
  if (!q) { sres.innerHTML = ''; sc.textContent = ''; return; }
  sp.classList.add('on'); sres.innerHTML = skeleton(4);
  const canonical = [...catalogNames].find(([,name]) => name === q)?.[0];
  const qq = canonical || { 'แดง': 'red', 'ดำ': 'black' }[q] || q;
  fetch('/api/products?q=' + encodeURIComponent(qq)).then((r) => r.json()).then((ps) => {
    if (!ps.length && /red|black/i.test(qq)) return fetch('/api/products').then((r) => r.json()).then((all) => all.filter((p) => qq === 'red' ? /#(7a|e6|c1)/i.test(p.color + p.accent) : /#(0d|11|1f)/i.test(p.color)));
    return ps;
  }).then((ps) => {
    sp.classList.remove('on');
    sc.textContent = ps.length ? t('results', ps.length) : '';
    sres.innerHTML = ps.length ? ps.map(card).join('') : `<p class="sub">${esc(t('noResult', q))}</p>`;
  });
}
sq.oninput = () => { clearTimeout(st); st = setTimeout(runSearch, 220); };
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeSearch(); closeCart(); }
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); }
});

// ---------- ตะกร้าแบบลิ้นชัก ----------
const D = document.getElementById('drawer'), shade = document.getElementById('shade');
function openCart() { renderDrawer(); D.classList.add('open'); shade.classList.add('open'); }
function closeCart() { D.classList.remove('open'); shade.classList.remove('open'); }
document.getElementById('openCart').onclick = openCart;
document.getElementById('closeCart').onclick = closeCart;
shade.onclick = closeCart;
function renderDrawer() {
  const c = Cart.get(), body = document.getElementById('dbody'), foot = document.getElementById('dfoot');
  if (!body) return;
  if (!c.length) { body.innerHTML = `<p class="sub" style="padding:30px 0">${t('cartEmpty')}</p>`; foot.innerHTML = `<a class="btn" style="width:100%;text-align:center" href="/shop.html">${t('shopNow')}</a>`; return; }
  body.innerHTML = c.map((x, i) => `<div class="line"><img src="/img/${x.id}.svg" alt=""><div>${esc(productName(x.name))}<br><small>${t('size')} ${esc(sizeName(x.size))} · ×${x.qty}</small><br><button class="rm" data-i="${i}">${t('remove')}</button></div><span style="font-family:'Space Mono'">${baht(x.price * x.qty)}</span></div>`).join('');
  const total = c.reduce((s, x) => s + x.price * x.qty, 0);
  foot.innerHTML = `<div style="display:flex;justify-content:space-between;font:700 14px 'Space Mono';margin-bottom:14px"><span>${t('subtotal')}</span><span>${baht(total)}</span></div><a class="btn red" style="width:100%;text-align:center" href="/cart.html">${t(window.catalogOnly ? 'cart' : 'checkout')}</a>`;
  body.querySelectorAll('.rm').forEach((b) => b.onclick = () => { const cc = Cart.get(); cc.splice(+b.dataset.i, 1); Cart.set(cc); });
}

renderCount();
addEventListener('load', () => document.body.classList.add('ready'));
setTimeout(() => document.body.classList.add('ready'), 1500);

async function requestJson(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { data });
  return data;
}
function postJson(path, data) {
  return requestJson(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
function errorText(error) {
  return Object.hasOwn(I18N[LANG], error.message) ? t(error.message) : t('failed');
}
async function signOut() {
  try {
    await postJson('/api/auth/logout', {});
    location.replace('/account.html');
  } catch (error) { toast(errorText(error)); }
}
const accountLink = document.getElementById('accountLink');
const currentUser = window.catalogOnly ? Promise.resolve(null) : requestJson('/api/auth/me').then(data => data.user);
if (window.catalogOnly) {
  accountLink.remove();
  document.querySelector('a[href$="track.html"]')?.remove();
} else {
  currentUser.then(user => {
    if (!user) return;
    const label = t(user.role === 'admin' ? 'admin' : 'account');
    accountLink.querySelector('span').textContent = label;
    accountLink.setAttribute('aria-label', label);
    if (user.role === 'admin') accountLink.href = '/admin.html';
  }).catch(() => toast(t('failed')));
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
