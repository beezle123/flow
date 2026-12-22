'use strict';
/* Flow server: serves the app and stores one shared state file. No dependencies.
   Env: PORT (8080), DATA_DIR (/data or ./data), FLOW_PASSWORD (optional, enables HTTP Basic auth),
        FLOW_USER (default "flow"), BACKUP_DAYS (14). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = +process.env.PORT || 8080;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(ROOT, 'data'));
const DATA_FILE = path.join(DATA_DIR, 'flow.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_DAYS = +process.env.BACKUP_DAYS || 14;
const PASSWORD = process.env.FLOW_PASSWORD || '';
const USER = process.env.FLOW_USER || 'flow';
const MAX_BODY = 10 * 1024 * 1024;

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/js/util.js': ['js/util.js', 'text/javascript; charset=utf-8'],
  '/js/store.js': ['js/store.js', 'text/javascript; charset=utf-8'],
  '/js/sync.js': ['js/sync.js', 'text/javascript; charset=utf-8'],
  '/js/dnd.js': ['js/dnd.js', 'text/javascript; charset=utf-8'],
  '/js/app.js': ['js/app.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png']
};

fs.mkdirSync(BACKUP_DIR, { recursive: true });

let doc = { rev: 0, savedAt: null, state: null };
try {
  doc = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  console.log(`Loaded ${DATA_FILE} (rev ${doc.rev})`);
} catch (e) {
  if (e.code !== 'ENOENT') { console.error(`Cannot read ${DATA_FILE}: ${e.message}`); process.exit(1); }
  console.log(`No data yet; will create ${DATA_FILE}`);
}

function persist() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(doc));
  fs.renameSync(tmp, DATA_FILE);
  // one backup per day, keep the newest BACKUP_DAYS
  const today = new Date().toISOString().slice(0, 10);
  fs.copyFileSync(DATA_FILE, path.join(BACKUP_DIR, `flow-${today}.json`));
  const old = fs.readdirSync(BACKUP_DIR).filter(f => /^flow-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -BACKUP_DAYS);
  for (const f of old) fs.unlinkSync(path.join(BACKUP_DIR, f));
}

function authorized(req) {
  if (!PASSWORD) return true;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const [u, ...rest] = Buffer.from(m[1], 'base64').toString().split(':');
  const a = crypto.createHash('sha256').update(`${u}:${rest.join(':')}`).digest();
  const b = crypto.createHash('sha256').update(`${USER}:${PASSWORD}`).digest();
  return crypto.timingSafeEqual(a, b);
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') return send(res, 200, { ok: true, rev: doc.rev });
  if (!authorized(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Flow", charset="UTF-8"' });
    return res.end('Login required');
  }

  if (url.pathname === '/api/state') {
    if (req.method === 'GET') {
      const have = url.searchParams.get('have');
      if (have !== null && +have === doc.rev) return send(res, 200, { flow: 1, rev: doc.rev, unchanged: true });
      return send(res, 200, { flow: 1, ...doc });
    }
    if (req.method === 'PUT') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { error: 'Invalid JSON body' }); }
      if (!body || typeof body.state !== 'object' || !Array.isArray(body.state.tasks)) return send(res, 400, { error: 'Body must be { baseRev, state: { tasks: [...] } }' });
      if (body.baseRev !== doc.rev) return send(res, 409, { flow: 1, ...doc });
      doc = { rev: doc.rev + 1, savedAt: new Date().toISOString(), state: body.state };
      try { persist(); } catch (e) { console.error('Write failed:', e.message); return send(res, 500, { error: `Could not write ${DATA_FILE}: ${e.message}` }); }
      return send(res, 200, { flow: 1, rev: doc.rev, savedAt: doc.savedAt });
    }
    return send(res, 405, { error: 'Use GET or PUT' });
  }

  const entry = STATIC[url.pathname];
  if (!entry || (req.method !== 'GET' && req.method !== 'HEAD')) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(path.join(ROOT, entry[0]), (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, entry[1]));
});

server.listen(PORT, () => console.log(`Flow on http://0.0.0.0:${PORT}  data: ${DATA_DIR}${PASSWORD ? '  (password on)' : ''}`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
