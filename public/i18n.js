// ย้ายค่าที่บันทึกไว้จากชื่อเดิม (zlone_*) มาเป็น vlone_*
try { ["cart", "theme", "lang"].forEach((k) => { const o = localStorage.getItem("zlone_" + k); if (o !== null) { if (localStorage.getItem("vlone_" + k) === null) localStorage.setItem("vlone_" + k, o); localStorage.removeItem("zlone_" + k); } }); } catch {}
// ธีมสว่าง/มืด (ค่าเริ่มต้น: ตามระบบ)
(() => { let th = null; try { th = localStorage.getItem("vlone_theme"); } catch {} if (!th) th = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; document.documentElement.dataset.theme = th; })();
function toggleTheme() { const n = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = n; try { localStorage.setItem("vlone_theme", n); } catch {} }
// ระบบสองภาษา (ค่าเริ่มต้นภาษาไทย)
const I18N = {
  th: {
    ticker: ['จัดส่งฟรีทั่วประเทศ', 'คอลเลกชัน 01 วางขายแล้ว', 'ลิมิเต็ดดรอป', 'โอนผ่านธนาคารกสิกรไทย', 'ยืนหยัดด้วยตัวเอง'],
    shopAll: 'สินค้าทั้งหมด', tees: 'เสื้อยืด', hoodies: 'ฮู้ดดี้', bottoms: 'กางเกง', accessories: 'เครื่องประดับ', all: 'ทั้งหมด',
    search: 'ค้นหา', cart: 'ตะกร้า', close: 'ปิด', theme: 'สลับธีมสว่าง/มืด',
    searchPh: ['ค้นหา ฮู้ดดี้...', 'ค้นหา เสื้อยืด...', 'ค้นหา คาร์โก้...', 'ค้นหา หมวก...'],
    searchHint: 'กด ESC เพื่อปิด · กด / เพื่อเปิดค้นหาได้ทุกหน้า', popular: 'คำค้นยอดนิยม',
    noResult: (q) => `ไม่พบสินค้าที่ตรงกับ "${q}"`, results: (n) => `พบ ${n} รายการ`,
    yourCart: 'ตะกร้าของคุณ', cartEmpty: 'ตะกร้าว่าง', shopNow: 'เลือกซื้อสินค้า', remove: 'ลบ', subtotal: 'ยอดรวม', checkout: 'ชำระเงิน',
    size: 'ไซซ์', qty: 'จำนวน', price: 'ราคา', product: 'สินค้า', total: 'รวม',
    heroSub: 'คอลเลกชัน 01 — สร้างมาเพื่อยืนหยัดด้วยตัวเอง', scroll: 'เลื่อนลง',
    newArrivals: 'สินค้ามาใหม่', viewAll: 'ดูทั้งหมด →', category: 'หมวดหมู่',
    manifest: 'เราไม่เดินตามใคร <em>เราสวมใส่</em> สิ่งที่เราเป็น',
    products: (n) => `${n} รายการ`, newest: 'ใหม่ล่าสุด', priceAsc: 'ราคา ต่ำ → สูง', priceDesc: 'ราคา สูง → ต่ำ', none: 'ไม่มีสินค้า',
    viewProduct: 'ดูสินค้า', lowStock: 'ใกล้หมด', soldOut: 'สินค้าหมด', inStock: 'มีสินค้า', left: (n) => `เหลือ ${n} ชิ้นสุดท้าย`,
    addToCart: 'เพิ่มลงตะกร้า', pickSize: 'กรุณาเลือกไซซ์', added: (n) => `เพิ่ม ${n} ลงตะกร้าแล้ว`,
    description: 'รายละเอียดสินค้า', sizeGuide: 'ตารางไซซ์', shipping: 'การจัดส่งและคืนสินค้า',
    sizeGuideTxt: 'S อก 50 / ยาว 70 ซม. · M อก 54 / ยาว 72 · L อก 58 / ยาว 74 · XL อก 62 / ยาว 76 (ทรงโอเวอร์ไซซ์)',
    shippingTxt: 'จัดส่งฟรีทั่วประเทศภายใน 2–4 วันทำการ เปลี่ยนไซซ์ได้ภายใน 7 วัน (เว็บไซต์โปรเจคจบ — ไม่มีการจัดส่งจริง)',
    related: 'สินค้าที่คุณอาจชอบ', notFound: 'ไม่พบสินค้า', shop: 'ร้านค้า',
    redirecting: 'กำลังไปหน้าชำระเงิน...',
    checking: 'กำลังตรวจสอบการชำระเงิน...', thanks: 'ขอบคุณสำหรับคำสั่งซื้อ ✓', waiting: 'รอการชำระเงิน',
    orderNo: 'หมายเลขคำสั่งซื้อ', status: 'สถานะ', paid: 'ชำระแล้ว', pending: 'รอชำระ', continueShop: 'เลือกซื้อสินค้าต่อ',
    help: 'ช่วยเหลือ', returns: 'การคืนสินค้า', admin: 'ผู้ดูแลระบบ', newsletter: 'รับข่าวสาร', nlTxt: 'รับข่าวดรอปใหม่ก่อนใคร',
    email: 'อีเมล', join: 'สมัคร →', thanksNl: 'ขอบคุณที่สมัครรับข่าวสาร',
    trackOrder: 'ติดตามคำสั่งซื้อ', trackTxt: 'กรอกหมายเลขคำสั่งซื้อ (เช่น VL00001) และอีเมลที่ใช้ชำระเงิน', orderId: 'หมายเลขคำสั่งซื้อ', find: 'ค้นหา',
    orderNotFound: 'ไม่พบคำสั่งซื้อ — ตรวจสอบหมายเลขและอีเมลอีกครั้ง', trackingNo: 'เลขพัสดุ', orderedAt: 'สั่งซื้อเมื่อ',
    shipped: 'จัดส่งแล้ว', delivered: 'ได้รับสินค้าแล้ว', cancelled: 'ยกเลิก', expired: 'หมดอายุ',
    copy: 'VLONE — โปรเจคจบการศึกษา · ชำระเงินผ่านการโอนธนาคาร',
  },
  en: {
    ticker: ['FREE SHIPPING NATIONWIDE', 'COLLECTION 01 OUT NOW', 'LIMITED DROP', 'BANK TRANSFER', 'STAND ALONE'],
    shopAll: 'Shop All', tees: 'Tees', hoodies: 'Hoodies', bottoms: 'Bottoms', accessories: 'Accessories', all: 'All',
    search: 'Search', cart: 'Cart', close: 'Close', theme: 'Toggle light/dark theme',
    searchPh: ['Search hoodies...', 'Search tees...', 'Search cargo...', 'Search caps...'],
    searchHint: 'Press ESC to close · press / to search from any page', popular: 'Popular searches',
    noResult: (q) => `No products match "${q}"`, results: (n) => `${n} results`,
    yourCart: 'Your cart', cartEmpty: 'Your cart is empty', shopNow: 'Shop now', remove: 'Remove', subtotal: 'Subtotal', checkout: 'Checkout',
    size: 'Size', qty: 'Qty', price: 'Price', product: 'Product', total: 'Total',
    heroSub: 'COLLECTION 01 — MADE TO STAND ALONE', scroll: 'Scroll',
    newArrivals: 'New Arrivals', viewAll: 'View all →', category: 'Category',
    manifest: "WE DON'T FOLLOW THE CROWD. <em>WE WEAR</em> WHAT WE MEAN.",
    products: (n) => `${n} products`, newest: 'Newest', priceAsc: 'Price low → high', priceDesc: 'Price high → low', none: 'No products',
    viewProduct: 'View product', lowStock: 'Low stock', soldOut: 'Sold out', inStock: 'In stock', left: (n) => `Only ${n} left`,
    addToCart: 'Add to cart', pickSize: 'Please select a size', added: (n) => `${n} added to cart`,
    description: 'Description', sizeGuide: 'Size guide', shipping: 'Shipping & returns',
    sizeGuideTxt: 'S chest 50 / length 70 cm · M 54 / 72 · L 58 / 74 · XL 62 / 76 (oversized fit)',
    shippingTxt: 'Free nationwide shipping in 2–4 business days. Size exchange within 7 days. (Final-year project — nothing is actually shipped.)',
    related: 'You may also like', notFound: 'Product not found', shop: 'Shop',
    redirecting: 'Redirecting to payment...',
    checking: 'Verifying payment...', thanks: 'Thank you ✓', waiting: 'Awaiting payment',
    orderNo: 'Order number', status: 'Status', paid: 'Paid', pending: 'Pending', continueShop: 'Continue shopping',
    help: 'Help', returns: 'Returns', admin: 'Admin', newsletter: 'Newsletter', nlTxt: 'Get new drops first',
    email: 'Email', join: 'Join →', thanksNl: 'Thanks for subscribing',
    trackOrder: 'Track order', trackTxt: 'Enter your order number (e.g. VL00001) and the email you paid with', orderId: 'Order number', find: 'Find',
    orderNotFound: 'Order not found — check the number and email', trackingNo: 'Tracking no.', orderedAt: 'Ordered',
    shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', expired: 'Expired',
    copy: 'VLONE — FINAL YEAR PROJECT · BANK TRANSFER',
  },
};
let LANG = 'th';
try { LANG = localStorage.getItem('vlone_lang') || 'th'; } catch {}
if (!I18N[LANG]) LANG = 'th';
document.documentElement.lang = LANG;
const t = (k, ...a) => { const v = I18N[LANG][k] ?? I18N.th[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const desc = (p) => (LANG === 'en' && p.description_en) || p.description;
const catName = (c) => t({ tee: 'tees', hoodie: 'hoodies', bottom: 'bottoms', accessory: 'accessories' }[c] || 'all');
function setLang(l) { try { localStorage.setItem('vlone_lang', l); } catch {} location.reload(); }
// แปลข้อความคงที่ที่มี data-i18n
function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
}

const accountText = {
  login: ['เข้าสู่ระบบ','Sign in'], register: ['สมัครสมาชิก','Create account'], logout: ['ออกจากระบบ','Sign out'],
  account: ['บัญชีของฉัน','My account'], history: ['คำสั่งซื้อของฉัน','My orders'],
  emptyHistory: ['ยังไม่มีคำสั่งซื้อ','No orders yet'], fullName: ['ชื่อและนามสกุล','Full name'],
  password: ['รหัสผ่าน','Password'], minimum: ['อย่างน้อย 8 ตัวอักษร','At least 8 characters'],
  invalidInput: ['กรุณาตรวจข้อมูลที่กรอก','Check the details you entered.'],
  duplicateEmail: ['อีเมลนี้ลงทะเบียนแล้ว','This email is already registered.'],
  badLogin: ['อีเมลหรือรหัสผ่านไม่ถูกต้อง','Incorrect email or password.'],
  slowDown: ['ลองอีกครั้งใน 1 นาที','Try again in one minute.'],
  failed: ['ทำรายการไม่สำเร็จ กรุณาลองใหม่','Something went wrong. Please try again.'],
  loginRequired: ['กรุณาเข้าสู่ระบบ','Please sign in.'],
  address: ['ที่อยู่จัดส่งและรหัสไปรษณีย์','Shipping address and postal code'],
  place: ['ยืนยันคำสั่งซื้อและดูวิธีโอน','Place order and view payment details'],
  invalidCart: ['กรุณาตรวจสินค้าและไซซ์ในตะกร้า','Check the products and sizes in your cart.'],
  priceChanged: ['ราคาเปลี่ยนแล้ว โปรดยืนยันยอดใหม่','Prices changed. Please confirm the new total.'],
  stockChanged: ['สต็อกเปลี่ยนแล้ว กรุณาตรวจจำนวนอีกครั้ง','Stock changed. Check the quantities again.'],
  sessionChanged: ['บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่','Account changed. Please reload.'],
  awaiting_transfer: ['รอโอนและส่งสลิป','Awaiting transfer and receipt'],
  pending_review: ['รอร้านตรวจสอบยอดโอน','Receipt under review'],
  orderChanged: ['สถานะเปลี่ยนแล้ว โปรดโหลดหน้าใหม่','Order status changed. Please refresh.'],
  bank: ['ธนาคารกสิกรไทย','Kasikornbank'], copyAccount: ['คัดลอกเลขบัญชี','Copy account number'],
  copyOrder: ['คัดลอกลิงก์ติดตามคำสั่งซื้อ','Copy order link'], copied: ['คัดลอกแล้ว','Copied'],
  deadline: ['ส่งสลิปภายใน','Submit receipt by'], receipt: ['แนบสลิป JPG หรือ PNG ไม่เกิน 5 MB','Receipt in JPG or PNG, up to 5 MB'],
  send: ['ส่งสลิป','Submit receipt'], invalidSlip: ['กรุณาส่งไฟล์ JPG หรือ PNG ที่ถูกต้อง ขนาดไม่เกิน 5 MB','Choose a valid JPG or PNG up to 5 MB.'],
  referenceUsed: ['เลขอ้างอิงนี้ใช้งานแล้ว','Reference already used.'],
  refresh: ['ตรวจสถานะอีกครั้ง','Refresh status'], lastOrder: ['ดูออเดอร์ล่าสุด','View last order'],
  reupload: ['กรุณาแนบสลิปของยอดเดิมอีกครั้ง','Resubmit the receipt for the original transfer.'],
  closed: ['ออเดอร์ปิดแล้ว หากโอนแล้วกรุณาติดต่อร้านพร้อมเลขออเดอร์','Order closed. If you paid, contact the store with your order number.'],
  checkRecipient: ['ตรวจชื่อผู้รับตามภาพและยอดเงินก่อนโอน','Check the recipient name in the image and the amount before paying.'],
  guestLink: ['เก็บลิงก์นี้ไว้สำหรับส่งสลิปและติดตามคำสั่งซื้อ','Keep this private link to upload your receipt and track the order.'],
};
for (const [key, [th, en]] of Object.entries(accountText)) {
  I18N.th[key] = th;
  I18N.en[key] = en;
}
