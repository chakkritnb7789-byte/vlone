window.catalogOnly = true;
// GitHub Pages static demo: answer the store's /api calls in the browser from products.json.
(() => {
  const realFetch = window.fetch.bind(window);
  let cache;
  const all = () => (cache ||= realFetch('./products.json').then((r) => r.json()));
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
  const thCat = { 'ฮู้ด': 'hoodie', 'เสื้อยืด': 'tee', 'เสื้อ': 'tee', 'กางเกง': 'bottom', 'หมวก': 'accessory', 'คาร์โก้': 'cargo' };

  window.fetch = async (input, opts) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin);
    const path = url.pathname;
    if (!path.startsWith('/api/')) return realFetch(input, opts);
    const ps = await all();
    let m;
    if (path === '/api/products') {
      const q = url.searchParams.get('q') || '', cat = url.searchParams.get('category'), sort = url.searchParams.get('sort');
      let r = ps.filter((p) => !cat || p.category === cat);
      if (q) {
        const k = Object.keys(thCat).find((x) => q.includes(x));
        const terms = [q.toLowerCase(), k ? thCat[k] : null].filter(Boolean);
        r = r.filter((p) => terms.some((t) => [p.name, p.description, p.description_en, p.category].some((v) => String(v).toLowerCase().includes(t))));
      }
      r = [...r].sort(sort === 'price_asc' ? (a, b) => a.price - b.price : sort === 'price_desc' ? (a, b) => b.price - a.price : (a, b) => b.id - a.id);
      return json(r);
    }
    if ((m = path.match(/^\/api\/products\/(\d+)$/))) {
      const p = ps.find((x) => x.id === +m[1]);
      return p ? json(p) : json({ error: 'not found' }, 404);
    }
    return json({ error: 'เดโมบน GitHub Pages ไม่มีระบบหลังบ้าน — รันเซิร์ฟเวอร์เพื่อใช้งานหน้านี้' }, 503);
  };
})();
