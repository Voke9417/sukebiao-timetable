/* 素课表 · 离线缓存
   首屏只请求 index.html / styles.css / core.js；
   编辑模块在安装 Service Worker 时于后台预缓存，不参与首屏解析。 */
var CACHE = 'sukebiao-v23';
var VER = CACHE.replace('sukebiao-', '');
// 首屏三件套：缺任何一个页面都只会停在「正在准备…」
var CORE = ['./index.html', './styles.css', './core.js'];
var FIRST_PAINT = ['./', './index.html', './styles.css', './core.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './apple-touch-icon-square.png'];
var LAZY = ['./edit.css', './editor.js', './importer.js', './settings.js', './exporter.js', './notes.js', './sync.js'];
var ALL = [];
FIRST_PAINT.concat(LAZY).forEach(function (u) { if (ALL.indexOf(u) < 0) ALL.push(u); });

/* 升级时最容易踩的坑：install 里抓文件，请求可能被旧 SW 的 caches.match 命中、
   或被 HTTP 缓存应答，把「旧版文件」写进新版缓存；尤其 core.js 混入旧版时，
   新功能（settings.js 等）已经生效，但页脚版本号仍显示旧版，而且缓存名已改新，
   浏览器从此不再检查更新，形成「假升级」。

   对策：
   1. 用带版本号的 URL 强制走网络，写回时仍用原始 URL 作键；
   2. core.js 必须校验 APP_VERSION 与 CACHE 尾号一致，绝不回退旧缓存——
      抓不到就 install 失败、保留旧 SW，下次联网重试；
   3. 其它辅助文件偶发失败可回退旧缓存兜底，避免半残状态。 */
function checkCore(res) {
  return res.clone().text().then(function (t) {
    if (t.indexOf("APP_VERSION = '" + VER + "'") < 0) throw new Error('stale core.js');
    return res;
  });
}
function refresh(c, u) {
  var bust = u + (u.indexOf('?') >= 0 ? '&' : '?') + '__kb=' + CACHE;
  function once() {
    return fetch(bust, { cache: 'reload', credentials: 'same-origin' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('bad response: ' + u);
        return u === './core.js' ? checkCore(res) : res;
      })
      .then(function (res) { return c.put(u, res.clone()); });
  }
  return once().catch(once).catch(function () {
    if (u === './core.js') throw new Error('fresh core.js required');
    return caches.match(u).then(function (old) {
      if (old) return c.put(u, old);
    });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(ALL.map(function (u) { return refresh(c, u); }))
        .then(function () {
          // 核心三件套齐全 + core.js 版本匹配，才允许新版本接管
          return Promise.all(CORE.map(function (u) { return c.match(u); }));
        })
        .then(function (rs) {
          for (var i = 0; i < rs.length; i++) if (!rs[i]) throw new Error('core missing');
          return checkCore(rs[2]);
        });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.match('./core.js').then(function (r) {
        if (!r) throw new Error('core missing');
        return checkCore(r);
      });
    }).then(function () {
      return caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
      });
    }).catch(function () {
      // 缓存被旧 core.js 污染过：全部清掉并注销，下次打开重新干净安装
      return caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).then(function () { return self.registration.unregister(); });
    }).then(function () { return self.clients.claim(); })
  );
});

// 分享链接是 /?sharecode=xxx，而预缓存的 index.html 不带参数。
// 导航请求统一读写同一个 HTML 缓存键：既不受链接参数影响，也保证二次开屏零网络、断网可用。
var HTML_KEY = new URL('index.html', self.registration.scope).href;

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  // 同步接口必须直连网络：cache-first 会把旧快照当成最新数据，导致两端永远同步不上
  if (url.pathname.indexOf('/api/') === 0) return;
  var isNav = req.mode === 'navigate';
  var lookup = isNav ? caches.match(HTML_KEY) : caches.match(req);

  e.respondWith(lookup.then(function (cached) {
    // 后台写回也强制走网络，避免启发式 HTTP 缓存把旧文件又写回新缓存
    var network = fetch(req, { cache: 'reload' }).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        // 只把版本匹配的 core.js 写回缓存，避免后台刷新把旧版重新塞进新版缓存
        var ready = url.pathname === '/core.js' ? checkCore(res) : Promise.resolve();
        ready.then(function () {
          // 导航请求写回固定键，避免缓存里堆积各种带参数的 HTML 副本
          return caches.open(CACHE).then(function (c) { c.put(isNav ? HTML_KEY : req, copy); });
        }).catch(function () { });
      }
      return res;
    }).catch(function () { return cached || Response.error(); });
    return cached || network;
  }));
});
