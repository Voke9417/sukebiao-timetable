/* 素课表 · 只读查阅内核（首屏唯一加载的 JS） */
(function () {
  'use strict';

  /* 应用版本：显示在编辑页底部，必须与 sw.js 的 CACHE 尾号一致（由 bump_version.py 同步） */
  var APP_VERSION = 'v23';
  var KEY = 'sukebiao.state.v1';
  var IMG_KEY = 'sukebiao.overlay.v1';
  var DAY_NAMES = ['一', '二', '三', '四', '五', '六', '日'];
  /* 按用户课表截图录入的 12 小节时段 */
  var DEFAULT_PERIODS = [
    ['08:00', '08:45'], ['08:50', '09:35'], ['09:55', '10:40'], ['10:45', '11:30'], ['11:35', '12:20'],
    ['14:00', '14:45'], ['14:50', '15:35'], ['15:55', '16:40'], ['16:45', '17:30'],
    ['18:30', '19:15'], ['19:25', '20:10'], ['20:20', '21:05']
  ];
  var PERIODS_TAG = 'photo-2026-11-09';
  function defaultPeriods() { return DEFAULT_PERIODS.map(function (p) { return { start: p[0], end: p[1] }; }); }
  function inferTermName(startISO) {
    var d = parseISO(startISO), y = d.getFullYear(), m = d.getMonth() + 1;
    return y + (m >= 7 ? ' 秋季学期' : m <= 3 ? ' 春季学期' : ' 学期');
  }
  var MODULES = { editor: 'KBEditor', importer: 'KBImporter', settings: 'KBSettings', exporter: 'KBExporter', notes: 'KBNotes', sync: 'KBSync' };
  var THEME_COLORS = { warm: '#F4F3EF', cool: '#F0F3F5', sage: '#F0F3EE', clay: '#F5F1ED', mist: '#F2F1F5', night: '#1D2122' };

  function defaults() {
    var m = mondayOf(new Date());
    m.setDate(m.getDate() - 9 * 7);
    var start = iso(m), tid = 't' + Date.now().toString(36);
    return {
      settings: {
        start: start, weeks: 20, weekend: true, theme: 'warm', showOffWeek: true, showEndTime: true,
        periodsTag: PERIODS_TAG, periods: defaultPeriods()
      },
      courses: [],
      notes: [],
      tombstones: [],
      terms: [{ id: tid, name: inferTermName(start), start: start, weeks: 20, createdAt: Date.now(), updatedAt: 0 }],
      termId: tid,
      termArchive: {},
      termsAt: 0,
      ui: { view: 'day', offset: 0, selectedDate: iso(new Date()), gridWide: false }
    };
  }

  var periodsJustMigrated = false;
  var S = load();
  var gridWide = !!(S.ui && S.ui.gridWide);
  var TIME_W = 46, WIDE_COL_W = 108;
  var overlay = loadOverlay();
  var alignMode = false;
  var loading = {};
  var slotCourses = {};
  var cssLoaded = false;
  var toastTimer = null;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 存储 ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var o = JSON.parse(raw), d = defaults();
      if (!o.settings) o.settings = d.settings;
      if (!Array.isArray(o.settings.periods) || !o.settings.periods.length) o.settings.periods = defaultPeriods();
      // 老数据一次性迁移到截图中的时段；之后用户在设置里自定义的值不再被覆盖
      if (o.settings.periodsTag !== PERIODS_TAG) {
        o.settings.periods = defaultPeriods();
        o.settings.periodsTag = PERIODS_TAG;
        periodsJustMigrated = true;
      }
      if (!Array.isArray(o.courses)) o.courses = [];
      // 同步用的时间戳：老数据统一为 0，保证首次同步以「先上传的那一端」为准
      o.courses.forEach(function (c) { if (!Number(c.updatedAt)) c.updatedAt = 0; });
      if (!Array.isArray(o.tombstones)) o.tombstones = [];
      if (!Array.isArray(o.notes)) o.notes = [];
      // 便利贴三类：event 有具体日期/时间段、deadline 有截止日、someday 无时间限制。
      // 旧数据没有 kind 一律视为 event，保证原周表/今日页行为不变。
      o.notes = o.notes.map(function (n) {
        if (!n || typeof n !== 'object') return null;
        if (!n.kind) n.kind = 'event';
        if (typeof n.done !== 'boolean') n.done = false;
        if (!Number(n.createdAt)) n.createdAt = Date.now();
        if (!Number(n.updatedAt)) n.updatedAt = n.createdAt;
        if (!n.date) n.date = '';
        return n;
      }).filter(Boolean);
      // 多学期：老数据自动成为第一个学期，当前课程/便签原样保留，不丢数据
      if (!Array.isArray(o.terms) || !o.terms.length) {
        var s0 = o.settings.start || d.settings.start;
        var tid0 = 't' + Date.now().toString(36);
        o.terms = [{ id: tid0, name: inferTermName(s0), start: s0,
          weeks: Number(o.settings.weeks) || 20, createdAt: Date.now(), updatedAt: 0 }];
        o.termId = tid0; o.termArchive = {}; o.termsAt = 0;
      }
      if (!o.termId || !o.terms.some(function (t) { return t && t.id === o.termId; })) o.termId = o.terms[0].id;
      if (!o.termArchive || typeof o.termArchive !== 'object') o.termArchive = {};
      if (!Number(o.termsAt)) o.termsAt = 0;
      if (!o.ui) o.ui = d.ui;
      if (typeof o.settings.weekend !== 'boolean') o.settings.weekend = true;
      if (typeof o.settings.showOffWeek !== 'boolean') o.settings.showOffWeek = true;
      if (typeof o.settings.showEndTime !== 'boolean') o.settings.showEndTime = true;
      if (!THEME_COLORS[o.settings.theme]) o.settings.theme = 'warm';
      return o;
    } catch (e) { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('本地空间不足，改动可能未保存'); }
    // 同步模块按需加载；未启用时这个钩子直接不存在，查阅首屏零开销
    try { if (window.KBSync && window.KBSync.onLocalSave) window.KBSync.onLocalSave(); } catch (e) { }
  }
  /* 删除不真删：写墓碑，否则另一端会把删掉的东西重新推回来 */
  function markDeleted(id) {
    if (!id) return;
    if (!Array.isArray(S.tombstones)) S.tombstones = [];
    S.tombstones = S.tombstones.filter(function (t) { return t.id !== id; });
    S.tombstones.push({ id: String(id), deletedAt: Date.now() });
    if (S.tombstones.length > 800) S.tombstones = S.tombstones.slice(-800);
  }
  /* ---------- 多学期：当前学期仍用顶层字段，其他学期按 id 归档 ---------- */
  function currentTerm() {
    var ts = S.terms || [];
    for (var i = 0; i < ts.length; i++) if (ts[i].id === S.termId) return ts[i];
    return ts[0] || null;
  }
  function termOf(id) {
    return (S.terms || []).filter(function (t) { return t && t.id === id; })[0] || null;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o == null ? [] : o)); }
  function syncTermMeta() {
    var t = currentTerm(); if (!t) return;
    t.start = S.settings.start; t.weeks = Number(S.settings.weeks) || 20;
  }
  function archiveCurrent() {
    syncTermMeta();
    if (!S.termArchive || typeof S.termArchive !== 'object') S.termArchive = {};
    S.termArchive[S.termId] = {
      courses: clone(S.courses), notes: clone(S.notes), tombstones: clone(S.tombstones)
    };
  }
  function switchTerm(id, quiet) {
    var t = termOf(id); if (!t) return false;
    if (id !== S.termId) {
      archiveCurrent();
      var a = (S.termArchive || {})[id] || {};
      S.courses = clone(a.courses); S.notes = clone(a.notes); S.tombstones = clone(a.tombstones);
      S.settings.start = t.start; S.settings.weeks = Number(t.weeks) || 20;
      S.termId = id;
      S.ui.offset = 0; S.ui.selectedDate = iso(new Date());
      S.termsAt = Date.now();
      save(); renderAll();
      if (!quiet) toast('已切换到 ' + t.name);
    } else { syncTermMeta(); save(); renderAll(); }
    return true;
  }
  function createTerm(opt) {
    opt = opt || {};
    var name = String(opt.name || '').trim() || '新学期';
    var start = opt.start || iso(mondayOf(new Date()));
    var weeks = Math.max(1, Math.min(30, Number(opt.weeks) || 20));
    // 复制课程要换新 id，避免跨学期同 id 与同步墓碑互相误伤
    var copied = opt.copyCourses ? (S.courses || []).map(function (c) {
      return Object.assign(clone(c), { id: uid(), updatedAt: Date.now() });
    }) : [];
    archiveCurrent();
    var id = uid(), now = Date.now();
    var t = { id: id, name: name, start: start, weeks: weeks, createdAt: now, updatedAt: now };
    S.terms.push(t);
    S.termArchive[id] = { courses: copied, notes: [], tombstones: [] };
    S.termId = id;
    S.settings.start = start; S.settings.weeks = weeks;
    S.courses = clone(copied); S.notes = []; S.tombstones = [];
    S.ui.offset = 0; S.ui.selectedDate = iso(new Date());
    S.termsAt = now;
    save(); renderAll();
    toast('已创建并切换到 ' + name);
    return t;
  }
  function renameTerm(id, name) {
    var t = termOf(id); name = String(name || '').trim();
    if (!t || !name) return false;
    t.name = name; t.updatedAt = Date.now(); S.termsAt = Date.now();
    save(); renderHeader(); return true;
  }
  function updateTermMeta(id, start, weeks) {
    var t = termOf(id); if (!t) return false;
    t.start = start; t.weeks = Math.max(1, Math.min(30, Number(weeks) || 20));
    t.updatedAt = Date.now(); S.termsAt = Date.now();
    if (id === S.termId) { S.settings.start = t.start; S.settings.weeks = t.weeks; }
    save(); renderAll(); return true;
  }
  function deleteTerm(id) {
    if ((S.terms || []).length <= 1) { toast('至少保留一个学期'); return false; }
    var t = termOf(id); if (!t) return false;
    var wasCurrent = (id === S.termId);
    var next = (S.terms || []).filter(function (x) { return x.id !== id; })[0];
    // 必须先归档并切走，再从列表里移除；否则 currentTerm() 会找不到旧 termId
    // 而退回到 ts[0]，把被删学期的起止日期写到别的学期上
    if (wasCurrent) {
      archiveCurrent();
      var a = (S.termArchive || {})[next.id] || {};
      S.courses = clone(a.courses); S.notes = clone(a.notes); S.tombstones = clone(a.tombstones);
      S.settings.start = next.start; S.settings.weeks = Number(next.weeks) || 20;
      S.termId = next.id;
      S.ui.offset = 0; S.ui.selectedDate = iso(new Date());
    }
    S.terms = S.terms.filter(function (x) { return x.id !== id; });
    if (S.termArchive) delete S.termArchive[id];
    S.termsAt = Date.now();
    save(); renderAll();
    toast('已删除学期「' + t.name + '」');
    return true;
  }
  function loadOverlay() { try { return JSON.parse(localStorage.getItem(IMG_KEY)) || null; } catch (e) { return null; } }
  function saveOverlay() {
    try { if (overlay) localStorage.setItem(IMG_KEY, JSON.stringify(overlay)); else localStorage.removeItem(IMG_KEY); }
    catch (e) { toast('截图较大，仅本次会话有效'); }
  }

  /* ---------- 工具 ---------- */
  function mondayOf(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISO(s) { var a = String(s).split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
  function semesterMonday() { return mondayOf(parseISO(S.settings.start)); }
  function weekOf(date) { return Math.floor((mondayOf(date) - semesterMonday()) / 604800000) + 1; }
  function currentWeek() { return weekOf(new Date()); }
  function displayedMonday() { return addDays(semesterMonday(), (currentWeek() + S.ui.offset - 1) * 7); }
  function dayOfWeek(date) { return (date.getDay() + 6) % 7 + 1; }
  function minutes(t) { var a = String(t).split(':').map(Number); return a[0] * 60 + (a[1] || 0); }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function periodAt(i) { var ps = S.settings.periods; return ps[Math.max(0, Math.min(ps.length - 1, Number(i) - 1))] || { start: '08:00', end: '08:45' }; }

  /* ---------- 临时调整：只改某门课的「某一次课」，不碰常驻的周次 / 单双周规则 ----------
     c.exceptions = { 'YYYY-MM-DD': { type: 'online' | 'off', note: '...' } }
     按绝对日期存，跨设备备份自带；学期起始日改了也不会错位。 */
  var EX_TYPES = { online: '线上上课', off: '停课一次' };
  function exceptionOn(c, dateISO) {
    if (!c || !c.exceptions || !dateISO) return null;
    var e = c.exceptions[dateISO];
    return (e && EX_TYPES[e.type]) ? e : null;
  }
  function exBadge(e) { return e ? (e.type === 'off' ? '停课' : '线上') : ''; }
  function exNote(e) { return e ? (e.note || EX_TYPES[e.type]) : ''; }
  function lessonDate(mon, day) { return iso(addDays(mon, Math.max(1, day) - 1)); }
  function shortDate(s) { var d = parseISO(s); return (d.getMonth() + 1) + '/' + d.getDate() + ' 周' + DAY_NAMES[dayOfWeek(d) - 1]; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function colorIndex(name) { var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return h % 6; }

  /* 多段指定周次：'6-10、12-17' → [[6,10],[12,17]]，相邻段自动合并 */
  function parseRanges(text) {
    var s = String(text == null ? '' : text).replace(/第/g, ' ');
    var total = Number(S.settings.weeks) || 20;
    var out = [], re = /(\d{1,2})\s*[-~—－至]\s*(\d{1,2})|(\d{1,2})/g, m;
    while ((m = re.exec(s))) {
      var a, b;
      if (m[1] !== undefined) { a = +m[1]; b = +m[2]; } else { a = b = +m[3]; }
      if (!isFinite(a) || !isFinite(b)) continue;
      if (a > b) { var t = a; a = b; b = t; }
      out.push([Math.max(1, Math.min(total, a)), Math.max(1, Math.min(total, b))]);
    }
    out.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
    var merged = [];
    out.forEach(function (r) {
      var last = merged[merged.length - 1];
      if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    });
    return merged;
  }
  function normalizeRanges(c) {
    if (Array.isArray(c.ranges) && c.ranges.length) {
      return c.ranges.filter(function (r) { return Array.isArray(r) && r.length >= 2; })
        .map(function (r) { var a = +r[0] || 1, b = +r[1] || a; return a <= b ? [a, b] : [b, a]; });
    }
    return [[+c.from || 1, +c.to || S.settings.weeks]];   // 兼容旧的单段数据
  }
  function rangeValue(c) {
    return normalizeRanges(c).map(function (r) { return r[0] === r[1] ? String(r[0]) : r[0] + '-' + r[1]; }).join('、');
  }
  function rangeLabel(c) { return rangeValue(c) + '周'; }
  /* 周次规则 = 范围 × 单双周，两个维度可叠加：如「6-10、12-17周 且 单周」 */
  function hasRanges(c) {
    return (Array.isArray(c.ranges) && c.ranges.length > 0) || c.repeat === 'range';
  }
  function parityOf(c) {
    if (c.parity === 'odd' || c.parity === 'even') return c.parity;
    if (c.repeat === 'odd' || c.repeat === 'even') return c.repeat;  // 兼容旧数据
    return 'all';
  }
  function applies(c, week) {
    if (hasRanges(c)) {
      var rs = normalizeRanges(c), inRange = false;
      for (var i = 0; i < rs.length; i++) if (week >= rs[i][0] && week <= rs[i][1]) { inRange = true; break; }
      if (!inRange) return false;
    }
    var p = parityOf(c);
    if (p === 'odd') return week % 2 === 1;
    if (p === 'even') return week % 2 === 0;
    return true;
  }
  function repeatLabel(c) {
    var parts = [];
    if (hasRanges(c)) parts.push(rangeLabel(c));
    var p = parityOf(c);
    if (p === 'odd') parts.push('单周');
    else if (p === 'even') parts.push('双周');
    return parts.join(' · ');
  }
  function coursesOn(week, day) {
    return S.courses.filter(function (c) { return c.day === day && applies(c, week); })
      .sort(function (a, b) { return a.start - b.start || a.end - b.end; });
  }

  /* ---------- 便利贴：一次性活动 / 会议，按绝对日期保存，绝不参与每周重复 ----------
     S.notes = [{ id, date:'YYYY-MM-DD', name, start, end, time, location, note, color }]
     start/end 只决定便利贴贴在周表哪一格；time 是显示用的自定义时间（可空）。
     周末同样用 day 6 / 7 定位，因为周表默认就渲染 7 列。 */
  var STICKY_COLOR = 3;
  /* 只有「有安排」进周表与今日页时间轴；截止项走单独的提醒组；随手记只在便签整页 */
  function notesOn(dateISO) {
    return S.notes.filter(function (n) { return n.kind !== 'deadline' && n.kind !== 'someday' && n.date === dateISO; })
      .sort(function (a, b) { return a.start - b.start || String(a.id).localeCompare(String(b.id)); });
  }
  function notesInWeek(mon) {
    var a = iso(mon), b = iso(addDays(mon, 6));
    return S.notes.filter(function (n) { return n.kind !== 'deadline' && n.kind !== 'someday' && n.date >= a && n.date <= b; });
  }
  var NOTE_KINDS = { event: '有安排', deadline: '有截止', someday: '随手记' };
  function noteKind(n) { return (n && n.kind) || 'event'; }
  function notesByKind(k) {
    return S.notes.filter(function (n) { return noteKind(n) === k; });
  }
  /* 今日页：当天到期 + 近 10 天内已逾期；已完成的也留着（淡化），方便长按恢复 */
  function deadlinesFor(dateISO) {
    var lim = iso(addDays(parseISO(dateISO), -10));
    return S.notes.filter(function (n) {
      return n.kind === 'deadline' && n.date && n.date <= dateISO && n.date >= lim;
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  function isOverdue(n, dateISO) { return n.kind === 'deadline' && n.date && n.date < dateISO; }
  function hasNoteOn(dateISO) {
    return S.notes.some(function (n) { return n.date === dateISO && !n.done; });
  }
  function findNote(id) { return S.notes.find(function (n) { return n.id === id; }) || null; }
  /* 转成「课程形状」的伪条目，好复用现有的槽位分组与导出绘制链路 */
  function stickyAsCourse(n) {
    return {
      __sticky: true, id: n.id, name: n.name, date: n.date,
      day: dayOfWeek(parseISO(n.date)), start: n.start, end: n.end,
      time: n.time || '', location: n.location || '', teacher: '', note: n.note || '',
      color: (typeof n.color === 'number' ? n.color : STICKY_COLOR),
      repeat: 'all', parity: 'all', ranges: []
    };
  }
  function stickyTime(n) { return n.time || (periodAt(n.start).start + '–' + periodAt(n.end).end); }
  function stickyStart(n) {
    if (n.time) { var first = String(n.time).split(/[–—~～至-]/)[0].trim(); if (first) return first; }
    return periodAt(n.start).start;
  }
  /* ---------- 便利贴自动定位：填时间即可，不用手选第几节 ---------- */
  var TIME_WORDS = { '全天': 1, '整天': 1, '待定': 1, '上午': 2, '早上': 2, '下午': 3, '晚上': 4, '晚间': 4 };
  function clampPeriod(i) { return Math.max(1, Math.min(S.settings.periods.length, Number(i) || 1)); }
  /* 一个时间点落在哪节：节内直接命中，课间/作息外取时间上最近的一节 */
  function timeToPeriod(t) {
    var ps = S.settings.periods, best = 1, bestD = Infinity;
    for (var i = 0; i < ps.length; i++) {
      var a = minutes(ps[i].start), b = minutes(ps[i].end);
      var d = (t >= a && t <= b) ? 0 : Math.min(Math.abs(t - a), Math.abs(t - b));
      if (d < bestD) { bestD = d; best = i + 1; }
      if (d === 0) break;
    }
    return best;
  }
  /* 返回 {start,end,hint}；解析不出时间返回 null，交给表单兜底 */
  function locateSticky(text) {
    var P = S.settings.periods.length, s = String(text || '').trim();
    if (!s) return null;
    var word = null;
    Object.keys(TIME_WORDS).forEach(function (k) { if (!word && s.indexOf(k) >= 0) word = k; });
    if (word) {
      var map = { 1: [1, 2], 2: [1, 5], 3: [6, 9], 4: [10, 12] };
      var r = map[TIME_WORDS[word]], a = Math.min(r[0], P), b = Math.min(r[1], P);
      return { start: a, end: Math.max(a, b), hint: word === '全天' || word === '整天' || word === '待定'
        ? '当天最上方（全天安排）' : '第 ' + a + '–' + b + ' 节' };
    }
    var ts = [], m, re = /(\d{1,2})\s*(?:[:：]|点)\s*(\d{1,2})?/g;
    while ((m = re.exec(s))) {
      var h = Number(m[1]), mi = Number(m[2] || 0);
      if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) ts.push(h * 60 + mi);
    }
    if (!ts.length) return null;
    var a2 = timeToPeriod(ts[0]), b2 = timeToPeriod(ts[ts.length - 1]);
    if (b2 < a2) b2 = a2;
    b2 = Math.min(P, Math.max(b2, Math.min(P, a2 + 1)));  // 至少两节，文字放得下
    b2 = Math.min(b2, a2 + 5);                            // 最多跨六节，别盖住半列
    return { start: a2, end: b2, hint: a2 === b2 ? '第 ' + a2 + ' 节' : '第 ' + a2 + '–' + b2 + ' 节' };
  }
  /* 区间和当天课程有交集时，对齐到课程的节次，复用「同格合并 + ✦ 角标」避免两块叠字 */
  function alignSticky(dateISO, s, e) {
    var dow = dayOfWeek(parseISO(dateISO));
    var hits = S.courses.filter(function (c) { return c.day === dow && c.start <= e && s <= c.end; })
      .sort(function (a, b) { return (b.end - b.start) - (a.end - a.start) || a.start - b.start; });
    var hit = hits[0];
    return hit ? { start: clampPeriod(hit.start), end: clampPeriod(hit.end), aligned: true }
      : { start: clampPeriod(s), end: clampPeriod(e), aligned: false };
  }
  function timeRange(c) { return periodAt(c.start).start + '–' + periodAt(c.end).end; }
  function humanDur(m) { if (m < 60) return m + ' 分钟'; var h = Math.floor(m / 60), r = m % 60; return h + ' 小时' + (r ? ' ' + r + ' 分钟' : ''); }
  function demoCourses() {
    var raw = [
      ['高等数学', 1, 1, 2, '教三-201', '张老师', 'all', '带教材'],
      ['线性代数', 2, 3, 4, '教二-305', '李老师', 'all', ''],
      ['大学英语', 3, 1, 2, '明理楼-402', '', 'odd', '带耳机'],
      ['数据结构', 4, 3, 4, '信息楼-601', '王老师', 'all', ''],
      ['数据结构实验', 4, 3, 4, '机房 B-204', '王老师', 'even', '双周上机，带 U 盘'],
      ['体育', 5, 5, 6, '东区操场', '陈老师', 'all', '下雨改室内馆'],
      ['中国近现代史', 1, 9, 10, '文科楼-203', '赵老师', 'range', ''],
      ['计算机网络', 3, 5, 6, '信息楼-508', '刘老师', 'all', '']
    ];
    return raw.map(function (r) {
      return { id: uid(), name: r[0], day: r[1], start: r[2], end: r[3], location: r[4], teacher: r[5], note: r[7], repeat: r[6], from: 1, to: 12, color: colorIndex(r[0]) };
    });
  }

  /* ---------- 懒加载 ---------- */
  function ensureCss() {
    if (cssLoaded) return;
    cssLoaded = true;
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'edit.css';
    document.head.appendChild(l);
  }
  function ensureLoaded(name, noCss) {
    var global = MODULES[name];
    if (!global) return Promise.reject(new Error('unknown module'));
    if (window[global]) return Promise.resolve(window[global]);
    if (loading[name]) return loading[name];
    if (!noCss) ensureCss();
    loading[name] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = name + '.js'; s.async = true;
      s.onload = function () {
        var m = window[global];
        if (!m) { loading[name] = null; reject(new Error('模块未就绪')); return; }
        try { m.init(KB); } catch (e) { reject(e); return; }
        resolve(m);
      };
      s.onerror = function () { s.remove(); loading[name] = null; reject(new Error('模块加载失败')); };
      document.head.appendChild(s);
    });
    return loading[name];
  }
  function requestEdit(pre) {
    ensureLoaded('editor').then(function (m) { m.openCourse(pre || null); })
      .catch(function () { toast('编辑模块加载失败，请检查网络后重试'); });
  }
  function requestSticky(pre) {
    ensureLoaded('editor').then(function (m) { m.openSticky(pre || null); })
      .catch(function () { toast('编辑模块加载失败，请检查网络后重试'); });
  }

  /* ---------- 主题 ---------- */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', S.settings.theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[S.settings.theme] || THEME_COLORS.warm);
  }

  /* ---------- 渲染 ---------- */
  function renderHeader() {
    var w = shownWeek(), total = Number(S.settings.weeks), t = currentTerm();
    var prefix = t ? t.name + ' · ' : '';
    $('semesterLabel').textContent = prefix + (w < 1 ? '开学前 · 第 ' + w + ' 周'
      : w > total ? '学期已结束 · 第 ' + w + ' 周' : '第 ' + w + ' 周 / 共 ' + total + ' 周');
  }
  function renderWeekstrip() {
    // 日期条固定 7 天：便利用今日页看周末便利贴。
    // 周表的列宽/是否显示周末仍由 settings.weekend 独立控制，两者不再绑定。
    var mon = displayedMonday(), n = 7;
    var wrap = $('weekstrip'); wrap.classList.remove('seven-off');
    var w = currentWeek() + S.ui.offset, h = '';
    for (var i = 0; i < n; i++) {
      var d = addDays(mon, i);
      h += '<button type="button" class="day-chip' + (iso(d) === iso(new Date()) ? ' is-today' : '') + (iso(d) === S.ui.selectedDate ? ' is-active' : '') + ((coursesOn(w, i + 1).length || hasNoteOn(iso(d))) ? ' has-dot' : '') + '" data-date="' + iso(d) + '">' +
        '<small>周' + DAY_NAMES[i] + '</small><b>' + d.getDate() + '</b></button>';
    }
    wrap.innerHTML = h;
  }

  function renderDay() {
    var date = parseISO(S.ui.selectedDate), isToday = iso(date) === iso(new Date());
    var dateISO = iso(date);
    var w = weekOf(date), dow = dayOfWeek(date);
    var list = coursesOn(w, dow);
    var off = S.settings.showOffWeek ? S.courses.filter(function (c) { return c.day === dow && !applies(c, w); }) : [];
    var notes = notesOn(dateISO), dls = deadlinesFor(dateISO);
    // 便利贴不是课：不参与「下一节 / 今天共几节」，只在下方单独成组显示
    // 停课的这一节仍留在时间轴上（明确标注），但不算进「下一节 / 今天共几节」
    var evOff = 0, evOn = 0, active = [];
    list.forEach(function (c) {
      var e = exceptionOn(c, dateISO);
      if (e && e.type === 'off') evOff++;
      else { active.push(c); if (e && e.type === 'online') evOn++; }
    });
    $('dayCountLabel').textContent = (date.getMonth() + 1) + '月' + date.getDate() + '日 · 周' + DAY_NAMES[dow - 1] + (w >= 1 && w <= S.settings.weeks ? ' · 第 ' + w + ' 周' : '');

    var current = null, next = null, nm = nowMin();
    if (isToday) {
      active.forEach(function (c) {
        var st = minutes(periodAt(c.start).start), en = minutes(periodAt(c.end).end);
        if (nm >= st && nm <= en && !current) current = { c: c, left: en - nm };
        else if (st > nm && !next) next = { c: c, left: st - nm };
      });
    }
    var hero;
    if (current) hero = '<div class="hero-kicker">正在上</div><div class="hero-title">' + esc(current.c.name) + '</div><div class="hero-meta">' + heroMeta(current.c, dateISO) + '</div><div class="hero-count">还有 ' + humanDur(current.left) + '下课 · 今天共 ' + active.length + ' 节</div>';
    else if (next) hero = '<div class="hero-kicker">下一节</div><div class="hero-title">' + esc(next.c.name) + '</div><div class="hero-meta">' + heroMeta(next.c, dateISO) + '</div><div class="hero-count">' + humanDur(next.left) + '后开始 · ' + timeRange(next.c) + ' · 今天共 ' + active.length + ' 节</div>';
    else if (active.length && isToday) hero = '<div class="hero-kicker">今天</div><div class="hero-title">课上完了</div><div class="hero-meta"><span>今天共 ' + active.length + ' 节，休息一下</span></div>';
    else if (active.length) hero = '<div class="hero-kicker">这一天</div><div class="hero-title">' + active.length + ' 节课</div><div class="hero-meta"><span>第一节 ' + timeRange(active[0]) + ' · ' + esc(active[0].name) + '</span></div>';
    else if (evOff) hero = '<div class="hero-kicker">' + (isToday ? '今天' : '这一天') + '</div><div class="hero-title">没有要上的课</div><div class="hero-meta"><span>' + evOff + ' 节课临时停课</span></div>';
    else if (notes.length) hero = '<div class="hero-kicker">' + (isToday ? '今天' : '这一天') + '</div>' +
      '<div class="hero-title">' + notes.length + ' 条便利贴</div>' +
      '<div class="hero-meta"><span>' + esc(notes[0].name) + (notes.length > 1 ? ' 等' : '') + ' · ' +
      esc(notes[0].time || stickyStart(notes[0])) + '</span></div>';
    else hero = '<div class="hero-kicker">' + (isToday ? '今天' : '这一天') + '</div><div class="hero-title">没有课</div><div class="hero-meta"><span>空着也挺好</span></div>';
    var dlOpen = dls.filter(function (n) { return !n.done; }).length;
    if (evOff || evOn || notes.length || dlOpen) hero += '<div class="hero-ev">' +
      (evOff ? '<span class="ev-pill ev-off">⊘ ' + evOff + ' 节停课</span>' : '') +
      (evOn ? '<span class="ev-pill ev-online">⌁ ' + evOn + ' 节线上</span>' : '') +
      (notes.length ? '<span class="ev-pill sticky-pill">✦ ' + notes.length + ' 条便利贴</span>' : '') +
      (dlOpen ? '<span class="ev-pill deadline-pill">⏳ ' + dlOpen + ' 项截止</span>' : '') + '</div>';
    $('heroCard').innerHTML = hero;
    // 看的不是今天时，明确标出「正在看哪天 / 今天到底是哪天」，避免看错
    var back = $('dayBack');
    if (back) {
      back.hidden = isToday;
      if (!isToday) {
        var td = new Date();
        $('dayBackText').textContent = '正在看 ' + (date.getMonth() + 1) + '月' + date.getDate() + '日 周' + DAY_NAMES[dow - 1] +
          ' · 今天是 ' + (td.getMonth() + 1) + '月' + td.getDate() + '日 周' + DAY_NAMES[dayOfWeek(td) - 1];
      }
    }

    if (!list.length && !off.length && !notes.length && !dls.length) {
      $('timeline').innerHTML = '<div class="empty"><span class="empty-ico">◌</span>这天没有安排<br>点底部「编辑」添加课程或导入截图</div>';
      return;
    }
    var h = '';
    list.forEach(function (c) {
      var st = minutes(periodAt(c.start).start), en = minutes(periodAt(c.end).end);
      h += tlItem(c, (isToday && nm > en ? ' is-past' : '') + (isToday && nm >= st && nm <= en ? ' is-now' : ''), dateISO);
    });
    if (notes.length) {
      h += '<div class="tl-divider sticky-divider">✦ 便利贴 · 只在这一天</div>';
      notes.forEach(function (n) { h += tlSticky(n); });
    }
    if (dls.length) {
      h += '<div class="tl-divider deadline-divider">⏳ 截止提醒</div>';
      dls.forEach(function (n) { h += tlDeadline(n, dateISO); });
    }
    if (off.length) {
      h += '<div class="tl-divider">本周不上</div>';
      off.forEach(function (c) { h += tlItem(c, ' is-off', dateISO); });
    }
    $('timeline').innerHTML = h;
  }
  function tlItem(c, cls, dateISO) {
    var tag = repeatLabel(c), ex = exceptionOn(c, dateISO);
    var evCls = ex ? ' has-ev ev-' + ex.type : '';
    return '<div class="tl-item' + cls + evCls + '" data-id="' + c.id + '">' +
      '<div class="tl-time"><b>' + esc(periodAt(c.start).start) + '</b>' + esc(periodAt(c.end).end) + '</div>' +
      '<div class="tl-line"><button type="button" class="tl-card" style="--bar:var(--c' + (c.color || 0) + ')">' +
      '<strong>' + esc(c.name) + (tag ? '<span class="tl-badge">' + tag + '</span>' : '') +
      (ex ? '<span class="ev-badge-inline">' + exBadge(ex) + '</span>' : '') + '</strong>' +
      '<div class="sub">' + (ex ? '<span class="ev-note-inline">' + (ex.type === 'off' ? '⊘ ' : '⌁ ') + esc(exNote(ex)) + '</span>' : '') +
      (c.location ? '<span>◉ ' + esc(c.location) + '</span>' : '') +
      (c.teacher ? '<span>' + esc(c.teacher) + '</span>' : '') +
      '<span>第 ' + c.start + (c.start !== c.end ? '-' + c.end : '') + ' 节</span>' +
      (c.note ? '<span>✎ ' + esc(c.note) + '</span>' : '') + '</div></button></div></div>';
  }
  function tlSticky(n) {
    var st = stickyStart(n), en = n.time ? '' : periodAt(n.end).end;
    return '<div class="tl-item tl-sticky' + (n.done ? ' is-done' : '') + '" data-nid="' + n.id + '">' +
      '<div class="tl-time"><b>' + esc(st) + '</b>' + esc(en) + '</div>' +
      '<div class="tl-line"><button type="button" class="tl-card sticky-card">' +
      '<strong>' + esc(n.name) + '<span class="tl-badge sticky-tag">便利贴</span>' +
      (n.done ? '<span class="done-tag">已完成</span>' : '<span class="hold-tag">长按完成</span>') + '</strong>' +
      '<div class="sub">' +
      (n.time ? '<span>◷ ' + esc(n.time) + '</span>' : '<span>第 ' + n.start + (n.start !== n.end ? '-' + n.end : '') + ' 节 · ' + esc(stickyTime(n)) + '</span>') +
      (n.location ? '<span>◉ ' + esc(n.location) + '</span>' : '') +
      (n.note ? '<span>✎ ' + esc(n.note) + '</span>' : '') +
      '<span>仅 ' + esc(shortDate(n.date)) + '</span></div></button></div></div>';
  }
  function tlDeadline(n, dateISO) {
    var late = !n.done && isOverdue(n, dateISO);
    var days = Math.round((parseISO(dateISO) - parseISO(n.date)) / 86400000);
    var when = n.done ? '已完成' : late ? ('已逾期 ' + days + ' 天') : (n.date === dateISO ? '今天截止' : shortDate(n.date) + ' 截止');
    return '<div class="tl-item tl-deadline' + (late ? ' is-late' : '') + (n.done ? ' is-done' : '') + '" data-nid="' + n.id + '">' +
      '<div class="tl-time"><b>' + esc(n.time || '截止') + '</b></div>' +
      '<div class="tl-line"><button type="button" class="tl-card deadline-card">' +
      '<strong>' + esc(n.name) + '<span class="tl-badge deadline-tag">' + esc(when) + '</span>' +
      (n.done ? '' : '<span class="hold-tag">长按完成</span>') + '</strong>' +
      ((n.note || n.location) ? '<div class="sub">' + (n.note ? '<span>✎ ' + esc(n.note) + '</span>' : '') +
        (n.location ? '<span>◉ ' + esc(n.location) + '</span>' : '') + '</div>' : '') +
      '</button></div></div>';
  }
  function heroMeta(c, dateISO) {
    var ex = exceptionOn(c, dateISO);
    return (ex ? '<span class="ev-hero-tag">' + (ex.type === 'off' ? '⊘ ' : '⌁ ') + EX_TYPES[ex.type] + (ex.note ? ' · ' + esc(ex.note) : '') + '</span>' : '') +
      (c.location ? '<span>◉ ' + esc(c.location) + '</span>' : '') +
      (c.teacher ? '<span>' + esc(c.teacher) + '</span>' : '') +
      '<span>' + timeRange(c) + '</span>' + (repeatLabel(c) ? '<span>' + repeatLabel(c) + '</span>' : '');
  }

  /* ---------- 周表列宽与冻结窗格 ----------
     列宽必须是确定的 px：minmax(...,1fr) 在 max-content 容器里会被长课名撑开，
     这正是旧版「适应宽度」按了没用的根因。 */
  function layoutGrid() {
    var sc = $('gridScroll'), grid = $('grid'), frame = $('gridFrame');
    if (!sc || !grid || !frame) return;
    if (!sc.clientWidth) return;                     // 视图隐藏时跳过
    var n = S.settings.weekend ? 7 : 5;
    if (gridWide) {
      frame.classList.remove('is-fit'); grid.classList.remove('is-fit');
      grid.style.width = (TIME_W + n * WIDE_COL_W) + 'px';
      grid.style.gridTemplateColumns = TIME_W + 'px repeat(' + n + ', ' + WIDE_COL_W + 'px)';
    } else {
      // 用 CSS calc 按容器百分比分配，避免内部滚动条出现/消失造成的 15px 测量误差
      frame.classList.add('is-fit'); grid.classList.add('is-fit');
      grid.style.width = '';
      grid.style.gridTemplateColumns = TIME_W + 'px repeat(' + n + ', calc((100% - ' + TIME_W + 'px) / ' + n + '))';
    }
  }
  function sizeGridScroll() {
    var sc = $('gridScroll');
    if (!sc || $('view-week').hidden) return;
    var top = sc.getBoundingClientRect().top + window.scrollY;
    var tab = document.querySelector('.tabbar');
    var reserve = (tab ? tab.offsetHeight : 58) + 46;   // 底部导航 + 弱显示提示
    sc.style.maxHeight = Math.max(260, Math.floor(window.innerHeight - top - reserve)) + 'px';
  }
  function updateWidthSeg() {
    var fit = $('btnFitGrid'), wide = $('btnWideGrid');
    if (!fit || !wide) return;
    fit.classList.toggle('on', !gridWide); wide.classList.toggle('on', gridWide);
    fit.setAttribute('aria-pressed', String(!gridWide));
    wide.setAttribute('aria-pressed', String(gridWide));
    var hint = $('gridHint');
    if (hint) hint.textContent = gridWide ? '左右滑动看全周 · 点课程看详情' : '左右滑切周 · 点课程看详情';
  }
  function setGridWide(wide, quiet) {
    gridWide = !!wide;
    if (!S.ui) S.ui = {};
    S.ui.gridWide = gridWide; save();
    if (!gridWide) { var sc = $('gridScroll'); if (sc) sc.scrollLeft = 0; }
    updateWidthSeg(); layoutGrid(); sizeGridScroll();
    if (!quiet) toast(gridWide ? '宽松视图：可左右滑动，节次列已冻结' : '已按屏幕宽度铺满，无需横向滑动');
  }

  function renderGrid() {
    var n = S.settings.weekend ? 7 : 5, P = S.settings.periods.length;
    var noonP = 0;
    S.settings.periods.forEach(function (p, i) { if (!noonP && minutes(p.start) >= 13 * 60) noonP = i + 1; });
    var mon = displayedMonday(), w = currentWeek() + S.ui.offset;
    var grid = $('grid');
    grid.style.gridTemplateRows = '34px repeat(' + P + ', var(--cell-h))';

    var h = '<div class="g-corner"></div>';
    for (var d = 0; d < n; d++) {
      var date = addDays(mon, d);
      h += '<div class="g-head' + (iso(date) === iso(new Date()) ? ' is-today' : '') + '"><b>周' + DAY_NAMES[d] + '</b><small>' + (date.getMonth() + 1) + '/' + date.getDate() + '</small></div>';
    }
    for (var p = 1; p <= P; p++) {
      var pr = S.settings.periods[p - 1];
      h += '<div class="g-time" style="grid-row:' + (p + 1) + '" title="第 ' + p + ' 节 ' + esc(pr.start) + '–' + esc(pr.end) + '">' +
        '<b>' + p + '</b>' +
        '<span class="t-start">' + esc(pr.start) + '</span>' +
        (S.settings.showEndTime !== false ? '<span class="t-end">' + esc(pr.end) + '</span>' : '') + '</div>';
    }
    for (var d2 = 1; d2 <= n; d2++) {
      for (var p2 = 1; p2 <= P; p2++) {
        h += '<div class="g-cell' + (iso(addDays(mon, d2 - 1)) === iso(new Date()) ? ' is-today' : '') + (p2 === noonP - 1 ? ' noon' : '') + '" style="grid-column:' + (d2 + 1) + ';grid-row:' + (p2 + 1) + '" data-day="' + d2 + '" data-p="' + p2 + '"></div>';
      }
    }
    // 同一格的单/双周课程合并成一个槽：本周有课就显示有课的，否则弱显示不上的那门。
    // 便利贴按日期换算成伪课程一起分组：空格子贴纸、有课的格子给角标，两者不会互相盖住。
    var slots = {};
    S.courses.forEach(function (c) {
      if (c.day > n) return;
      var k = c.day + '|' + c.start + '|' + c.end;
      (slots[k] = slots[k] || []).push(c);
    });
    notesInWeek(mon).forEach(function (sn) {
      var sc = stickyAsCourse(sn);
      if (sc.day > n) return;
      var k = sc.day + '|' + sc.start + '|' + sc.end;
      (slots[k] = slots[k] || []).push(sc);
    });
    var hasOff = false, hasSticky = false;
    slotCourses = {};
    Object.keys(slots).forEach(function (k) {
      var arr = slots[k];
      var cs = arr.filter(function (x) { return !x.__sticky; });
      var ss = arr.filter(function (x) { return x.__sticky; });
      var live = cs.filter(function (c) { return applies(c, w); });
      // 主块优先级：本周要上的课 > 便利贴 > 本周不上的课（弱显示）
      var o = null;
      if (live.length) o = { c: live[0], off: false };
      else if (ss.length) o = { c: ss[0], off: false };
      else if (S.settings.showOffWeek && cs.length) { o = { c: cs[0], off: true }; hasOff = true; }
      if (!o) return;
      o.more = arr.length - 1;
      var c = o.c, st = Math.max(1, Math.min(P, c.start)), en = Math.max(st, Math.min(P, c.end));
      var sid = 's' + k.replace(/\|/g, '-');
      var dstr = c.__sticky ? c.date : lessonDate(mon, c.day);
      var style = 'grid-column:' + (c.day + 1) + ';grid-row:' + (st + 1) + ' / span ' + (en - st + 1) + ';--cell-color:var(--c' + (c.color || 0) + ')';
      slotCourses[sid] = { list: arr, week: w, date: dstr };
      if (c.__sticky) {
        hasSticky = true;
        h += '<button type="button" class="g-course g-sticky" data-slot="' + sid + '" data-id="' + c.id + '" style="' + style + '">' +
          '<i class="sticky-pin">✦</i><b>' + esc(c.name) + (o.more ? ' +' + o.more : '') + '</b>' +
          (c.time ? '<small class="sticky-time">◷ ' + esc(c.time) + '</small>' : '') +
          (c.location ? '<small class="loc">◉ ' + esc(c.location) + '</small>' : '') +
          (c.note ? '<small class="note-tag">✎ ' + esc(c.note) + '</small>' : '') + '</button>';
        return;
      }
      if (ss.length) hasSticky = true;
      var tag = repeatLabel(c);
      // 多门课共用一个色块时，任一门有调整就先提示；点开后的列表会标清是哪门
      var ex = exceptionOn(c, dstr) || (cs.length > 1 ? cs.map(function (x) { return exceptionOn(x, dstr); }).filter(Boolean)[0] : null);
      var evCls = ex ? ' has-ev ev-' + ex.type : '';
      h += '<button type="button" class="g-course' + (o.off ? ' is-off' : '') + evCls + '" data-slot="' + sid + '" data-id="' + c.id + '" style="' + style + '">' +
        (ex ? '<i class="ev-badge">' + exBadge(ex) + '</i>' : '') +
        (ss.length ? '<i class="sticky-badge">✦ ' + ss.length + '</i>' : '') +
        '<b>' + esc(c.name) + (o.more ? ' +' + o.more : '') + '</b>' +
        (ex ? '<small class="ev-note">' + (ex.type === 'off' ? '⊘ ' : '⌁ ') + esc(exNote(ex)) + '</small>' : '') +
        (c.location ? '<small class="loc">◉ ' + esc(c.location) + '</small>' : '') +
        (c.teacher ? '<small class="teacher">' + esc(c.teacher) + '</small>' : '') +
        (c.note ? '<small class="note-tag">✎ ' + esc(c.note) + '</small>' : '') +
        (tag ? '<small class="note-tag">' + tag + '</small>' : '') + '</button>';
    });
    grid.innerHTML = h;
    if ($('stickyTip')) $('stickyTip').hidden = !hasSticky;
    layoutGrid();
    sizeGridScroll();
    grid.classList.toggle('see-through', !!overlay && !alignMode);
    $('offWeekTip').hidden = !hasOff;
    $('btnOverlayToggle').hidden = !overlay;
    $('btnOverlayToggle').textContent = alignMode ? '完成对齐' : '重新对齐底图';
  }

  /* ---------- 只读详情 ---------- */
  function openSlotSheet(rec) {
    var list = rec.list.slice().sort(function (a, b) { return a.start - b.start; });
    var courseCount = list.filter(function (x) { return !x.__sticky; }).length;
    var noteCount = list.length - courseCount;
    var title = (courseCount && noteCount) ? (courseCount + ' 门课 · ' + noteCount + ' 条便利贴')
      : noteCount ? (noteCount + ' 条便利贴') : (list.length + ' 门课');
    $('detailBody').innerHTML =
      '<div class="detail-hero" style="--dc:var(--accent)">' +
      '<div class="dh-kicker">同一时段 · 第 ' + rec.week + ' 周</div>' +
      '<h2>有 ' + title + '</h2>' +
      '<div class="dh-sub">选一项看详情，免得课表格子挤在一起</div></div>' +
      '<div class="slot-list">' + list.map(function (c) {
        if (c.__sticky) {
          return '<button type="button" class="slot-item is-sticky" data-nid="' + c.id + '" style="--sc:var(--sticky)">' +
            '<b>' + esc(c.name) + '<span class="tl-badge sticky-tag">便利贴</span></b>' +
            '<small>' + esc(c.time || timeRange(c)) + (c.location ? ' · ' + esc(c.location) : '') +
            ' · 仅 ' + esc(shortDate(c.date)) + '</small></button>';
        }
        var off = !applies(c, rec.week), ex = exceptionOn(c, rec.date);
        return '<button type="button" class="slot-item' + (off ? ' is-off' : '') + (ex ? ' ev-' + ex.type : '') + '" data-cid="' + c.id + '" style="--sc:var(--c' + (c.color || 0) + ')">' +
          '<b>' + esc(c.name) + (off ? '<span class="off-badge">本周不上</span>' : '') +
          (ex ? '<span class="ev-badge-inline">' + exBadge(ex) + '</span>' : '') + '</b>' +
          '<small>' + esc(timeRange(c)) + (c.location ? ' · ' + esc(c.location) : '') +
          (repeatLabel(c) ? ' · ' + repeatLabel(c) : '') +
          (ex ? ' · ' + esc(exNote(ex)) : '') + '</small></button>';
      }).join('') + '</div>' +
      '<div class="detail-actions"><button type="button" class="btn btn-ghost" id="btnDetailClose">关闭</button></div>';
    $('detailBackdrop').hidden = false; $('detailSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    $('btnDetailClose').onclick = closeDetail;
    $('detailBody').onclick = function (e) {
      var b = e.target.closest('.slot-item'); if (!b) return;
      if (b.dataset.nid) {
        var n = findNote(b.dataset.nid);
        if (n) openStickyDetail(n, n.date);
        return;
      }
      var c = S.courses.find(function (x) { return x.id === b.dataset.cid; });
      if (c) openDetail(c, b.classList.contains('is-off'), rec.date);
    };
  }
  function openStickyDetail(n) {
    var rows = '', kind = noteKind(n);
    function row(k, v, copy) { if (!v) return ''; return '<div class="detail-row"><span>' + k + '</span><div class="val' + (copy ? ' copyable' : '') + '"' + (copy ? ' data-copy="' + esc(v) + '"' : '') + '>' + esc(v) + '</div></div>'; }
    if (n.date) rows += row(kind === 'deadline' ? '截止日' : '日期', shortDate(n.date) + (kind === 'deadline' ? ' · 到期' : ' · 只此一次'));
    if (n.time) rows += row('时间', n.time);
    else if (kind === 'event') rows += row('时间', stickyTime(n));
    if (n.time && kind === 'event') rows += row('课表位置', '第 ' + n.start + (n.start !== n.end ? '-' + n.end : '') + ' 节 · 按时间自动定位');
    rows += row('类型', NOTE_KINDS[kind]);
    rows += row('状态', n.done ? '已完成' : '未完成');
    rows += row('地点', n.location, true);
    rows += row('备注', n.note);
    rows += row('重复', '不重复 · 不会同步到每周');
    $('detailBody').innerHTML =
      '<div class="detail-hero" style="--dc:var(--sticky)">' +
      '<div class="dh-kicker">✦ 便利贴 · 一次性安排</div>' +
      '<h2>' + esc(n.name) + '</h2>' +
      '<div class="dh-sub">' + esc(shortDate(n.date)) + ' · ' + esc(stickyTime(n)) + '</div></div>' +
      '<div class="detail-rows">' + rows + '</div>' +
      '<div class="detail-actions"><button type="button" class="btn btn-ghost" id="btnDetailClose">关闭</button>' +
      '<button type="button" class="btn btn-primary" id="btnDetailEdit">编辑这条便利贴</button></div>';
    $('detailBackdrop').hidden = false; $('detailSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    $('btnDetailClose').onclick = closeDetail;
    $('btnDetailEdit').onclick = function () { closeDetail(); requestSticky({ id: n.id }); };
    $('detailBody').onclick = function (e) {
      var el = e.target.closest('[data-copy]'); if (!el) return;
      var txt = el.dataset.copy;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('地点已复制'); }, function () { toast(txt); });
      else toast(txt);
    };
  }
  function openDetail(c, isOff, dateISO) {
    var ctxDate = dateISO || S.ui.selectedDate;
    var date = parseISO(ctxDate);
    var week = weekOf(date);
    var off = typeof isOff === 'boolean' ? isOff : !applies(c, week);
    var ex = exceptionOn(c, ctxDate);
    var rows = '';
    function row(k, v, copy) { if (!v) return ''; return '<div class="detail-row"><span>' + k + '</span><div class="val' + (copy ? ' copyable' : '') + '"' + (copy ? ' data-copy="' + esc(v) + '"' : '') + '>' + esc(v) + '</div></div>'; }
    rows += row('地点', c.location, true);
    rows += row('教师', c.teacher);
    rows += row('节次', '第 ' + c.start + (c.start !== c.end ? '-' + c.end : '') + ' 节 · ' + timeRange(c));
    rows += row('周次', repeatLabel(c) || '每周');
    rows += row('备注', c.note);
    rows += row('本周', off ? '不上（' + (repeatLabel(c) || '非本周') + '）' : '正常上课');
    if (ex) rows += row('临时调整', shortDate(ctxDate) + ' · ' + EX_TYPES[ex.type] + (ex.note ? ' · ' + ex.note : ''));
    $('detailBody').innerHTML =
      '<div class="detail-hero" style="--dc:var(--c' + (c.color || 0) + ')">' +
      '<div class="dh-kicker">' + shortDate(ctxDate) + ' · 第 ' + week + ' 周</div>' +
      '<h2>' + esc(c.name) + (off ? '<span class="off-badge">本周不上</span>' : '') +
      (ex ? '<span class="ev-hero-badge ev-' + ex.type + '">' + exBadge(ex) + '</span>' : '') + '</h2>' +
      '<div class="dh-sub">' + esc(periodAt(c.start).start) + '–' + esc(periodAt(c.end).end) + '</div></div>' +
      '<div class="detail-rows">' + rows + '</div>' +
      '<div class="ev-entry-wrap"><button type="button" class="ev-entry' + (ex ? ' is-set' : '') + '" id="btnDetailException">' +
      '<span class="ev-ico">' + (ex ? (ex.type === 'off' ? '⊘' : '⌁') : '✎') + '</span>' +
      '<span class="ev-txt"><b>' + (ex ? '临时调整 · ' + EX_TYPES[ex.type] : '这次课有调整？') + '</b>' +
      '<em>' + (ex ? esc(ex.note || '点这里修改或取消') : '下周线上 / 停一次课，点这里标记') + '</em></span><i>›</i></button></div>' +
      '<div class="detail-actions"><button type="button" class="btn btn-ghost" id="btnDetailClose">关闭</button>' +
      '<button type="button" class="btn btn-primary" id="btnDetailEdit">编辑这门课</button></div>';
    $('detailBackdrop').hidden = false; $('detailSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    $('btnDetailClose').onclick = closeDetail;
    $('btnDetailEdit').onclick = function () { closeDetail(); requestEdit(c); };
    $('btnDetailException').onclick = function () {
      ensureLoaded('editor').then(function (m) { m.openException(c, ctxDate); })
        .catch(function () { toast('编辑模块加载失败，请联网后重试'); });
    };
    $('detailBody').onclick = function (e) {
      var el = e.target.closest('[data-copy]'); if (!el) return;
      var txt = el.dataset.copy;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('地点已复制'); }, function () { toast(txt); });
      else toast(txt);
    };
  }
  function closeDetail() {
    $('detailBackdrop').hidden = true; $('detailSheet').hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------- 切周：周次选择器 + 左右滑动（查阅高频，常驻内核） ---------- */
  var suppressClick = false;
  function shownWeek() { return currentWeek() + S.ui.offset; }
  function fmtMD(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }
  function goToday() {
    S.ui.offset = 0; S.ui.selectedDate = iso(new Date());
    save(); renderAll(); toast('回到本周');
  }
  function jumpToWeek(n) {
    var dow = dayOfWeek(parseISO(S.ui.selectedDate));
    S.ui.offset = n - currentWeek();
    S.ui.selectedDate = iso(addDays(addDays(semesterMonday(), (n - 1) * 7), dow - 1));
    save(); renderAll(); toast('第 ' + n + ' 周');
  }
  function swipeAnim(delta) {
    var el = $('view-' + S.ui.view);
    if (!el) return;
    el.classList.remove('sw-in-l', 'sw-in-r');
    void el.offsetWidth;
    el.classList.add(delta > 0 ? 'sw-in-r' : 'sw-in-l');
  }
  function shiftWeek(delta) {
    var total = Number(S.settings.weeks) || 20, target = shownWeek() + delta;
    if (target < -1 || target > total + 2) { toast(delta > 0 ? '已经到学期末了' : '已经到开学前了'); return false; }
    S.ui.offset += delta;
    // 保持「星期几」不变：在「今天」视图看到的是下一周的同一天，而不是跳回周一
    S.ui.selectedDate = iso(addDays(parseISO(S.ui.selectedDate), delta * 7));
    save(); renderAll(); swipeAnim(delta);
    return true;
  }
  /* 列表区左右滑：只翻一天；跨周时日期条自动跟着翻周，但不会一次跳七天 */
  function shiftDay(delta) {
    var d = addDays(parseISO(S.ui.selectedDate), delta), wk = weekOf(d);
    var total = Number(S.settings.weeks) || 20;
    if (wk < -1 || wk > total + 2) { toast(delta > 0 ? '已经到学期末了' : '已经到开学前了'); return false; }
    S.ui.selectedDate = iso(d);
    S.ui.offset = wk - currentWeek();
    save(); renderAll(); swipeAnim(delta);
    return true;
  }

  function ensureWeekPicker() {
    if ($('weekPickerSheet')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="sheet-backdrop" id="weekPickerBackdrop" hidden></div>' +
      '<section class="sheet week-picker-sheet" id="weekPickerSheet" aria-label="选择周次" hidden>' +
      '<div class="sheet-handle"></div>' +
      '<div class="wp-head"><div><h2>跳到第几周</h2><p id="wpSub"></p></div>' +
      '<button type="button" class="icon-btn" id="wpClose" aria-label="关闭">×</button></div>' +
      '<div class="wp-grid" id="wpGrid"></div>' +
      '<div class="wp-foot"><button type="button" class="btn btn-ghost" id="wpThisWeek">回到本周</button>' +
      '<button type="button" class="btn btn-primary" id="wpClose2">关闭</button></div></section>';
    document.body.appendChild(wrap);
    $('weekPickerBackdrop').onclick = closeWeekPicker;
    $('wpClose').onclick = closeWeekPicker;
    $('wpClose2').onclick = closeWeekPicker;
    $('wpThisWeek').onclick = function () { closeWeekPicker(); goToday(); };
    $('wpGrid').onclick = function (e) {
      var b = e.target.closest('[data-week]'); if (!b) return;
      var n = Number(b.dataset.week);
      closeWeekPicker(); jumpToWeek(n);
    };
  }
  function openWeekPicker() {
    ensureWeekPicker();
    var total = Math.max(1, Number(S.settings.weeks) || 20);
    var cw = currentWeek(), shown = shownWeek(), mon0 = semesterMonday();
    $('wpSub').textContent = '学期始于 ' + mon0.getFullYear() + '/' + fmtMD(mon0) +
      ' · 共 ' + total + ' 周 · 实际本周为第 ' + cw + ' 周';
    var h = '';
    for (var i = 1; i <= total; i++) {
      var m = addDays(mon0, (i - 1) * 7);
      h += '<button type="button" class="wp-item' + (i === shown ? ' is-current' : '') + (i === cw ? ' is-now' : '') + '" data-week="' + i + '">' +
        '<b>' + i + '</b><small>' + fmtMD(m) + '</small>' + (i === cw ? '<i>本周</i>' : '') + '</button>';
    }
    $('wpGrid').innerHTML = h;
    $('weekPickerBackdrop').hidden = false; $('weekPickerSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    var cur = $('wpGrid').querySelector('.is-current');
    if (cur && cur.scrollIntoView) setTimeout(function () { try { cur.scrollIntoView({ block: 'nearest' }); } catch (e) { } }, 40);
  }
  function closeWeekPicker() {
    $('weekPickerBackdrop').hidden = true; $('weekPickerSheet').hidden = true;
    document.body.style.overflow = '';
  }

  function exportImage() {
    ensureLoaded('exporter', true).then(function (m) { m.open(); })
      .catch(function () { toast('导出模块加载失败，请检查网络后重试'); });
  }

  /* 横向手势切周：只在明确是水平滑动时接管，且不抢走周表的横向滚动 */
  function initSwipe() {
    var host = document.querySelector('.app');
    if (!host) return;
    var sx = 0, sy = 0, dx = 0, dy = 0, t0 = 0, tracking = false, decided = false,
      horiz = false, blocked = false, scLeft = 0, scMax = 0, viewEl = null, action = 'week';
    function reset() {
      tracking = false; decided = false; horiz = false; blocked = false;
      if (viewEl) { viewEl.style.transform = ''; viewEl.style.opacity = ''; viewEl = null; }
    }
    host.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || S.ui.view === 'edit' || S.ui.view === 'notes') return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('.tabbar, .sheet, .sheet-backdrop, input, select, textarea, .align-panel')) return;
      var sc = t.closest('.grid-scroll');
      scLeft = sc ? sc.scrollLeft : 0;
      scMax = sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : 0;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      dx = dy = 0; t0 = Date.now();
      // 手势分区：日期条上滑 = 切周；今日页的安排列表/卡片区滑 = 只切一天；周表仍切周
      action = (t.closest('#view-day') && !t.closest('#weekstrip')) ? 'day' : 'week';
      tracking = true; decided = false; horiz = false; blocked = false;
      viewEl = $('view-' + S.ui.view);
    }, { passive: true });
    host.addEventListener('touchmove', function (e) {
      if (!tracking) return;
      dx = e.touches[0].clientX - sx; dy = e.touches[0].clientY - sy;
      if (!decided) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        decided = true;
        horiz = Math.abs(dx) > Math.abs(dy) * 1.25;
        // 周表本身能横向滚动时：只有已经滚到边缘、继续往外滑才切周
        if (horiz && scMax > 4) {
          var atLeft = scLeft <= 2, atRight = scLeft >= scMax - 2;
          if (!((dx > 0 && atLeft) || (dx < 0 && atRight))) blocked = true;
        }
      }
      if (!horiz || blocked || !viewEl) return;
      var d = Math.max(-90, Math.min(90, dx * 0.32));
      viewEl.style.transform = 'translateX(' + d + 'px)';
      viewEl.style.opacity = String(1 - Math.min(0.2, Math.abs(dx) / 800));
    }, { passive: true });
    host.addEventListener('touchend', function () {
      if (!tracking) return;
      var fast = Date.now() - t0 < 300, dist = Math.abs(dx);
      var fire = horiz && !blocked && (dist >= 58 || (fast && dist >= 34)) && dist > Math.abs(dy) * 1.2;
      reset();
      if (!fire) return;
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 380);
      var step = dx < 0 ? 1 : -1;
      if (action === 'day') shiftDay(step); else shiftWeek(step);
    }, { passive: true });
    host.addEventListener('touchcancel', reset, { passive: true });
    host.addEventListener('click', function (e) {
      if (!suppressClick) return;
      e.stopPropagation(); e.preventDefault(); suppressClick = false;
    }, true);
  }

  /* ---------- 视图 ---------- */
  function switchView(v) {
    if (['day', 'week', 'notes', 'edit'].indexOf(v) < 0) v = 'day';
    S.ui.view = v; save();
    try { if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v); } catch (e) { }
    ['day', 'week', 'notes', 'edit'].forEach(function (n) {
      var el = $('view-' + n); if (!el) return;
      el.hidden = n !== v;
      el.classList.remove('sw-in-l', 'sw-in-r');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('on', b.dataset.view === v); });
    // 便签是独立看板，不显示课表的日期条和切周按钮
    if ($('weekstrip')) $('weekstrip').hidden = (v === 'notes');
    var wn = document.querySelector('.week-nav'); if (wn) wn.hidden = (v === 'notes');
    if (v === 'day') renderDay();
    if (v === 'week') renderGrid();
    if (v === 'notes') loadNotesView();
    if (v === 'edit') enterEditMode();
    window.scrollTo(0, 0);
    sizeGridScroll();
  }
  function loadNotesView() {
    var host = $('notesHost');
    if (!window.KBNotes && host) host.innerHTML = '<div class="edit-loading">正在载入便签…</div>';
    ensureLoaded('notes', true).then(function (m) { m.render(); })
      .catch(function () { if (host) host.innerHTML = '<div class="empty">便签页加载失败，请联网后重试</div>'; });
  }
  function enterEditMode() {
    var host = $('editHost');
    if (!host.dataset.ready) host.innerHTML = '<div class="edit-loading">正在载入编辑功能…</div>';
    ensureLoaded('editor').then(function (m) { m.renderHome(); })
      .catch(function () { host.innerHTML = '<div class="empty">编辑模块加载失败<br>请联网后重新点「编辑」</div>'; });
  }
  function renderAll() {
    applyTheme(); renderHeader(); renderWeekstrip();
    if ($('btnToday')) $('btnToday').textContent = (S.ui.selectedDate === iso(new Date()) ? '本周' : '回今天');
    if (S.ui.view === 'day') renderDay();
    if (S.ui.view === 'week') renderGrid();
    if (S.ui.view === 'notes' && window.KBNotes) window.KBNotes.render();
    if (S.ui.view === 'edit' && window.KBEditor) window.KBEditor.refreshCourses();
  }

  /* 显示/隐藏节次列的下课时间：编辑页与设置面板两处开关共用，状态实时同步 */
  function setEndTime(v) {
    S.settings.showEndTime = !!v;
    save();
    Array.prototype.forEach.call(document.querySelectorAll('[data-pref="endTime"]'), function (el) {
      el.checked = S.settings.showEndTime;
    });
    renderGrid();
    toast(S.settings.showEndTime ? '已显示下课时间' : '已隐藏下课时间');
  }

  /* ---------- 截图底图（显示层；选图/解析在 importer.js） ---------- */
  function setOverlay(dataUrl, meta) {
    overlay = { src: dataUrl, opacity: 45, scale: 100, x: 0, y: 0, w: meta.w, h: meta.h };
    saveOverlay(); syncOverlay();
  }
  function clearOverlay() { overlay = null; alignMode = false; saveOverlay(); syncOverlay(); renderGrid(); }
  function startAlign() {
    alignMode = true;
    if (!gridWide) setGridWide(true, true);   // 截图底图本身较宽，对齐时自动切宽松
    switchView('week'); syncOverlay(); toast('已切到宽松视图，拖动底图对齐网格');
  }
  function syncOverlay() {
    var layer = $('overlayLayer'), img = $('overlayImg'), panel = $('alignPanel');
    if (!overlay) { layer.hidden = true; panel.hidden = true; layer.classList.remove('behind'); $('grid').classList.remove('see-through'); return; }
    layer.hidden = false; panel.hidden = false;
    layer.classList.toggle('behind', !alignMode);
    $('grid').classList.toggle('see-through', !alignMode);
    img.src = overlay.src;
    img.style.opacity = (overlay.opacity / 100).toFixed(2);
    img.style.transform = 'translate(' + overlay.x + 'px,' + overlay.y + 'px) scale(' + (overlay.scale / 100) + ')';
    img.style.pointerEvents = alignMode ? 'auto' : 'none';
    $('opacityRange').value = overlay.opacity; $('scaleRange').value = overlay.scale;
    $('alignNudge').hidden = !alignMode; $('btnAlignReset').hidden = !alignMode;
    $('btnAlignDone').textContent = alignMode ? '完成对齐 · 开始填课' : '重新拖动底图';
    $('alignTip').textContent = alignMode ? '拖动图片可移动；对齐后点网格空格子，照着截图填课。' : '底图已衬在网格下方，点空格子照着填课即可。';
  }
  function nudge(dir) {
    if (!overlay) return;
    if (dir === 'up') overlay.y -= 10;
    if (dir === 'down') overlay.y += 10;
    if (dir === 'left') overlay.x -= 10;
    if (dir === 'right') overlay.x += 10;
    saveOverlay(); syncOverlay();
  }

  /* ---------- 事件 ---------- */
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.onclick = function () { switchView(b.dataset.view); };
    });
    $('btnPrevWeek').onclick = function () { shiftWeek(-1); };
    $('btnNextWeek').onclick = function () { shiftWeek(1); };
    $('btnToday').onclick = goToday;
    if ($('btnBackToday')) $('btnBackToday').onclick = goToday;
    $('semesterLabel').onclick = openWeekPicker;
    $('btnExportImg').onclick = exportImage;
    $('weekstrip').onclick = function (e) {
      var b = e.target.closest('.day-chip'); if (!b) return;
      S.ui.selectedDate = b.dataset.date; save(); renderWeekstrip(); switchView('day');
    };

    $('grid').onclick = function (e) {
      var course = e.target.closest('.g-course');
      if (course) {
        var rec = slotCourses[course.dataset.slot];
        if (rec && rec.list.length > 1) { openSlotSheet(rec); return; }
        var one = rec && rec.list[0];
        if (one && one.__sticky) { var sn = findNote(one.id); if (sn) openStickyDetail(sn); return; }
        var c = S.courses.find(function (x) { return x.id === course.dataset.id; });
        if (c) openDetail(c, course.classList.contains('is-off'), lessonDate(displayedMonday(), c.day));
        return;
      }
      var cell = e.target.closest('.g-cell');
      if (cell) {
        var cd = Number(cell.dataset.day), cp = Number(cell.dataset.p);
        requestEdit({ day: cd, start: cp, end: Math.min(S.settings.periods.length, cp + 1), date: lessonDate(displayedMonday(), cd) });
      }
    };
    /* 今日页：长按 1.5s 标记 / 取消完成，触屏与鼠标通用；移动或提前松手即取消 */
    var lpTimer = null, lpItem = null, lpX = 0, lpY = 0, lpFired = false;
    var tl = $('timeline');
    function clearLP() {
      if (lpTimer) clearTimeout(lpTimer);
      lpTimer = null;
      if (lpItem) lpItem.classList.remove('is-pressing');
      lpItem = null;
    }
    tl.addEventListener('pointerdown', function (e) {
      var it = e.target.closest('.tl-sticky, .tl-deadline');
      if (!it) return;
      clearLP(); lpFired = false;
      lpItem = it; lpX = e.clientX; lpY = e.clientY;
      it.classList.add('is-pressing');
      lpTimer = setTimeout(function () {
        lpTimer = null; lpFired = true;
        it.classList.remove('is-pressing'); lpItem = null;
        var n = findNote(it.dataset.nid);
        if (!n) return;
        n.done = !n.done; n.updatedAt = Date.now();
        save(); renderAll();
        toast(n.done ? '已完成 · 再长按可恢复' : '已恢复');
        setTimeout(function () { lpFired = false; }, 500);
      }, 1500);
    });
    tl.addEventListener('pointermove', function (e) {
      if (lpItem && (Math.abs(e.clientX - lpX) > 10 || Math.abs(e.clientY - lpY) > 10)) clearLP();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { tl.addEventListener(ev, clearLP); });
    tl.addEventListener('contextmenu', function (e) {
      if (e.target.closest('.tl-sticky, .tl-deadline')) e.preventDefault();
    });
    $('timeline').onclick = function (e) {
      if (lpFired) { lpFired = false; return; }   // 长按后的合成 click 不打开详情
      var sn = e.target.closest('.tl-sticky, .tl-deadline');
      if (sn) { var n = findNote(sn.dataset.nid); if (n) openStickyDetail(n); return; }
      var item = e.target.closest('.tl-item'); if (!item) return;
      var c = S.courses.find(function (x) { return x.id === item.dataset.id; });
      if (c) openDetail(c, item.classList.contains('is-off'), S.ui.selectedDate);
    };
    if ($('btnAddSticky')) $('btnAddSticky').onclick = function () {
      requestSticky({ date: S.ui.selectedDate, start: 1, end: 2 });
    };
    $('btnFitGrid').onclick = function () { setGridWide(false); };
    $('btnWideGrid').onclick = function () { setGridWide(true); };
    updateWidthSeg();
    var rzTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(rzTimer);
      rzTimer = setTimeout(function () { layoutGrid(); sizeGridScroll(); }, 100);
    });
    $('btnOverlayToggle').onclick = function () { alignMode = !alignMode; syncOverlay(); };
    $('btnAlignDone').onclick = function () { alignMode = !alignMode; syncOverlay(); if (!alignMode) toast('现在点空格子，照着底图填课'); };
    $('btnAlignReset').onclick = function () { if (overlay) { overlay.x = 0; overlay.y = 0; overlay.scale = 100; overlay.opacity = 45; saveOverlay(); syncOverlay(); } };
    $('btnAlignRemove').onclick = function () { clearOverlay(); toast('底图已移除'); };
    $('alignNudge').onclick = function (e) { var b = e.target.closest('[data-nudge]'); if (b) nudge(b.dataset.nudge); };
    $('opacityRange').oninput = function () { if (overlay) { overlay.opacity = +this.value; $('overlayImg').style.opacity = (overlay.opacity / 100).toFixed(2); } };
    $('opacityRange').onchange = saveOverlay;
    $('scaleRange').oninput = function () { if (overlay) { overlay.scale = +this.value; $('overlayImg').style.transform = 'translate(' + overlay.x + 'px,' + overlay.y + 'px) scale(' + (overlay.scale / 100) + ')'; } };
    $('scaleRange').onchange = saveOverlay;

    $('detailBackdrop').onclick = closeDetail;

    // 底图拖动
    var img = $('overlayImg'), sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
    img.addEventListener('pointerdown', function (e) {
      if (!alignMode || !overlay) return;
      dragging = true; sx = e.clientX; sy = e.clientY; ox = overlay.x; oy = overlay.y;
      try { img.setPointerCapture(e.pointerId); } catch (err) { }
      e.preventDefault();
    });
    img.addEventListener('pointermove', function (e) {
      if (!dragging || !overlay) return;
      overlay.x = ox + e.clientX - sx; overlay.y = oy + e.clientY - sy;
      img.style.transform = 'translate(' + overlay.x + 'px,' + overlay.y + 'px) scale(' + (overlay.scale / 100) + ')';
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) { img.addEventListener(ev, function () { if (dragging) { dragging = false; saveOverlay(); } }); });

    initSwipe();
  }

  /* ---------- 对外接口（供按需加载的模块使用） ---------- */
  var KB = {
    version: APP_VERSION,
    get state() { return S; },
    setState: function (o) { S = o; },
    save: save, markDeleted: markDeleted, $: $, esc: esc, toast: toast, uid: uid,
    currentTerm: currentTerm, termOf: termOf, switchTerm: switchTerm, createTerm: createTerm,
    renameTerm: renameTerm, updateTermMeta: updateTermMeta, deleteTerm: deleteTerm,
    DAY_NAMES: DAY_NAMES, THEME_COLORS: THEME_COLORS,
    colorIndex: colorIndex, applies: applies, repeatLabel: repeatLabel, coursesOn: coursesOn,
    parseRanges: parseRanges, normalizeRanges: normalizeRanges, rangeValue: rangeValue, rangeLabel: rangeLabel,
    hasRanges: hasRanges, parityOf: parityOf,
    defaultPeriods: defaultPeriods,
    periodAt: periodAt, minutes: minutes, nowMin: nowMin, timeRange: timeRange, humanDur: humanDur,
    iso: iso, parseISO: parseISO, addDays: addDays, mondayOf: mondayOf,
    weekOf: weekOf, currentWeek: currentWeek, displayedMonday: displayedMonday, dayOfWeek: dayOfWeek,
    demoCourses: demoCourses,
    applyTheme: applyTheme, renderAll: renderAll, renderHeader: renderHeader, renderWeekstrip: renderWeekstrip,
    renderGrid: renderGrid, renderDay: renderDay, switchView: switchView, closeDetail: closeDetail,
    layoutGrid: layoutGrid, sizeGridScroll: sizeGridScroll, setGridWide: setGridWide, setEndTime: setEndTime,
    EX_TYPES: EX_TYPES, exceptionOn: exceptionOn, exBadge: exBadge, exNote: exNote,
    shortDate: shortDate, lessonDate: lessonDate,
    notesOn: notesOn, notesInWeek: notesInWeek, findNote: findNote, STICKY_COLOR: STICKY_COLOR,
    NOTE_KINDS: NOTE_KINDS, noteKind: noteKind, notesByKind: notesByKind,
    deadlinesFor: deadlinesFor, isOverdue: isOverdue, hasNoteOn: hasNoteOn,
    stickyAsCourse: stickyAsCourse, stickyTime: stickyTime, stickyStart: stickyStart,
    locateSticky: locateSticky, alignSticky: alignSticky, timeToPeriod: timeToPeriod,
    openStickyDetail: openStickyDetail, requestSticky: requestSticky,
    get gridWide() { return gridWide; },
    shownWeek: shownWeek, shiftWeek: shiftWeek, shiftDay: shiftDay, goToday: goToday, openWeekPicker: openWeekPicker,
    exportImage: exportImage, closeWeekPicker: closeWeekPicker,
    openDetail: openDetail, requestEdit: requestEdit, requestSticky: requestSticky,
    ensureLoaded: ensureLoaded, ensureCss: ensureCss,
    get overlay() { return overlay; }, setOverlay: setOverlay, clearOverlay: clearOverlay,
    startAlign: startAlign, syncOverlay: syncOverlay,
    addCourses: function (rows) {
      rows.forEach(function (r) {
        var c = { id: uid(), note: '', color: colorIndex(r.name || '') };
        for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k];
        S.courses.push(c);
      });
      save(); renderAll();
    },
    resetAll: function () {
      // 清空也要留下墓碑，否则另一端同步时会把清掉的课程和便签又推回来
      (S.courses || []).forEach(function (c) { markDeleted(c.id); });
      (S.notes || []).forEach(function (n) { markDeleted(n.id); });
      var tombs = (S.tombstones || []).slice();
      S = defaults(); S.tombstones = tombs;
      overlay = null; alignMode = false;
      save(); saveOverlay(); applyTheme(); renderAll(); syncOverlay();
    }
  };
  window.KB = KB;

  /* 已启用同步的设备，启动时就载入同步模块。
     否则只有打开设置页才会 ensureLoaded('sync')，页面重开后改课程/便签
     时 save() 找不到 KBSync，改动压根不会推送，另一端自然永远看不到。 */
  function bootSync() {
    try {
      var c = JSON.parse(localStorage.getItem('sukebiao.sync.v1') || 'null');
      if (!c || !c.enabled || !c.code) return;
      setTimeout(function () { ensureLoaded('sync').catch(function () { }); }, 0);
    } catch (e) { }
  }

  /* 自愈：检查缓存里的 core.js 版本是否与缓存名尾号一致。
     若曾因升级时部分文件回退旧缓存造成「假升级」（新功能已生效、版本号还是旧的），
     删掉被污染的缓存并触发重装，让下一次打开重新拉齐全部文件。 */
  function healCache(reg) {
    if (!('caches' in window)) return;
    try {
      caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return /^sukebiao-v\d+$/.test(k); }).map(function (k) {
          return caches.open(k).then(function (c) {
            return c.match('./core.js').then(function (r) {
              return r && r.text().then(function (t) {
                if (t.indexOf("APP_VERSION = '" + k.replace('sukebiao-', '') + "'") < 0) return caches.delete(k);
              });
            });
          });
        }));
      }).then(function (res) {
        if (res.some(Boolean) && reg) { try { reg.update(); } catch (e) { } }
      }).catch(function () { });
    } catch (e) { }
  }

  /* ---------- 启动 ---------- */
  function init() {
    // 先注册 SW：即使下面界面渲染出错，联网时也能把缓存补齐，下次可自愈
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      try {
        // 已有 controller 说明是「旧版在运行」；新版接管时自动重载一次，
        // 不用再手动划掉应用。首次安装（controller 为空）不重载。
        var hadController = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (!hadController || window.__kbReloaded) return;
          window.__kbReloaded = true;
          location.reload();
        });
        navigator.serviceWorker.register('sw.js').then(function (reg) {
          if (!reg) return;
          // 显式检查更新，不依赖浏览器可能长达 24 小时的检查节流
          try { reg.update(); } catch (e) { }
          healCache(reg);
        }).catch(function () { });
      } catch (e) { }
    }
    try {
      if (new URLSearchParams(location.search).get('demo') === '1' && !S.courses.length) { S.courses = demoCourses(); save(); }
      // 每次打开都从「今天」页开始，不记住上次停留的视图；日期和周次也回到真正的今天
      S.ui.view = 'day';
      S.ui.offset = 0;
      S.ui.selectedDate = iso(new Date());
      applyTheme(); bind(); switchView('day'); renderAll(); syncOverlay();
      bootSync();
      if (periodsJustMigrated) {
        save();
        setTimeout(function () { toast('已按截图更新上课时段（12 小节）'); }, 700);
      }
      setInterval(function () { if (S.ui.view === 'day') renderDay(); }, 60000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) renderAll(); });
    } catch (e) {
      if (window.__kbFail) window.__kbFail('核心脚本执行出错：' + (e && e.message ? e.message : String(e)));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
