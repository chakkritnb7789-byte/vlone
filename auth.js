import { shippingData, saveShipping } from './shipping.js';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';

export const digest = value => createHash('sha256').update(value).digest('hex');
const derive = promisify(scrypt);
const duration = 7 * 86400000;
const profile = ({ id, name, email, role }) => ({ id, name, email, role });
const find = db.prepare('SELECT * FROM users WHERE email=?');
const insert = db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)');
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return salt + ':' + key.toString('hex');
}

export async function setupAccounts(app) {
  const email = normalize(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  if (!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
    if (!validEmail(email) || !password || password === 'admin1234') {
      throw new Error('Configure ADMIN_EMAIL and ADMIN_PASSWORD in .env');
    }
    const existing = find.get(email);
    if (!existing) insert.run('VLONE', email, await passwordHash(password), 'admin');
    else if (existing.role !== 'admin') throw new Error('ADMIN_EMAIL belongs to a customer');
  }
  const attempts = new Map();
  const dummy = await passwordHash(randomBytes(32).toString('hex'));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origin = req.get('origin');
      // TLS can terminate at a tunnel outside the trusted proxy range.
      // Match the exact public host without trusting forwarded IP headers.
      const sameHostHttps = origin === 'https://' + req.get('host');
      if (req.get('sec-fetch-site') === 'cross-site' ||
          (origin && !sameHostHttps && origin !== req.protocol + '://' + req.get('host')) ||
          (!origin && req.get('x-vlone') !== '1')) return res.status(403).json({ error: 'origin' });
    }
    const token = req.get('cookie')?.match(/(?:^|;\s*)vl_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (token) {
      req.sessionHash = digest(token);
      req.user = db.prepare(`SELECT users.id,name,email,role FROM sessions JOIN users ON users.id=sessions.user_id
        WHERE hash=? AND expires>?`).get(req.sessionHash, Date.now());
    }
    next();
  });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user ?? null }));
  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE hash=?').run(req.sessionHash);
    res.clearCookie('vl_session', { path: '/' }).json({ ok: true });
  });
  app.post('/api/admin/password', auth, async (req,res,next) => {
    try {
      const { current, password } = req.body;
      if (typeof current !== 'string' || current.length>256 || typeof password !== 'string' ||
          password.length<8 || password.length>256 || current===password)
        return res.status(400).json({error:'invalidInput'});
      const saved = find.get(req.user.email).password_hash;
      const check = await passwordHash(current,saved.split(':')[0]);
      if (!timingSafeEqual(Buffer.from(check),Buffer.from(saved))) return res.status(400).json({error:'badLogin'});
      const hash = await passwordHash(password);
      db.exec('BEGIN IMMEDIATE');
      try {
        const updated = db.prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?').run(hash,req.user.id,saved);
        if (updated.changes) db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').run(req.user.id,req.sessionHash);
        db.exec('COMMIT');
        if (!updated.changes) return res.status(409).json({error:'sessionChanged'});
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      res.json({ok:true});
    } catch (error) { next(error); }
  });
  for (const action of ['register', 'login']) {
    app.post('/api/auth/' + action, async (req, res, next) => {
      try {
        const now = Date.now();
        for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
        const key = req.ip;
        const entry = attempts.get(key) || { count: 0, until: now + 60000 };
        attempts.set(key, entry);
        if (++entry.count > 12) return res.status(429).json({ error: 'slowDown' });
        const email = normalize(req.body?.email);
        const password = req.body?.password;
        if (!validEmail(email) || typeof password !== 'string' || !password || password.length > 256)
          return res.status(400).json({ error: 'invalidInput' });
        let user = find.get(email);
        if (action === 'register') {
          if (password.length < 8 || req.body.role !== undefined)
            return res.status(400).json({ error: 'invalidInput' });
          if (password !== req.body.confirmPassword)
            return res.status(400).json({ error: 'passwordMismatch', field: 'confirmPassword' });
          const shipping = shippingData(req.body);
          const hash = await passwordHash(password);
          if (find.get(email)) return res.status(409).json({ error: 'duplicateEmail' });
          db.exec('BEGIN IMMEDIATE');
          try {
            const result = insert.run(shipping.name, email, hash, 'customer');
            saveShipping(result.lastInsertRowid, shipping);
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
          user = find.get(email);
        } else {
          const saved = user?.password_hash ?? dummy;
          const actual = await passwordHash(password, saved.split(':')[0]);
          if (!timingSafeEqual(Buffer.from(saved), Buffer.from(actual)) || !user)
            return res.status(401).json({ error: 'badLogin' });
        }
        const token = randomBytes(32).toString('hex');
        db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(now, req.sessionHash ?? null);
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), user.id, now + duration);
        res.cookie('vl_session', token, { httpOnly: true, secure: req.secure || req.get('origin') === 'https://' + req.get('host'), sameSite: 'lax', maxAge: duration });
        res.json({ user: profile(user) });
      } catch (error) { next(error); }
    });
  }
}

export function auth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'loginRequired' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}
