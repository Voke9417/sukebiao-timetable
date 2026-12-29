/* 素课表 · 多端同步（按需加载，不进首屏）
   - 同步码派生密钥，整包 AES-GCM 加密后上传；服务端只存密文，看不到课程和便签内容
   - 本地优先：断网照常用，联网后自动补推；同步失败绝不影响本地数据
   - 合并按 id + updatedAt 取较新者；删除写墓碑，避免另一端把删掉的条目推回来
   - 只同步课程内容与结构性设置（学期起始 / 周数 / 节次），主题、列宽等显示偏好各端自己保留
*/
(function () {
  'use strict';
  var KB = null, CFG_KEY = 'sukebiao.sync.v1';
  var cfg = { code: '', enabled: false, lastAt: 0 };
  var timer = null, busy = false, merging = false, pending = false;
  var statusText = '未启用', lastErr = '', enc = new TextEncoder(), dec = new TextDecoder();
  var STRUCT = ['start', 'weeks', 'periods', 'periodsTag'];

  function loadCfg() {
    try { var o = JSON.parse(localStorage.getItem(CFG_KEY)); if (o && typeof o === 'object') cfg = Object.assign(cfg, o); }
    catch (e) { }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { } }
  function init(kb) {
    KB = kb; loadCfg();
    statusText = cfg.enabled ? '等待同步' : '未启用';
    if (cfg.enabled && cfg.code) setTimeout(function () { syncNow(false); }, 600);
    // 移动端切后台/锁屏前把待推送的改动立刻发出，别等 1.2 秒防抖（常被系统掐掉）
    function flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (cfg.enabled && cfg.code) syncNow(false);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { flush(); return; }
      if (cfg.enabled && (pending || Date.now() - (cfg.lastAt || 0) > 15000)) syncNow(false);
    });
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', function () { if (cfg.enabled) syncNow(false); });
    // 两端都开着、都停在前台时也要能看到对方的改动：每 30 秒轻量拉一次，
    // 页面在后台不跑；刚同步过就跳过，不制造无谓请求
    setInterval(function () {
      if (document.hidden || !cfg.enabled || !cfg.code || busy) return;
      if (Date.now() - (cfg.lastAt || 0) < 25000) return;
      syncNow(false);
    }, 30000);
  }
  function setStatus(t) {
    statusText = t;
    var el = document.getElementById('syncStatus');
    if (el) el.textContent = t + (cfg.lastAt ? ' · 上次 ' + new Date(cfg.lastAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '');
  }

  function hex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }
  function b64(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(s) {
    var bin = atob(s), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function derive(code) {
    return Promise.all([
      crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']),
      crypto.subtle.digest('SHA-256', enc.encode(code + '|sukebiao-partition-v1'))
    ]).then(function (r) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: enc.encode('sukebiao.sync.v1'), iterations: 60000, hash: 'SHA-256' },
        r[0], { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
      ).then(function (key) { var k = hex(r[1]); return { key: key, k: k, fp: k.slice(0, 6) }; });
    });
  }
  function seal(d, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, d.key, enc.encode(JSON.stringify(obj)))
      .then(function (buf) { return b64(iv) + '.' + b64(buf); });
  }
  function unseal(d, text) {
    var p = String(text).split('.');
    if (p.length !== 2) return Promise.reject(new Error('密文格式不对'));
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p[0]) }, d.key, unb64(p[1]))
      .then(function (buf) { return JSON.parse(dec.decode(buf)); });
  }

  function mergeTombs(a, b) {
    var m = {};
    [].concat(a || [], b || []).forEach(function (t) {
      if (!t || !t.id) return;
      var id = String(t.id), at = Number(t.deletedAt) || 0;
      if (!m[id] || at > m[id]) m[id] = at;
    });
    return Object.keys(m).map(function (id) { return { id: id, deletedAt: m[id] }; });
  }
  function applyTombs(list, tombs) {
    var dead = {};
    (tombs || []).forEach(function (t) { if (t && t.id) dead[String(t.id)] = Number(t.deletedAt) || 0; });
    return list.filter(function (x) {
      var d = dead[String(x.id)];
      return d === undefined || (Number(x.updatedAt) || 0) > d;
    });
  }
  // 云端先放、本地后放；时间戳相同保留云端，保证「先上传的那一端」是首次基准
  function mergeList(cloud, local, tombs) {
    var map = {}, order = [];
    [].concat(cloud || [], local || []).forEach(function (x) {
      if (!x || x.id == null) return;
      var id = String(x.id), prev = map[id];
      if (!prev) { map[id] = x; order.push(id); return; }
      if ((Number(x.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) map[id] = x;
    });
    return applyTombs(order.map(function (id) { return map[id]; }), tombs);
  }
  function normalizeNote(n) {
    if (!n.kind) n.kind = 'event';
    if (typeof n.done !== 'boolean') n.done = false;
    if (!n.date) n.date = '';
    if (!Number(n.updatedAt)) n.updatedAt = 0;
    return n;
  }
  function normalizeTerm(t) {
    if (!t.name) t.name = '学期';
    if (!t.start) t.start = KB.state.settings.start;
    if (!Number(t.weeks)) t.weeks = 20;
    return t;
  }
  function applyRemote(remote) {
    merging = true;
    try {
      var st = KB.state, myId = st.termId, theirId = remote.termId || myId;
      function pack(list, notes, tombs) { return { courses: list || [], notes: notes || [], tombstones: tombs || [] }; }
      // 各端活跃数据先折算成该学期的归档，再按学期 id 逐项合并，
      // 这样两端即使停在不同学期，课程也不会混到同一个学期里
      var arch = {};
      Object.keys(st.termArchive || {}).forEach(function (id) { arch[id] = st.termArchive[id]; });
      arch[myId] = pack(st.courses, st.notes, st.tombstones);
      var rArch = Object.assign({}, remote.termArchive || {});
      rArch[theirId] = pack(remote.courses, remote.notes, remote.tombstones);
      Object.keys(rArch).forEach(function (id) {
        var x = arch[id], y = rArch[id];
        if (!y || typeof y !== 'object') return;
        if (!x) { arch[id] = y; return; }
        var t = mergeTombs(y.tombstones, x.tombstones);
        arch[id] = {
          courses: mergeList(y.courses, x.courses, t),
          notes: mergeList(y.notes, x.notes, t).map(normalizeNote),
          tombstones: t
        };
      });
      var ts = mergeList(remote.terms || [], st.terms || []).map(normalizeTerm);
      if (ts.length) st.terms = ts;
      st.termArchive = arch;
      var mine = arch[myId] || pack([], [], []);
      st.courses = mine.courses; st.notes = mine.notes; st.tombstones = mine.tombstones;
      // 结构性设置只在两端处于同一学期时跟随云端，显示偏好始终本端保留
      if (remote.settings && theirId === myId) {
        STRUCT.forEach(function (k) { if (remote.settings[k] !== undefined) st.settings[k] = remote.settings[k]; });
      }
      var cur = st.terms.filter(function (t) { return t.id === myId; })[0];
      if (cur) { st.settings.start = cur.start; st.settings.weeks = cur.weeks; }
      st.termsAt = Math.max(Number(remote.termsAt) || 0, Number(st.termsAt) || 0);
      KB.save(); KB.renderAll();
    } finally { merging = false; }
  }
  function payload() {
    var st = KB.state, s = {};
    STRUCT.forEach(function (k) { s[k] = st.settings[k]; });
    return { v: 2, at: Date.now(), settings: s, termId: st.termId,
      courses: st.courses || [], notes: st.notes || [], tombstones: st.tombstones || [],
      terms: st.terms || [], termArchive: st.termArchive || {}, termsAt: st.termsAt || 0 };
  }

  function syncNow(force) { return attemptSync(force, 0); }
  function attemptSync(force, attempt) {
    if (!cfg.enabled || !cfg.code || busy) return Promise.resolve(false);
    if (navigator.onLine === false) { pending = true; setStatus('离线 · 待同步'); return Promise.resolve(false); }
    busy = true; setStatus('同步中…');
    // 本次同步已包含最新本地数据，取消待触发的防抖推送，
    // 否则它会把「拉取之前的旧快照」再推一次，盖掉另一端刚同步过来的改动
    clearTimeout(timer); timer = null;
    var d;
    return derive(cfg.code).then(function (x) { d = x; return fetch('/api/sync?k=' + d.k, { cache: 'no-store', credentials: 'same-origin' }); })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (res) { return res && res.data ? unseal(d, res.data) : null; })
      .then(function (remote) {
        if (remote) applyRemote(remote);
        return seal(d, payload()).then(function (data) {
          return fetch('/api/sync?k=' + d.k, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: data, updatedAt: Date.now() }),
            credentials: 'same-origin', keepalive: true
          }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
        });
      })
      .then(function () {
        busy = false; pending = false; cfg.lastAt = Date.now();
        if (d && d.fp) cfg.fp = d.fp;
        saveCfg();
        setStatus('已同步 · 刚刚');
        if (force) KB.toast('同步完成');
        return true;
      })
      .catch(function (e) {
        busy = false; pending = true; merging = false;
        lastErr = String((e && e.message) || e);
        // 两端恰好同时同步撞上服务端限流、或托管短暂 5xx 时，退避重试，不打扰用户
        if (/(429|HTTP 5\d\d)/.test(lastErr) && attempt < 2) {
          setStatus('稍等，正在重试…');
          return new Promise(function (r) { setTimeout(r, 700 * (attempt + 1)); })
            .then(function () { return attemptSync(force, attempt + 1); });
        }
        setStatus('同步失败（' + lastErr.slice(0, 40) + '）· 联网后自动重试');
        if (force) KB.toast('同步失败：' + lastErr);
        return false;
      });
  }
  // core.js 的 save() 会调这里；本地每次改动延迟 2 秒推一次
  function onLocalSave() {
    if (merging || !cfg.enabled || !cfg.code) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(function () { timer = null; syncNow(false); }, 1200);
  }
  function enable(code) {
    code = String(code || '').trim();
    if (code.length < 4) { KB.toast('同步码至少 4 位'); return; }
    cfg.code = code; cfg.enabled = true; cfg.fp = ''; saveCfg();
    setStatus('正在首次同步…');
    KB.toast('已启用，正在同步');
    return syncNow(true);
  }
  function disable() {
    cfg.enabled = false; cfg.code = ''; cfg.fp = ''; pending = false;
    clearTimeout(timer); saveCfg(); setStatus('未启用');
    KB.toast('已停用同步，本机数据保持不变');
    render();
  }
  function render(host) {
    var el = typeof host === 'string' ? document.getElementById(host) : host;
    if (!el) return;
    el.innerHTML = '<div class="card"><h3>多端同步</h3>' +
      '<p class="tip">手机和桌面填同一个同步码，课程与便签就会自动一致。数据用同步码加密后才上传，服务端只存密文；断网照常用，联网后自动补推。</p>' +
      '<label class="field"><span>同步码</span><input type="password" id="syncCode" placeholder="自己设一个，两端填一样的" maxlength="64" autocomplete="off"></label>' +
      '<div class="row-actions wrap" style="margin-top:0">' +
      '<button type="button" class="btn btn-primary" id="syncEnable">启用</button>' +
      '<button type="button" class="btn btn-ghost" id="syncNow">立即同步</button>' +
      '<button type="button" class="btn btn-danger" id="syncDisable">停用</button></div>' +
      '<p class="tip" id="syncStatus">' + KB.esc(statusText) + '</p>' +
      '<p class="tip" id="syncSpace">' + (cfg.fp
        ? '当前空间指纹 ' + KB.esc(cfg.fp) + ' · 两端的指纹一致才说明填的是同一个码'
        : '启用后会显示空间指纹，可用来核对两端填的码是否一致') + '</p>' +
      '<p class="tip">同步码只保存在这台设备。丢了取不回那份数据；知道码的人可以覆盖写入，请自己记好。</p></div>';
    var input = document.getElementById('syncCode');
    if (input) input.value = cfg.code || '';
    var b1 = document.getElementById('syncEnable');
    if (b1) b1.onclick = function () { enable(input ? input.value : ''); };
    var b2 = document.getElementById('syncNow');
    if (b2) b2.onclick = function () { if (!cfg.enabled) { KB.toast('先启用同步'); return; } syncNow(true); };
    var b3 = document.getElementById('syncDisable');
    if (b3) b3.onclick = disable;
    setStatus(statusText);
  }

  window.KBSync = { init: init, render: render, enable: enable, disable: disable,
    syncNow: syncNow, onLocalSave: onLocalSave, status: function () { return statusText; } };
})();
