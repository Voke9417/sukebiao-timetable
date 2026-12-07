/* 素课表 · 离线缓存
   首屏只请求 index.html / styles.css / core.js；
   编辑模块在安装 Service Worker 时于后台预缓存，不参与首屏解析。 */
var CACHE = 'sukebiao-v21';
// 首屏三件套：缺任何一个页面都只会停在「正在准备…」
var CORE = ['./index.html', './styles.css', './core.js'];
var FIRST_PAINT = ['./', './index.html', './styles.css', './core.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './apple-touch-icon-square.png'];
var LAZY = ['./edit.css', './editor.js', './importer.js', './settings.js', './exporter.js', './notes.js', './sync.js'];
var ALL = [];
FIRST_PAINT.concat(LAZY).forEach(function (u) { if (ALL.indexOf(u) < 0) ALL.push(u); });

/* 升级时最容易踩的坑：install 里用 cache.add() 抓文件，请求可能被旧 SW 的
   caches.match 命中、或被 HTTP 缓存应答，把「旧版文件」写进新版缓存；
   而本站静态资源必须带首页种的 Cookie，不带就 403，一旦核心文件抓取失败
   整个 install 就失败、新 SW 永远不接管。

   对策：用带版本号的 URL 强制走网络（旧缓存里没有这个键，不会命中），
   写回时仍用原始 URL 作键；网络失败则从旧缓存取同名文件兜底，
   保证新缓存永远完整、不会出现半残状态。 */
function refresh(c, u) {
  var bust = u + (u.indexOf('?') >= 0 ? '&' : '?') + '__kb=' + CACHE;
  function once() {
    return fetch(bust, { cache: 'reload', credentials: 'same-origin' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('bad response: ' + u);
        return c.put(u, res.clone());
      });
  }
  // 首次安装时 Cookie 刚种下，并发请求偶发 403：重试一次，再回退到旧缓存
  return once().catch(once).catch(function () {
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
          // 核心三件套齐全才允许新版本接管；不齐就保留旧 SW 继续服务
          return Promise.all(CORE.map(function (u) { return c.match(u); }));
        })
        .then(function (rs) {
          for (var i = 0; i < rs.length; i++) if (!rs[i]) throw new Error('core missing');
        });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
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
        // 导航请求写回固定键，避免缓存里堆积各种带参数的 HTML 副本
        caches.open(CACHE).then(function (c) { c.put(isNav ? HTML_KEY : req, copy); });
      }
      return res;
    }).catch(function () { return cached || Response.error(); });
    return cached || network;
  }));
});
