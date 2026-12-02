'use strict';
/* Digital store backend. Zero dependencies: only Node.js 18+ built-ins.
   Handles products, orders, bKash payments (API or manual), license keys and protected downloads. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');

/* ---------- config (environment variables) ---------- */
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES_DIR = process.env.FILES_DIR || path.join(__dirname, 'private-files');
const PUBLIC_DIR = path.join(__dirname, 'public');
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const PAYMENT_MODE = process.env.PAYMENT_MODE === 'bkash' ? 'bkash' : 'manual';
const BRAND = process.env.BRAND || 'NOVA';
const HERO_VIDEO_URL = process.env.HERO_VIDEO_URL || '';
const BKASH_NUMBER = process.env.BKASH_NUMBER || '01846563539';
const BKASH_TYPE = process.env.BKASH_TYPE || 'Send Money';
const GH_TOKEN = process.env.GITHUB_TOKEN || '';
const BK = {
  base: process.env.BKASH_BASE_URL || 'https://tokenized.sandbox.bka.sh/v1.2.0-beta',
  user: process.env.BKASH_USERNAME || '',
  pass: process.env.BKASH_PASSWORD || '',
  key: process.env.BKASH_APP_KEY || '',
  secret: process.env.BKASH_APP_SECRET || ''
};

/* ---------- storage: one JSON file. Swap this block for a real database later. ---------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(FILES_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = { products: [], orders: [], licenses: [], seq: 1000 };
try { if (fs.existsSync(DB_FILE)) db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (e) { console.error('Could not read db.json:', e.message); process.exit(1); }
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}

/* ---------- helpers ---------- */
function httpErr(code, msg) { const e = new Error(msg); e.code = code; return e; }
function send(res, code, obj, headers) {
  const b = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(b);
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > max) { reject(httpErr(413, 'Request too large')); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch (e) { reject(httpErr(400, 'Invalid JSON')); } });
    req.on('error', reject);
  });
}
function safeEq(a, b) { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); }
const hits = new Map();
function limited(req, key, max, windowMs) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const k = key + ':' + ip, now = Date.now();
  let h = hits.get(k);
  if (!h || now > h.reset) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
  h.n++;
  return h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now > h.reset) hits.delete(k); }, 60000).unref();

function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return b + '.' + crypto.createHmac('sha256', SESSION_SECRET).update(b).digest('base64url');
}
function verifyToken(t) {
  if (!t) return null;
  const [b, s] = String(t).split('.');
  if (!b || !s) return null;
  if (!safeEq(s, crypto.createHmac('sha256', SESSION_SECRET).update(b).digest('base64url'))) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch (e) { return null; }
}
function isAdmin(req) {
  const h = String(req.headers.authorization || '');
  return !!(ADMIN_PASSWORD && h.startsWith('Bearer ') && verifyToken(h.slice(7)));
}
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newKey() {
  for (;;) {
    const parts = [];
    for (let g = 0; g < 4; g++) { const r = crypto.randomBytes(5); let s = ''; for (let i = 0; i < 5; i++) s += ALPHA[r[i] % 32]; parts.push(s); }
    const k = parts.join('-');
    if (!db.licenses.some(l => l.key === k)) return k;
  }
}
const normKey = k => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{5})(?=.)/g, '$1-');
const pub = p => ({ id: p.id, name: p.name, description: p.description, price: p.price, image: p.image, category: p.category, version: p.version });
const findProduct = id => db.products.find(p => p.id === id);
const findOrder = id => db.orders.find(o => o.id === id);

function orderAccess(o, token, trx) {
  if (token && safeEq(token, o.token)) return true;
  if (trx && o.payment && o.payment.trx && safeEq(String(trx).trim().toUpperCase(), o.payment.trx)) return true;
  return false;
}
function orderView(o) {
  const paid = o.status === 'paid';
  return { id: o.id, status: o.status, productName: o.productName, amount: o.amount, created: o.created, licenseKeys: paid ? o.licenseKeys : [], note: o.note || '' };
}
function fulfill(order, info) {
  if (order.status === 'paid') return;
  order.status = 'paid';
  order.paidAt = Date.now();
  order.payment = Object.assign(order.payment || {}, info || {});
  if (!order.licenseKeys.length) {
    const key = newKey();
    db.licenses.push({ key, orderId: order.id, productId: order.productId, status: 'active', activations: [], created: Date.now() });
    order.licenseKeys.push(key);
  }
  save();
}

