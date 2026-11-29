/* 素课表 · 单端口服务：静态资源 + 多端同步 API（零依赖）
   静态资源可直接由任意静态服务器托管；这个服务只在需要多端同步时启用。
   同步接口只认「同步码的哈希」作为分区键；存的是客户端 AES-GCM 加密后的密文，
   服务端既看不到明文，也不需要账号、数据库或任何密钥。 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.SYNC_DATA_DIR ? path.resolve(process.env.SYNC_DATA_DIR) : path.join(ROOT, '.syncdata');
const MAX_BODY = 512 * 1024;
const KEY_RE = /^[a-f0-9]{64}$/;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

/* 内存是主存储，磁盘是尽力而为的快照。托管环境重启清空磁盘时，
   任一端上线都会把自己的全量副本推回来，数据自动恢复。 */
const store = new Map();
const hits = new Map();

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const f of fs.readdirSync(DATA_DIR)) {
    if (!/^[a-f0-9]{64}\.json$/.test(f)) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
      if (rec && typeof rec.data === 'string') store.set(f.slice(0, 64), rec);
    } catch (e) { /* 坏快照直接跳过 */ }
  }
} catch (e) { /* 只读沙箱也能跑，只是没有落盘 */ }

function persist(k, rec) {
  try { fs.writeFileSync(path.join(DATA_DIR, k + '.json'), JSON.stringify(rec)); } catch (e) { }
}

function json(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function limited(k) {
  const now = Date.now(), win = 1000, max = 30;
  const arr = (hits.get(k) || []).filter(function (t) { return now - t < win; });
  if (arr.length >= max) { hits.set(k, arr); return true; }
  arr.push(now); hits.set(k, arr);
  return false;
}

function staticFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch (e) { return null; }
  if (p === '/' || p === '') p = '/index.html';
  // 目录穿越 / 隐藏文件（含 .syncdata）/ 服务端源码一律不可通过静态路径取到
  const parts = p.split('/').filter(Boolean);
  if (parts.some(function (s) { return s === '..' || s === '.' || s.charAt(0) === '.'; })) return null;
  if (parts[parts.length - 1] === 'server.js' || parts[parts.length - 1] === 'package.json') return null;
  const full = path.resolve(ROOT, '.' + p);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return null;
  try { if (!fs.statSync(full).isFile()) return null; } catch (e) { return null; }
  return full;
}

function serveStatic(req, res, full) {
  fs.readFile(full, function (err, buf) {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(buf);
  });
}

function readBody(req, cb) {
  let size = 0; const chunks = [];
  req.on('data', function (c) {
    size += c.length;
    if (size > MAX_BODY) { req.destroy(); return; }
    chunks.push(c);
  });
  req.on('end', function () { cb(null, Buffer.concat(chunks).toString('utf8')); });
  req.on('error', function (e) { cb(e); });
}

const server = http.createServer(function (req, res) {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (e) { res.writeHead(400); res.end(); return; }

  if (u.pathname === '/api/sync') {
    const k = (u.searchParams.get('k') || '').toLowerCase();
    if (!KEY_RE.test(k)) { json(res, 400, { error: 'bad key' }); return; }
    if (limited(k)) { json(res, 429, { error: 'too many requests' }); return; }
    if (req.method === 'GET') {
      const rec = store.get(k);
      json(res, 200, rec ? { data: rec.data, updatedAt: rec.updatedAt } : { data: null });
      return;
    }
    if (req.method === 'PUT') {
      readBody(req, function (err, text) {
        if (err) { json(res, 400, { error: 'bad body' }); return; }
        let o;
        try { o = JSON.parse(text); } catch (e) { json(res, 400, { error: 'bad json' }); return; }
        if (!o || typeof o.data !== 'string' || o.data.length > MAX_BODY) { json(res, 400, { error: 'bad payload' }); return; }
        const rec = { data: o.data, updatedAt: Number(o.updatedAt) || Date.now() };
        store.set(k, rec);
        persist(k, rec);
        json(res, 200, { ok: true, updatedAt: rec.updatedAt });
      });
      return;
    }
    json(res, 405, { error: 'method not allowed' });
    return;
  }

  if (u.pathname === '/api/health') { json(res, 200, { ok: true, spaces: store.size }); return; }

  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  const full = staticFile(u.pathname);
  if (!full) { res.writeHead(404); res.end('not found'); return; }
  serveStatic(req, res, full);
});

server.listen(PORT, '0.0.0.0', function () { console.log('sukebiao listening on ' + PORT); });
