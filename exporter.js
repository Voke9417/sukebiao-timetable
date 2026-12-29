/* 素课表 · 课表图片导出（点「导出图片」才下载，不引入任何第三方库）
   导出统一采用浅色纸感配色，夜间主题下也能清晰转发 / 打印。 */
(function () {
  'use strict';
  var KB, opts = null, dataUrl = '';
  var PAPER = {
    bg: '#F7F6F2', surface: '#FFFFFF', line: '#DFDCD4', lineSoft: '#EBE8E1',
    text: '#303635', sub: '#555D5B', muted: '#7D8581',
    accent: '#647A74', accentSoft: '#E5EDE9'
  };
  var COLORS = ['#8FA9B6', '#93AC90', '#BE9F9B', '#BDAE8C', '#A29AB4', '#94A79C'];
  var FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
  var CSS = [
    '.exp-head{display:flex;align-items:center;justify-content:space-between;padding:8px 18px 10px;border-bottom:1px solid var(--line-soft);flex:none;}',
    '.exp-head h2{font-size:15px;font-weight:600;}',
    '.exp-close{font-size:24px;color:var(--muted);line-height:1;width:30px;height:30px;}',
    '.exp-body{overflow-y:auto;padding:12px 18px 6px;flex:1;min-height:0;-webkit-overflow-scrolling:touch;}',
    '.exp-opts{display:flex;flex-wrap:wrap;gap:8px 16px;margin-bottom:12px;}',
    '.exp-opts label{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--text-2);cursor:pointer;}',
    '.exp-opts input{accent-color:var(--accent);margin:0;}',
    '.exp-preview{background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:8px;text-align:center;}',
    '.exp-preview img{display:block;width:100%;height:auto;max-height:44vh;object-fit:contain;object-position:top;background:#fff;border-radius:6px;}',
    '.exp-tip{font-size:10px;color:var(--muted);line-height:1.7;margin-top:9px;}',
    '.exp-foot{display:flex;gap:10px;padding:12px 18px calc(env(safe-area-inset-bottom) + 14px);border-top:1px solid var(--line-soft);flex:none;}',
    '.exp-foot .btn{flex:1;}'
  ].join('\n');

  function init(core) { KB = core; }
  function $(id) { return document.getElementById(id); }

  /* ---------- 绘图小工具 ---------- */
  function rgb(h) {
    if (h.charAt(0) === '#') {
      var s = h.slice(1);
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    }
    var m = h.match(/[\d.]+/g) || [140, 140, 140];
    return [+m[0], +m[1], +m[2]];
  }
  function mix(a, b, t) {
    var x = rgb(a), y = rgb(b);
    return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' +
      Math.round(x[1] + (y[1] - x[1]) * t) + ',' +
      Math.round(x[2] + (y[2] - x[2]) * t) + ')';
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    text = String(text || '');
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ctx.measureText(cur + ch).width > maxW && cur) {
        lines.push(cur); cur = ch;
        if (lines.length === maxLines) break;
      } else cur += ch;
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length === maxLines && lines.join('').length < text.length) {
      var last = lines[maxLines - 1];
      while (last && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }
  function two(n) { return n < 10 ? '0' + n : String(n); }
  function md(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }

  /* ---------- 生成图片 ---------- */
  function draw() {
    var st = KB.state.settings, cs = KB.state.courses;
    var week = KB.shownWeek(), mon = KB.displayedMonday(), today = KB.iso(new Date());
    var n = opts.weekend ? 7 : 5, P = st.periods.length;
    var W = 760, PAD = 26, timeW = 62, topH = 112, headH = 54, rowH = 74, footH = 56;
    var gridLeft = PAD + timeW;
    var colW = (W - PAD * 2 - timeW) / n;
    var H = topH + headH + P * rowH + footH;
    var SCALE = 2;

    var canvas = document.createElement('canvas');
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    var c = canvas.getContext('2d');
    c.scale(SCALE, SCALE);
    c.textBaseline = 'top';

    c.fillStyle = PAPER.bg; c.fillRect(0, 0, W, H);

    /* 标题 */
    c.fillStyle = PAPER.accent;
    roundRect(c, PAD, 26, 26, 26, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.82)';
    [[31, 31, 5, 5], [40, 31, 5, 5], [31, 40, 5, 5], [40, 40, 5, 5]].forEach(function (a) {
      c.globalAlpha = a[0] === 31 && a[1] === 31 ? .95 : .55;
      c.fillRect(a[0], a[1], a[2], a[3]);
    });
    c.globalAlpha = 1;
    c.textAlign = 'left'; c.fillStyle = PAPER.text; c.font = '600 21px ' + FONT;
    var term = KB.currentTerm ? KB.currentTerm() : null;
    c.fillText((term ? term.name + ' · ' : '课表 · ') + '第 ' + week + ' 周', PAD + 36, 24);
    var sun = KB.addDays(mon, n - 1);
    c.font = '12px ' + FONT; c.fillStyle = PAPER.sub;
    c.fillText(mon.getFullYear() + ' 年 ' + md(mon) + ' – ' + md(sun) + ' · 共 ' + st.weeks + ' 周', PAD + 36, 55);
    var activeCount = cs.filter(function (x) { return x.day <= n && KB.applies(x, week); }).length;
    var noteCount = KB.notesInWeek(mon).filter(function (x) { return KB.dayOfWeek(KB.parseISO(x.date)) <= n; }).length;
    c.textAlign = 'right'; c.fillStyle = PAPER.muted; c.font = '11px ' + FONT;
    c.fillText('本周 ' + activeCount + ' 门课' + (noteCount ? ' · ' + noteCount + ' 便利贴' : '') + ' · 素课表', W - PAD, 34);
    c.strokeStyle = PAPER.line; c.lineWidth = 1;
    c.beginPath(); c.moveTo(PAD, topH - 12.5); c.lineTo(W - PAD, topH - 12.5); c.stroke();

    /* 表头 */
    for (var d = 0; d < n; d++) {
      var date = KB.addDays(mon, d), x = gridLeft + d * colW;
      if (KB.iso(date) === today) { c.fillStyle = PAPER.accentSoft; c.fillRect(x, topH, colW, headH + P * rowH); }
      c.textAlign = 'center';
      c.fillStyle = KB.iso(date) === today ? PAPER.accent : PAPER.text;
      c.font = '600 13px ' + FONT;
      c.fillText('周' + KB.DAY_NAMES[d], x + colW / 2, topH + 11);
      c.fillStyle = PAPER.muted; c.font = '10px ' + FONT;
      c.fillText(md(date), x + colW / 2, topH + 31);
    }
    c.textAlign = 'center'; c.fillStyle = PAPER.muted; c.font = '10px ' + FONT;
    c.fillText('节次', PAD + timeW / 2, topH + 20);

    /* 网格 */
    c.strokeStyle = PAPER.line; c.lineWidth = 1;
    c.beginPath();
    c.moveTo(gridLeft, topH - .5); c.lineTo(W - PAD, topH - .5);
    c.moveTo(gridLeft, topH + headH - .5); c.lineTo(W - PAD, topH + headH - .5);
    c.stroke();
    c.strokeStyle = PAPER.lineSoft;
    c.beginPath();
    for (var gx = 0; gx <= n; gx++) {
      var vx = gridLeft + gx * colW + .5;
      c.moveTo(vx, topH); c.lineTo(vx, topH + headH + P * rowH);
    }
    for (var p = 1; p <= P; p++) {
      var hy = topH + headH + p * rowH - .5;
      c.moveTo(gridLeft, hy); c.lineTo(W - PAD, hy);
    }
    c.stroke();
    c.strokeStyle = PAPER.line;
    c.beginPath(); c.moveTo(gridLeft + .5, topH); c.lineTo(gridLeft + .5, topH + headH + P * rowH); c.stroke();

    /* 节次时间列 */
    for (var i = 0; i < P; i++) {
      var y = topH + headH + i * rowH;
      c.textAlign = 'center';
      c.fillStyle = PAPER.text; c.font = '600 12px ' + FONT;
      c.fillText(String(i + 1), PAD + timeW / 2, y + 22);
      c.fillStyle = PAPER.sub; c.font = '10px ' + FONT;
      c.fillText(st.periods[i].start, PAD + timeW / 2, y + 38);
      if (st.showEndTime !== false) {
        c.globalAlpha = .72; c.fillStyle = PAPER.muted; c.font = '9px ' + FONT;
        c.fillText(st.periods[i].end, PAD + timeW / 2, y + 54);
        c.globalAlpha = 1;
      }
    }

    /* 课程块 + 便利贴：与周表一致地合并同格槽位，便利贴按日期只落在那一格 */
    var slots = {};
    cs.forEach(function (x) {
      if (x.day > n) return;
      var k = x.day + '|' + x.start + '|' + x.end;
      (slots[k] = slots[k] || []).push(x);
    });
    KB.notesInWeek(mon).forEach(function (sn) {
      var sc = KB.stickyAsCourse(sn);
      if (sc.day > n) return;
      var k = sc.day + '|' + sc.start + '|' + sc.end;
      (slots[k] = slots[k] || []).push(sc);
    });
    var hasOff = false, hasEv = false, hasSticky = false;
    Object.keys(slots).forEach(function (k) {
      var a = k.split('|'), day = +a[0], from = +a[1], to = +a[2];
      var arr = slots[k];
      var cs2 = arr.filter(function (x) { return !x.__sticky; });
      var ss = arr.filter(function (x) { return x.__sticky; });
      var active = cs2.filter(function (x) { return KB.applies(x, week); });
      var exDate = KB.iso(KB.addDays(mon, day - 1));
      var show = [];
      if (active.length) show = active.map(function (x) { return { c: x, off: false, ex: KB.exceptionOn(x, exDate) }; });
      else if (opts.showOff && st.showOffWeek && cs2.length) {
        show = [{ c: cs2[0], off: true, more: cs2.length - 1, ex: KB.exceptionOn(cs2[0], exDate) }]; hasOff = true;
      }
      if (ss.length) {
        hasSticky = true;
        ss.forEach(function (x) { show.push({ c: x, off: false, sticky: true }); });
      }
      if (!show.length) return;
      if (show.some(function (o) { return !!o.ex; })) hasEv = true;
      var s = Math.max(1, Math.min(P, from)), e = Math.max(s, Math.min(P, to));
      var bx = gridLeft + (day - 1) * colW + 3;
      var by = topH + headH + (s - 1) * rowH + 3;
      var bh = (e - s + 1) * rowH - 6;
      drawSlot(c, show, bx, by, colW - 6, bh);
    });

    /* 页脚 */
    var now = new Date();
    c.textAlign = 'left'; c.fillStyle = PAPER.muted; c.font = '11px ' + FONT;
    c.fillText('素课表 · 生成于 ' + now.getFullYear() + '/' + (now.getMonth() + 1) + '/' + now.getDate(), PAD, H - 34);
    if (hasEv || hasOff || hasSticky) {
      c.textAlign = 'right';
      var legend = [];
      if (hasEv) legend.push('角标 = 临时调整');
      if (hasSticky) legend.push('✦ = 便利贴（仅当天）');
      else if (hasOff) legend.push('虚线淡块 = 本周不上');
      c.fillText(legend.join(' · '), W - PAD, H - 34);
    }
    return canvas.toDataURL('image/png');
  }

  /* 同一时段多门课：纵向平分页格高度，保持文字占满整列宽度，不并排挤成竖排 */
  function drawSlot(c, list, x, y, w, h) {
    if (list.length === 1) { drawCourse(c, list[0], x, y, w, h, false); return; }
    c.save();
    roundRect(c, x, y, w, h, 7);
    c.fillStyle = list[0].sticky ? '#F4EBD2' : mix(COLORS[(list[0].c.color || 0) % 6], PAPER.surface, .74);
    c.fill();
    c.strokeStyle = PAPER.line; c.lineWidth = 1; c.stroke();
    var pad = 5, each = (h - pad * 2) / list.length;
    list.forEach(function (o, i) {
      if (i) {
        c.strokeStyle = PAPER.line; c.beginPath();
        c.moveTo(x + 6, y + pad + i * each); c.lineTo(x + w - 6, y + pad + i * each); c.stroke();
      }
      drawCourse(c, o, x + pad, y + pad + i * each + 2, w - pad * 2 - 4, each - 4, true);
    });
    c.restore();
  }

  function drawCourse(c, o, x, y, w, h, noBox) {
    var course = o.c, sticky = !!course.__sticky;
    var col = sticky ? '#D9C48C' : COLORS[(course.color || 0) % 6];
    c.save();
    if (o.off) c.globalAlpha = .6;
    if (o.ex && o.ex.type === 'off') c.globalAlpha = .62;
    if (!noBox) {
      roundRect(c, x, y, w, h, 7);
      c.fillStyle = sticky ? '#FAF2DC' : (o.off ? 'rgba(255,255,255,.6)' : mix(col, PAPER.surface, .4));
      c.fill();
      if (o.off || sticky) {
        c.setLineDash([4, 3]); c.strokeStyle = col; c.lineWidth = 1; c.stroke(); c.setLineDash([]);
        if (sticky) { c.save(); roundRect(c, x, y, w, h, 7); c.clip(); c.fillStyle = col; c.fillRect(x, y, 4, h); c.restore(); }
      } else {
        c.strokeStyle = mix(col, PAPER.surface, .14); c.lineWidth = 1; c.stroke();
        c.save(); roundRect(c, x, y, w, h, 7); c.clip();
        c.fillStyle = col; c.fillRect(x, y, 4, h); c.restore();
      }
    } else {
      c.fillStyle = col;
      roundRect(c, x, y + 1, 3, Math.max(8, Math.min(h - 2, 24)), 1.5); c.fill();
    }
    var hasBar = !!(o.ex && !noBox);   // 顶部横条角标，与 App 内周表一致
    var tx = x + (noBox ? 9 : 10), maxW = Math.max(20, w - (noBox ? 15 : 17));
    var cy = y + (hasBar ? 21 : (noBox ? 3 : 7));
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillStyle = sticky ? '#6B5730' : PAPER.text; c.font = '600 13px ' + FONT;
    var name = (sticky ? '✦ ' : '') + (course.name || '课程') + (o.more ? ' +' + o.more : '');
    var nameMax = Math.max(1, Math.min(noBox ? 2 : 3, Math.floor((h - (hasBar ? 32 : (noBox ? 8 : 16))) / 15)));
    wrapLines(c, name, maxW, nameMax).forEach(function (line) {
      c.fillText(line, tx, cy);
      if (o.ex && o.ex.type === 'off') {
        c.fillStyle = '#A4615A';
        c.fillRect(tx, cy + 7, Math.min(c.measureText(line).width, maxW), 1);
        c.fillStyle = PAPER.text;
      }
      cy += 15;
    });

    c.font = '11px ' + FONT; c.fillStyle = PAPER.sub;
    var smalls = [];
    if (sticky) {
      smalls.push({ t: '便利贴 · 仅 ' + course.date.slice(5).replace('-', '/'), sk: true });
      if (course.time) smalls.push({ t: '◷ ' + course.time });
    }
    if (o.ex) smalls.push({ t: (o.ex.type === 'off' ? '⊘ ' : '⌁ ') + (o.ex.note || KB.EX_TYPES[o.ex.type]), ev: true });
    if (course.location) smalls.push({ t: '· ' + course.location });
    if (course.teacher) smalls.push({ t: '· ' + course.teacher });
    if (opts.note && course.note) smalls.push({ t: '· 备注 ' + course.note });
    // 组合规则拆行并用小字号，保证「6-10、12-17周」和「单周」都不被裁
    var tag = sticky ? '' : KB.repeatLabel(course);
    if (tag) tag.split(' · ').forEach(function (b) { smalls.push({ t: b, tiny: true }); });
    var left = Math.max(0, Math.floor((y + h - 3 - cy) / 14));
    smalls.slice(0, left).forEach(function (o2) {
      c.font = (o2.tiny ? '9px ' : '11px ') + FONT;
      c.fillStyle = o2.ev ? (o.ex.type === 'off' ? '#A4615A' : '#3F7885')
        : o2.sk ? '#9A7B3C' : (o2.tiny ? PAPER.muted : PAPER.sub);
      c.fillText(wrapLines(c, o2.t, maxW, 1)[0] || '', tx, cy); cy += 14;
    });
    if (o.off && !noBox && !o.ex) {
      c.fillStyle = PAPER.muted; c.font = '10px ' + FONT; c.textAlign = 'right';
      c.fillText('休', x + w - 6, y + 6);
    }
    if (hasBar) {
      c.save();
      c.globalAlpha = 1;                 // 角标保持醒目，不跟着停课块一起淡化
      c.save();
      roundRect(c, x, y, w, 22, 7); c.clip();
      c.fillStyle = o.ex.type === 'off' ? '#A4615A' : '#3F7885';
      c.fillRect(x, y, w, 14);
      c.restore();
      c.fillStyle = '#FFFFFF'; c.font = '600 9px ' + FONT;
      c.textAlign = 'right'; c.textBaseline = 'middle';
      c.fillText(o.ex.type === 'off' ? '停课' : '线上', x + w - 8, y + 7.5);
      c.textAlign = 'left'; c.textBaseline = 'top';
      c.restore();
    }
    c.restore();
  }

  /* ---------- 弹层 ---------- */
  function ensureSheet() {
    if ($('expSheet')) return;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="sheet-backdrop" id="expBackdrop" hidden></div>' +
      '<section class="sheet" id="expSheet" aria-label="导出课表图片" hidden>' +
      '<div class="sheet-handle"></div>' +
      '<div class="exp-head"><h2>导出课表图片</h2>' +
      '<button type="button" class="exp-close" id="expClose" aria-label="关闭">×</button></div>' +
      '<div class="exp-body">' +
      '<div class="exp-opts">' +
      '<label><input type="checkbox" id="expWeekend"> 含周末</label>' +
      '<label><input type="checkbox" id="expNote"> 含备注</label>' +
      '<label><input type="checkbox" id="expOff"> 含本周不上的课</label></div>' +
      '<div class="exp-preview"><img id="expPreview" alt="课表图片预览"></div>' +
      '<p class="exp-tip">图片为浅色纸感版，适合转发和打印。长按预览图可直接保存；「分享」会调用系统分享面板。</p>' +
      '</div>' +
      '<div class="exp-foot"><button type="button" class="btn btn-ghost" id="expSave">保存图片</button>' +
      '<button type="button" class="btn btn-primary" id="expShare">分享</button></div></section>';
    document.body.appendChild(wrap);
    $('expBackdrop').onclick = close;
    $('expClose').onclick = close;
    $('expSave').onclick = save;
    $('expShare').onclick = share;
    [['expWeekend', 'weekend'], ['expNote', 'note'], ['expOff', 'showOff']].forEach(function (pair) {
      $(pair[0]).onchange = function () { opts[pair[1]] = this.checked; render(); };
    });
  }
  function render() {
    try {
      dataUrl = draw();
      $('expPreview').src = dataUrl;
    } catch (e) {
      $('expPreview').removeAttribute('src');
      KB.toast('图片生成失败：' + (e && e.message ? e.message : '未知错误'));
    }
  }
  function open() {
    ensureSheet();
    var st = KB.state.settings;
    opts = { weekend: !!st.weekend, note: true, showOff: !!st.showOffWeek };
    $('expWeekend').checked = opts.weekend;
    $('expNote').checked = opts.note;
    $('expOff').checked = opts.showOff;
    $('expBackdrop').hidden = false; $('expSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    render();
  }
  function close() {
    $('expBackdrop').hidden = true; $('expSheet').hidden = true;
    document.body.style.overflow = '';
  }
  function filename() { return '课表-第' + KB.shownWeek() + '周.png'; }
  function toFile() {
    var parts = dataUrl.split(','), mime = /:(.*?);/.exec(parts[0])[1];
    var bin = atob(parts[1]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], filename(), { type: mime });
  }
  function save() {
    if (!dataUrl) return;
    var a = document.createElement('a');
    a.href = dataUrl; a.download = filename();
    document.body.appendChild(a); a.click(); a.remove();
    KB.toast('图片已生成 · 若未自动下载，长按预览图保存');
  }
  function share() {
    if (!dataUrl) return;
    try {
      var f = toFile();
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: filename().replace('.png', '') }).catch(function () { });
        return;
      }
    } catch (e) { }
    KB.toast('此浏览器不支持直接分享，长按预览图即可保存或转发');
  }

  window.KBExporter = { init: init, open: open };
})();
