import { catalog } from './inventory.js';
// Build a static copy of the store for GitHub Pages into ./_site
// Products come from the SQLite seed (db.js); the /api calls are served by pages-shim.js in the browser.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { db } from './db.js';
import { productSvg } from './svg.js';

const OUT = '_site';
rmSync(OUT, { recursive: true, force: true });
const serverFiles = ['/admin.html','/admin.js','/admin.css','/account.html','/success.html','/track.html','/media/kbank-transfer.jpg'];
cpSync('public', OUT, { recursive: true, filter: path =>
  !serverFiles.some(file => path.replace(/\\/g, '/').endsWith(file)) });

const products = db.prepare('SELECT * FROM products WHERE active=1 ORDER BY id').all().map(catalog);
writeFileSync(`${OUT}/products.json`, JSON.stringify(products));
mkdirSync(`${OUT}/img/photo`, { recursive: true });
for (const p of products) {
  for (const id of p.images) {
    const {content}=db.prepare('SELECT content FROM pictures WHERE id=?').get(id);
    writeFileSync(`${OUT}/img/photo/${id}.webp`,content);
  }
  const cover = p.images.length ? `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="600"><image width="500" height="600" href="data:image/webp;base64,${Buffer.from(db.prepare('SELECT content FROM pictures WHERE id=?').get(p.images[0]).content).toString('base64')}"/></svg>` : productSvg(p);
  writeFileSync(`${OUT}/img/${p.id}.svg`, cover);
  writeFileSync(`${OUT}/img/${p.id}-back.svg`, productSvg(p, true));
}
cpSync('pages-shim.js', `${OUT}/pages-shim.js`);

for (const f of readdirSync(OUT)) {
  if (!/\.(html|js|css)$/.test(f) || f === 'pages-shim.js') continue;
  let s = readFileSync(`${OUT}/${f}`, 'utf8')
    .replace(/\.svg\?v=back/g, '-back.svg')
    .replace(/(["'(])\/(?!\/|api\b)(?=[\w.-]|["'])/g, '$1./');
  if (f.endsWith('.html')) s = s.replace('<script', '<script src="./pages-shim.js"></script>\n<script');
  writeFileSync(`${OUT}/${f}`, s);
}
writeFileSync(`${OUT}/.nojekyll`, '');
console.log(`Built ${OUT} with ${products.length} products`);
