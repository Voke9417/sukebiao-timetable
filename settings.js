/* 素课表 · 学期 / 时段 / 配色 / 备份（点开才加载） */
(function () {
  'use strict';
  var KB;
  var THEMES = [
    ['warm', '暖灰', 'sw-warm'], ['cool', '雾蓝', 'sw-cool'], ['sage', '鼠尾草', 'sw-sage'],
    ['clay', '陶土', 'sw-clay'], ['mist', '灰紫', 'sw-mist'], ['night', '夜间', 'sw-night']
  ];
  var P12 = null, PRESETS = [];

  function init(core) {
    KB = core;
    // 与查阅内核共用同一份「截图时段」，不在两处各写一遍
    P12 = KB.defaultPeriods().map(function (p) { return [p.start, p.end]; });
    PRESETS = [
      ['12 小节 · 截图', P12],
      ['10 小节', P12.slice(0, 10)],
      ['5 大节 · 90 分钟', [['08:00', '09:40'], ['10:00', '11:40'], ['14:00', '15:40'], ['16:00', '17:40'], ['19:00', '20:40']]]
    ];
  }
  function $(id) { return document.getElementById(id); }
  function st() { return KB.state.settings; }

  function render(slot) {
    slot.innerHTML = '<div class="subpanel">' +
      '<div class="card"><h3>学期管理 <button type="button" class="chip chip-primary" id="btnNewTerm">＋ 新建学期</button></h3>' +
      '<div id="termList"></div>' +
      '<div id="termForm" hidden>' +
      '<label class="field"><span>学期名称</span><input type="text" id="termName" placeholder="如：2027 春季学期" maxlength="24"></label>' +
      '<div class="field-grid">' +
      '<label class="field"><span>第 1 周的周一</span><input type="date" id="termStart"></label>' +
      '<label class="field"><span>总周数</span><input type="number" id="termWeeks" min="1" max="30"></label></div>' +
      '<label class="field field-switch"><span>复制当前学期的课程</span><input type="checkbox" id="termCopy" class="switch"></label>' +
      '<div class="row-actions" style="margin-top:6px"><button type="button" class="btn btn-ghost" id="btnTermCancel">取消</button>' +
      '<button type="button" class="btn btn-primary" id="btnTermCreate">创建并切换</button></div></div>' +
      '<p class="tip">不同学期的课程与便签分别保存，点学期名即可切换。当前学期就是正在查看的那一个。</p></div>' +

      '<div class="card"><h3>当前学期设置</h3>' +
      '<label class="field"><span>第 1 周的周一</span><input type="date" id="setStart"></label>' +
      '<label class="field"><span>本学期总周数</span><input type="number" id="setWeeks" min="1" max="30" step="1"></label>' +
      '<p class="tip" id="semesterTip"></p></div>' +

      '<div class="card"><h3>配色方案</h3>' +
      '<div class="theme-picker" id="themePicker">' + THEMES.map(function (t) {
        return '<button type="button" data-theme="' + t[0] + '"><i class="sw ' + t[2] + '"></i>' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<p class="tip">6 套方案都是低饱和灰调，课程色板随方案一起换；夜间方案降低亮度，晚上看不刺眼。</p></div>' +

      '<div class="card"><h3>上课时段 <button type="button" class="chip" id="btnEditPeriods">编辑</button></h3>' +
      '<label class="field field-switch"><span>周表显示下课时间</span><input type="checkbox" id="setEndTime" data-pref="endTime" class="switch"' + (st().showEndTime !== false ? ' checked' : '') + '></label>' +
      '<div class="period-list" id="periodList"></div>' +
      '<div class="period-editor" id="periodEditor" hidden></div>' +
      '<div class="preset-row" id="presetRow" hidden>' + PRESETS.map(function (p, i) {
        return '<button type="button" class="chip" data-preset="' + i + '">' + p[0] + '</button>';
      }).join('') + '</div>' +
      '<div class="row-actions" id="periodActions" hidden><button type="button" class="btn btn-ghost" id="btnPeriodCancel">取消</button>' +
      '<button type="button" class="btn btn-primary" id="btnPeriodSave">保存时段</button></div>' +
      '<p class="tip">默认已按你的课表截图设为 12 小节（晚课 18:30 开始）。改完节数会自动把已有课程限制在新范围内，不会丢课。关掉上面的开关后，周表节次列和导出的图片只显示上课时间；长按 / 悬停节次格仍能看到完整时段。</p></div>' +

      '<div class="card"><h3>数据</h3><div class="row-actions wrap" style="margin-top:0">' +
      '<button type="button" class="btn btn-ghost" id="btnDemo">载入示例课表</button>' +
      '<button type="button" class="btn btn-ghost" id="btnExport">导出备份</button>' +
      '<button type="button" class="btn btn-ghost" id="btnImportJson">恢复备份</button>' +
      '<button type="button" class="btn btn-danger" id="btnClearAll">清空全部</button>' +
      '<input type="file" id="jsonInput" accept="application/json,.json" hidden></div>' +
      '<p class="tip" id="storageTip"></p></div>' +
      '<div id="syncHost"></div>' +
      '<p class="footer-note">默认只存在这台设备 · 开启同步后课程与便签会加密上传 · 无账号 · 无追踪<br>添加到主屏幕后可像 App 一样全屏打开</p></div>';

    $('setStart').value = st().start;
    $('setWeeks').value = st().weeks;
    refreshTerms();
    refreshSemesterTip();
    renderPeriodList();
    refreshStorage();
    syncThemeButtons();
    bind();
    KB.ensureLoaded('sync').then(function (m) { m.render('syncHost'); })
      .catch(function () { var h = $('syncHost'); if (h) h.innerHTML = '<div class="card"><p class="tip">同步模块加载失败，联网后重开设置页即可。</p></div>'; });
  }

  function refreshSemesterTip() {
    var sd = KB.parseISO(st().start), t = KB.currentTerm();
    $('semesterTip').textContent = (t ? t.name + '：' : '') + '学期从 ' + KB.iso(sd) +
      ' 开始，共 ' + st().weeks + ' 周；今天是第 ' + KB.currentWeek() + ' 周。单双周按这个起始日推算。';
  }
  function refreshTerms() {
    var list = $('termList'); if (!list) return;
    var terms = KB.state.terms || [];
    list.innerHTML = terms.map(function (t) {
      var a = (KB.state.termArchive || {})[t.id] || {};
      var count = (t.id === KB.state.termId ? (KB.state.courses || []) : (a.courses || [])).length;
      var active = t.id === KB.state.termId;
      return '<div class="course-row term-row' + (active ? ' is-active' : '') + '" data-id="' + KB.esc(t.id) + '">' +
        '<button type="button" class="cr-main term-switch" data-act="switch">' +
        '<b>' + KB.esc(t.name) + (active ? '<span class="term-now">当前</span>' : '') + '</b>' +
        '<small>' + KB.esc(t.start) + ' 起 · 共 ' + t.weeks + ' 周 · ' + count + ' 门课</small></button>' +
        '<button type="button" class="cr-btn" data-act="rename">改名</button>' +
        '<button type="button" class="cr-del" data-act="del" aria-label="删除">×</button></div>';
    }).join('');
    list.onclick = function (e) {
      var row = e.target.closest('.term-row'); if (!row) return;
      var t = KB.termOf(row.dataset.id); if (!t) return;
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'switch') {
        KB.switchTerm(t.id); refreshTerms();
        $('setStart').value = st().start; $('setWeeks').value = st().weeks; refreshSemesterTip();
      } else if (act === 'rename') {
        var name = window.prompt('学期名称', t.name);
        if (name && KB.renameTerm(t.id, name)) refreshTerms();
      } else if (act === 'del') {
        if (!window.confirm('删除学期「' + t.name + '」及其课程与便签？此操作无法撤销。')) return;
        if (KB.deleteTerm(t.id)) {
          refreshTerms(); $('setStart').value = st().start; $('setWeeks').value = st().weeks; refreshSemesterTip();
        }
      }
    };
  }
  function syncTermFields() {
    $('setStart').value = st().start; $('setWeeks').value = st().weeks;
    refreshTerms(); refreshSemesterTip();
  }
  function refreshStorage() {
    var size = 0; try { size = new Blob([JSON.stringify(KB.state)]).size; } catch (e) { }
    $('storageTip').textContent = KB.state.courses.length + ' 门课程 · ' + (KB.state.notes || []).length + ' 条便签 · 约 ' + (size / 1024).toFixed(1) + ' KB 本地数据' + (KB.overlay ? ' · 已存 1 张底图' : '');
  }
  function syncThemeButtons() {
    Array.prototype.forEach.call($('themePicker').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.theme === st().theme); });
  }
  function renderPeriodList() {
    $('periodList').innerHTML = st().periods.map(function (p, i) {
      return '<div class="period-item"><b>第 ' + (i + 1) + ' 节</b><span>' + KB.esc(p.start) + '–' + KB.esc(p.end) + '</span></div>';
    }).join('');
  }

  function openPeriodEditor() {
    var h = st().periods.map(function (p, i) {
      return '<div class="pe-row"><span>' + (i + 1) + '</span><input type="time" data-k="start" data-i="' + i + '" value="' + KB.esc(p.start) + '">' +
        '<input type="time" data-k="end" data-i="' + i + '" value="' + KB.esc(p.end) + '"></div>';
    }).join('');
    h += '<div class="row-actions" style="grid-column:1/-1;margin-top:4px"><button type="button" class="btn btn-ghost" id="btnPMinus">− 减少一节</button>' +
      '<button type="button" class="btn btn-ghost" id="btnPPlus">＋ 增加一节</button></div>';
    $('periodEditor').innerHTML = h;
    $('periodEditor').hidden = false; $('presetRow').hidden = false; $('periodActions').hidden = false;
    $('btnEditPeriods').hidden = true; $('periodList').hidden = true;
  }
  function closePeriodEditor() {
    $('periodEditor').hidden = true; $('presetRow').hidden = true; $('periodActions').hidden = true;
    $('btnEditPeriods').hidden = false; $('periodList').hidden = false;
    renderPeriodList();
  }
  function collectPeriods() {
    var arr = st().periods.map(function (p) { return { start: p.start, end: p.end }; });
    Array.prototype.forEach.call($('periodEditor').querySelectorAll('input[data-k]'), function (inp) {
      var i = Number(inp.dataset.i);
      if (arr[i]) arr[i][inp.dataset.k] = inp.value || arr[i][inp.dataset.k];
    });
    return arr;
  }
  function savePeriods() {
    st().periods = collectPeriods();
    var P = st().periods.length;
    KB.state.courses.forEach(function (c) {
      c.start = Math.max(1, Math.min(P, c.start));
      c.end = Math.max(c.start, Math.min(P, c.end));
    });
    KB.save(); closePeriodEditor(); KB.renderAll(); KB.toast('上课时段已保存');
  }

  function bind() {
    $('setStart').onchange = function () {
      KB.updateTermMeta(KB.state.termId, this.value, st().weeks);
      syncTermFields(); KB.toast('学期起始已更新');
    };
    $('setWeeks').onchange = function () {
      var w = Math.max(1, Math.min(30, +this.value || 20));
      KB.updateTermMeta(KB.state.termId, st().start, w);
      this.value = st().weeks; syncTermFields();
    };
    $('btnNewTerm').onclick = function () {
      var f = $('termForm'); f.hidden = false;
      $('termName').value = '';
      $('termStart').value = st().start;
      $('termWeeks').value = st().weeks;
      $('termCopy').checked = false;
      $('termName').focus();
    };
    $('btnTermCancel').onclick = function () { $('termForm').hidden = true; };
    $('btnTermCreate').onclick = function () {
      var name = $('termName').value.trim();
      if (!name) { KB.toast('先填学期名称'); $('termName').focus(); return; }
      KB.createTerm({ name: name, start: $('termStart').value, weeks: $('termWeeks').value, copyCourses: $('termCopy').checked });
      $('termForm').hidden = true;
      syncTermFields();
    };
    $('themePicker').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      st().theme = b.dataset.theme; KB.save(); KB.applyTheme(); syncThemeButtons(); KB.toast('配色已切换');
    };
    $('setEndTime').onchange = function () { KB.setEndTime(this.checked); };
    $('btnEditPeriods').onclick = openPeriodEditor;
    $('btnPeriodCancel').onclick = closePeriodEditor;
    $('btnPeriodSave').onclick = savePeriods;
    $('periodEditor').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var cur = collectPeriods();
      if (b.id === 'btnPMinus' && cur.length > 1) cur.pop();
      if (b.id === 'btnPPlus' && cur.length < 16) cur.push({ start: cur[cur.length - 1].start, end: cur[cur.length - 1].end });
      st().periods = cur; openPeriodEditor();
    };
    $('presetRow').onclick = function (e) {
      var b = e.target.closest('[data-preset]'); if (!b) return;
      var p = PRESETS[Number(b.dataset.preset)];
      st().periods = p[1].map(function (x) { return { start: x[0], end: x[1] }; });
      openPeriodEditor(); KB.toast('已套用「' + p[0] + '」，记得点保存');
    };
    $('btnDemo').onclick = function () {
      if (KB.state.courses.length && !window.confirm('将追加 8 门示例课程到现有课表，继续？')) return;
      KB.addCourses(KB.demoCourses());
      refreshStorage(); KB.toast('示例课表已载入'); KB.switchView('week');
    };
    $('btnExport').onclick = exportJson;
    $('btnImportJson').onclick = function () { $('jsonInput').click(); };
    $('jsonInput').onchange = function () { if (this.files[0]) importJson(this.files[0]); this.value = ''; };
    $('btnClearAll').onclick = function () {
      if (!window.confirm('清空所有课程和设置？此操作无法撤销。')) return;
      KB.resetAll(); refreshStorage(); KB.toast('已清空');
      KB.switchView('day');
    };
  }

  function exportJson() {
    var data = { version: 5, exportedAt: new Date().toISOString(), settings: st(),
      courses: KB.state.courses, notes: KB.state.notes || [], tombstones: KB.state.tombstones || [],
      terms: KB.state.terms || [], termId: KB.state.termId,
      termArchive: KB.state.termArchive || {}, termsAt: KB.state.termsAt || 0 };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '课表备份-' + KB.iso(new Date()).replace(/-/g, '') + '.json';
    a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    KB.toast('备份已导出');
  }
  function importJson(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var o = JSON.parse(r.result);
        if (!o || !Array.isArray(o.courses)) throw new Error('bad');
        var nCount = Array.isArray(o.notes) ? o.notes.length : 0;
        if (!window.confirm('用备份中的 ' + o.courses.length + ' 门课程' + (nCount ? '、' + nCount + ' 条便签' : '') + '覆盖当前数据，继续？')) return;
        KB.state.courses = o.courses;
        // 旧版备份的便签没有三类字段，运行时恢复不会走 load() 迁移，这里补齐
        KB.state.notes = (Array.isArray(o.notes) ? o.notes : []).map(function (n) {
          if (!n || typeof n !== 'object') return null;
          if (!n.kind) n.kind = 'event';
          if (typeof n.done !== 'boolean') n.done = false;
          if (!Number(n.createdAt)) n.createdAt = Date.now();
          if (!Number(n.updatedAt)) n.updatedAt = n.createdAt;
          if (!n.date) n.date = '';
          return n;
        }).filter(Boolean);
        if (o.settings) KB.state.settings = Object.assign(KB.state.settings, o.settings);
        // 旧版备份没有这个字段，补默认值，避免恢复后节次列意外少一行
        if (typeof KB.state.settings.showEndTime !== 'boolean') KB.state.settings.showEndTime = true;
        if (!Array.isArray(KB.state.settings.periods) || !KB.state.settings.periods.length) KB.resetAll();
        KB.state.tombstones = Array.isArray(o.tombstones) ? o.tombstones : [];
        // 多学期字段（v5 起）；旧备份没有则用当前数据建一个默认学期
        if (Array.isArray(o.terms) && o.terms.length) {
          KB.state.terms = o.terms;
          KB.state.termId = o.terms.some(function (t) { return t.id === o.termId; }) ? o.termId : o.terms[0].id;
          KB.state.termArchive = (o.termArchive && typeof o.termArchive === 'object') ? o.termArchive : {};
          KB.state.termsAt = Number(o.termsAt) || 0;
        } else {
          var tid = 't' + Date.now().toString(36);
          KB.state.terms = [{ id: tid, name: KB.currentTerm() ? KB.currentTerm().name : '默认学期',
            start: st().start, weeks: st().weeks, createdAt: Date.now(), updatedAt: 0 }];
          KB.state.termId = tid; KB.state.termArchive = {}; KB.state.termsAt = 0;
        }
        KB.save(); KB.applyTheme(); KB.renderAll(); refreshStorage(); KB.toast('备份已恢复');
      } catch (e) { KB.toast('文件不是有效的课表备份'); }
    };
    r.readAsText(file);
  }

  window.KBSettings = { init: init, render: render };
})();