/* ---------- bKash tokenized checkout (needs merchant credentials) ---------- */
let bkTok = { t: '', exp: 0 };
async function bkToken() {
  if (bkTok.t && Date.now() < bkTok.exp) return bkTok.t;
  const r = await fetch(BK.base + '/tokenized/checkout/token/grant', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', username: BK.user, password: BK.pass },
    body: JSON.stringify({ app_key: BK.key, app_secret: BK.secret })
  });
  const j = await r.json();
  if (!j.id_token) throw httpErr(502, 'bKash sign-in failed: ' + (j.statusMessage || r.status));
  bkTok = { t: j.id_token, exp: Date.now() + Math.max(60, (Number(j.expires_in) || 3600) - 120) * 1000 };
  return bkTok.t;
}
async function bkCall(p, payload) {
  const t = await bkToken();
  const r = await fetch(BK.base + p, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: t, 'X-APP-Key': BK.key },
    body: JSON.stringify(payload)
  });
  return r.json();
}

/* ---------- downloads ---------- */
async function sendDownload(res, product) {
  const base = ((product.name || 'download').replace(/[^\w.-]+/g, '_')) + (product.version ? '-' + product.version.replace(/[^\w.-]+/g, '_') : '');
  if (product.file) {
    const root = path.resolve(FILES_DIR);
    const fp = path.resolve(root, path.basename(product.file));
    if (!fp.startsWith(root + path.sep) || !fs.existsSync(fp)) return send(res, 404, { error: 'The file is not uploaded yet. Please contact the seller.' });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(fp).size, 'Content-Disposition': 'attachment; filename="' + path.basename(fp).replace(/"/g, '') + '"', 'Cache-Control': 'private, no-store' });
    return fs.createReadStream(fp).pipe(res);
  }
  if (product.deliveryUrl) {
    const u = new URL(product.deliveryUrl);
    const h = { 'User-Agent': 'digital-store' };
    if (u.hostname === 'api.github.com' && GH_TOKEN) { h.Authorization = 'Bearer ' + GH_TOKEN; h.Accept = 'application/octet-stream'; }
    const up = await fetch(u, { headers: h, redirect: 'follow' });
    if (!up.ok || !up.body) return send(res, 502, { error: 'The download source is unavailable. Try again later.' });
    const name = decodeURIComponent(path.basename(u.pathname)) || base;
    const headers = { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + (/\.\w{1,6}$/.test(name) ? name : base).replace(/"/g, '') + '"', 'Cache-Control': 'private, no-store' };
    const len = up.headers.get('content-length');
    if (len && !up.headers.get('content-encoding')) headers['Content-Length'] = len;
    res.writeHead(200, headers);
    const s = Readable.fromWeb(up.body);
    s.on('error', () => res.destroy());
    return s.pipe(res);
  }
  return send(res, 404, { error: 'No download is set for this product yet. Please contact the seller.' });
}

/* ---------- validation ---------- */
function cleanProduct(b) {
  const name = String(b.name || '').trim().slice(0, 120);
  if (!name) throw httpErr(400, 'Product name is required');
  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) throw httpErr(400, 'Enter a valid price');
  const deliveryUrl = String(b.deliveryUrl || '').trim();
  if (deliveryUrl && !/^https:\/\//i.test(deliveryUrl)) throw httpErr(400, 'Download URL must start with https://');
  const image = String(b.image || '').trim();
  if (image && !/^(https?:\/\/|data:image\/)/i.test(image)) throw httpErr(400, 'Image must be an https link or an uploaded image');
  return {
    name, price: Math.round(price), description: String(b.description || '').slice(0, 4000),
    category: String(b.category || 'Software').trim().slice(0, 40) || 'Software', image, deliveryUrl,
    file: String(b.file || '').trim() ? path.basename(String(b.file).trim()) : '',
    version: String(b.version || '').trim().slice(0, 30),
    maxActivations: Math.max(1, Math.min(50, parseInt(b.maxActivations, 10) || 2)),
    active: b.active !== false
  };
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  let r;

  if (m === 'GET' && p === '/api/config') {
    return send(res, 200, { brand: BRAND, heroVideo: HERO_VIDEO_URL, paymentMode: PAYMENT_MODE, bkashNumber: BKASH_NUMBER, bkashType: BKASH_TYPE });
  }
  if (m === 'GET' && p === '/api/products') {
    return send(res, 200, db.products.filter(x => x.active).sort((a, b) => b.created - a.created).map(pub));
  }

  /* create an order */
  if (m === 'POST' && p === '/api/orders') {
    if (limited(req, 'order', 20, 3600000)) throw httpErr(429, 'Too many orders. Try again later.');
    const b = await readBody(req, 20000);
    const prod = findProduct(String(b.productId || ''));
    if (!prod || !prod.active) throw httpErr(404, 'That product is not available.');
    const c = b.customer || {};
    const name = String(c.name || '').trim().slice(0, 80), email = String(c.email || '').trim().slice(0, 120), phone = String(c.phone || '').trim().slice(0, 20);
    if (!name) throw httpErr(400, 'Enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw httpErr(400, 'Enter a valid email address.');
    db.seq++;
    const o = { id: 'NV-' + db.seq, token: crypto.randomBytes(16).toString('hex'), productId: prod.id, productName: prod.name, amount: prod.price, customer: { name, email, phone }, status: 'pending_payment', payment: null, licenseKeys: [], created: Date.now() };
    db.orders.unshift(o);
    if (o.amount === 0) fulfill(o, { method: 'free' }); else save();
    return send(res, 201, { id: o.id, token: o.token, amount: o.amount, status: o.status });
  }

  /* order status (buyer) */
  if ((r = p.match(/^\/api\/orders\/([\w-]+)$/)) && m === 'GET') {
    if (limited(req, 'orderget', 120, 600000)) throw httpErr(429, 'Too many requests.');
    const o = findOrder(r[1]);
    if (!o || !orderAccess(o, url.searchParams.get('token'), url.searchParams.get('trx'))) throw httpErr(404, 'Order not found. Check the order number and TrxID.');
    return send(res, 200, orderView(o));
  }

  /* manual bKash: buyer submits sender number + TrxID, admin approves */
  if ((r = p.match(/^\/api\/orders\/([\w-]+)\/manual-payment$/)) && m === 'POST') {
    if (limited(req, 'manual', 20, 3600000)) throw httpErr(429, 'Too many attempts. Try again later.');
    const b = await readBody(req, 5000);
    const o = findOrder(r[1]);
    if (!o || !safeEq(String(b.token || ''), o.token)) throw httpErr(404, 'Order not found.');
    if (PAYMENT_MODE !== 'manual') throw httpErr(400, 'Manual payment is turned off.');
    if (o.status !== 'pending_payment') throw httpErr(400, 'This order is already ' + o.status.replace('_', ' ') + '.');
    const from = String(b.from || '').replace(/[\s-]/g, ''), trx = String(b.trx || '').trim().toUpperCase();
    if (!/^01\d{9}$/.test(from)) throw httpErr(400, 'Enter the 11 digit bKash number you paid from.');
    if (!/^[A-Z0-9]{8,12}$/.test(trx)) throw httpErr(400, 'Enter the TrxID from your bKash SMS (8 to 12 letters and numbers).');
    if (db.orders.some(x => x.id !== o.id && x.payment && x.payment.trx === trx)) throw httpErr(400, 'That TrxID was already used on another order.');
    o.payment = { method: 'bkash-manual', from, trx, submitted: Date.now() };
    o.status = 'awaiting_review';
    save();
    return send(res, 200, orderView(o));
  }

  /* bKash API: start payment */
  if ((r = p.match(/^\/api\/orders\/([\w-]+)\/bkash-create$/)) && m === 'POST') {
    if (PAYMENT_MODE !== 'bkash') throw httpErr(400, 'bKash checkout is not turned on.');
    if (limited(req, 'bkcreate', 20, 3600000)) throw httpErr(429, 'Too many attempts. Try again later.');
    const b = await readBody(req, 2000);
    const o = findOrder(r[1]);
    if (!o || !safeEq(String(b.token || ''), o.token)) throw httpErr(404, 'Order not found.');
    if (o.status !== 'pending_payment') throw httpErr(400, 'This order is already ' + o.status.replace('_', ' ') + '.');
    const j = await bkCall('/tokenized/checkout/create', { mode: '0011', payerReference: o.id, callbackURL: BASE_URL + '/api/bkash/callback', amount: o.amount.toFixed(2), currency: 'BDT', intent: 'sale', merchantInvoiceNumber: o.id });
    if (j.statusCode !== '0000' || !j.bkashURL) throw httpErr(502, 'bKash could not start the payment: ' + (j.statusMessage || 'unknown error'));
    o.payment = { method: 'bkash', paymentID: j.paymentID, started: Date.now() };
    save();
    return send(res, 200, { bkashURL: j.bkashURL });
  }

  /* bKash API: callback after the buyer pays */
  if (m === 'GET' && p === '/api/bkash/callback') {
    const paymentID = url.searchParams.get('paymentID') || '', status = url.searchParams.get('status') || '';
    const o = db.orders.find(x => x.payment && x.payment.paymentID && x.payment.paymentID === paymentID);
    if (!o) { res.writeHead(302, { Location: '/order.html' }); return res.end(); }
    const back = '/order.html?id=' + encodeURIComponent(o.id) + '&token=' + o.token;
    if (o.status === 'pending_payment') {
      if (status !== 'success') { o.status = 'failed'; o.note = status === 'cancel' ? 'Payment was cancelled.' : 'Payment failed.'; save(); }
      else {
        const j = await bkCall('/tokenized/checkout/execute', { paymentID });
        if (j.statusCode === '0000' && j.transactionStatus === 'Completed' && Math.abs(Number(j.amount) - o.amount) < 0.01) fulfill(o, { trx: String(j.trxID || '').toUpperCase(), paidAt: Date.now() });
        else { o.status = 'failed'; o.note = 'bKash did not confirm the payment: ' + (j.statusMessage || 'unknown'); save(); }
      }
    }
    res.writeHead(302, { Location: back });
    return res.end();
  }

  /* license: info (download page) and verify (for your app) */
  if (m === 'GET' && p === '/api/license/info') {
    if (limited(req, 'lic', 60, 600000)) throw httpErr(429, 'Too many attempts. Try again later.');
    const l = db.licenses.find(x => x.key === normKey(url.searchParams.get('key')));
    const o = l && findOrder(l.orderId), prod = l && findProduct(l.productId);
    if (!l || !o || o.status !== 'paid' || l.status !== 'active' || !prod) throw httpErr(404, 'This license key is not valid.');
    return send(res, 200, { productName: prod.name, version: prod.version });
  }
  if (m === 'POST' && p === '/api/license/verify') {
    if (limited(req, 'lic', 60, 600000)) throw httpErr(429, 'Too many attempts. Try again later.');
    const b = await readBody(req, 2000);
    const l = db.licenses.find(x => x.key === normKey(b.key));
    const o = l && findOrder(l.orderId), prod = l && findProduct(l.productId);
    if (!l || !o || o.status !== 'paid' || !prod) return send(res, 200, { valid: false, reason: 'unknown_key' });
    if (l.status !== 'active') return send(res, 200, { valid: false, reason: 'revoked' });
    const machine = String(b.machineId || '').slice(0, 100);
    if (machine && !l.activations.includes(machine)) {
      if (l.activations.length >= prod.maxActivations) return send(res, 200, { valid: false, reason: 'activation_limit' });
      l.activations.push(machine); save();
    }
    return send(res, 200, { valid: true, product: prod.name, version: prod.version, activations: l.activations.length, maxActivations: prod.maxActivations });
  }
  if (m === 'GET' && p === '/api/download') {
    if (limited(req, 'dl', 20, 600000)) throw httpErr(429, 'Too many downloads. Try again later.');
    const l = db.licenses.find(x => x.key === normKey(url.searchParams.get('key')));
    const o = l && findOrder(l.orderId), prod = l && findProduct(l.productId);
    if (!l || !o || o.status !== 'paid' || l.status !== 'active' || !prod) throw httpErr(403, 'This license key is not valid.');
    return sendDownload(res, prod);
  }

  /* ---------- admin ---------- */
  if (m === 'POST' && p === '/api/admin/login') {
    if (limited(req, 'login', 10, 900000)) throw httpErr(429, 'Too many attempts. Try again in a few minutes.');
    if (!ADMIN_PASSWORD) throw httpErr(503, 'Admin is disabled. Set the ADMIN_PASSWORD environment variable on the server.');
    const b = await readBody(req, 2000);
    if (!safeEq(String(b.password || ''), ADMIN_PASSWORD)) throw httpErr(401, 'Wrong password.');
    return send(res, 200, { token: sign({ exp: Date.now() + 12 * 3600000 }) });
  }
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) throw httpErr(401, 'Please sign in again.');

    if (m === 'GET' && p === '/api/admin/products') return send(res, 200, db.products.slice().sort((a, b) => b.created - a.created));
    if (m === 'POST' && p === '/api/admin/products') {
      const np = Object.assign({ id: crypto.randomBytes(5).toString('hex'), created: Date.now() }, cleanProduct(await readBody(req, 3000000)));
      db.products.push(np); save(); return send(res, 201, np);
    }
    if ((r = p.match(/^\/api\/admin\/products\/(\w+)$/))) {
      const prod = findProduct(r[1]); if (!prod) throw httpErr(404, 'Product not found');
      if (m === 'PUT') { Object.assign(prod, cleanProduct(await readBody(req, 3000000))); save(); return send(res, 200, prod); }
      if (m === 'DELETE') { db.products = db.products.filter(x => x.id !== prod.id); save(); return send(res, 200, { ok: true }); }
    }
    if (m === 'GET' && p === '/api/admin/orders') {
      return send(res, 200, db.orders.map(o => Object.assign({}, o, { licenses: db.licenses.filter(l => l.orderId === o.id).map(l => ({ key: l.key, status: l.status, activations: l.activations.length })) })));
    }
    if ((r = p.match(/^\/api\/admin\/orders\/([\w-]+)\/(approve|reject)$/)) && m === 'POST') {
      const o = findOrder(r[1]); if (!o) throw httpErr(404, 'Order not found');
      if (r[2] === 'approve') fulfill(o, { approvedBy: 'admin', approvedAt: Date.now() });
      else if (o.status !== 'paid') { o.status = 'rejected'; o.note = 'We could not find this payment. Contact the seller with your TrxID.'; save(); }
      else throw httpErr(400, 'A paid order cannot be rejected. Revoke its license instead.');
      return send(res, 200, { ok: true });
    }
    if ((r = p.match(/^\/api\/admin\/licenses\/([A-Z0-9-]+)\/(revoke|restore)$/)) && m === 'POST') {
      const l = db.licenses.find(x => x.key === r[1]); if (!l) throw httpErr(404, 'License not found');
      l.status = r[2] === 'revoke' ? 'revoked' : 'active'; save(); return send(res, 200, { ok: true });
    }
    if ((r = p.match(/^\/api\/admin\/orders\/([\w-]+)$/)) && m === 'DELETE') {
      const o = findOrder(r[1]); if (!o) throw httpErr(404, 'Order not found');
      db.orders = db.orders.filter(x => x.id !== o.id); db.licenses = db.licenses.filter(l => l.orderId !== o.id); save(); return send(res, 200, { ok: true });
    }
    if (m === 'GET' && p === '/api/admin/files') {
      return send(res, 200, fs.readdirSync(FILES_DIR).filter(f => !f.startsWith('.')));
    }
    if (m === 'GET' && p === '/api/admin/backup') return send(res, 200, db);
    if (m === 'POST' && p === '/api/admin/restore') {
      const b = await readBody(req, 30000000);
      if (!Array.isArray(b.products) || !Array.isArray(b.orders) || !Array.isArray(b.licenses)) throw httpErr(400, 'That is not a backup file from this store.');
      db = { products: b.products, orders: b.orders, licenses: b.licenses, seq: Number(b.seq) || 1000 }; save(); return send(res, 200, { ok: true });
    }
  }
  throw httpErr(404, 'Not found');
}

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon' };
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const fp = path.resolve(PUBLIC_DIR, '.' + rel);
  if (!fp.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(fp).pipe(res);
}

const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};

http.createServer(async (req, res) => {
  for (const k in SECURITY) res.setHeader(k, SECURITY[k]);
  try {
    const url = new URL(req.url, BASE_URL);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw httpErr(405, 'Method not allowed');
    return serveStatic(req, res, url);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    const code = e.code && Number.isInteger(e.code) ? e.code : 500;
    if (code === 500) console.error(e);
    send(res, code, { error: code === 500 ? 'Something went wrong on the server.' : e.message });
  }
}).listen(PORT, () => {
  console.log(`Store running on ${BASE_URL} (payment mode: ${PAYMENT_MODE})`);
  if (!ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is not set. The admin dashboard is disabled.');
  if (PAYMENT_MODE === 'bkash' && !(BK.user && BK.pass && BK.key && BK.secret)) console.warn('PAYMENT_MODE=bkash but bKash credentials are missing.');
});
