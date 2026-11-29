/* 素课表 · 编辑模式（按需加载） */
(function () {
  'use strict';
  var KB, draft = null, importOpen = false, settingsOpen = false;

  function init(core) { KB = core; }
  function $(id) { return document.getElementById(id); }

  /* ---------- 编辑模式首页 ---------- */
  function renderHome() {
    var host = $('editHost');
    var st = KB.state.settings;
    host.innerHTML =
      '<div class="edit-head"><div><h2>编辑模式</h2><p>查阅时不会加载这些内容</p></div>' +
      '<button type="button" class="btn btn-primary" id="btnExitEdit">完成 · 回查阅</button></div>' +
      '<p class="edit-intro">平时只看课表的话，完全不用进来。这里的工具都是点开才加载的。</p>' +

      '<div class="card"><h3>快速显示偏好</h3>' +
      '<label class="field field-switch"><span>本周不上的课弱显示</span><input type="checkbox" id="edOffWeek" class="switch"' + (st.showOffWeek ? ' checked' : '') + '></label>' +
      '<label class="field field-switch"><span>课表显示周末</span><input type="checkbox" id="edWeekend" class="switch"' + (st.weekend ? ' checked' : '') + '></label>' +
      '<label class="field field-switch"><span>周表显示下课时间</span><input type="checkbox" id="edEndTime" data-pref="endTime" class="switch"' + (st.showEndTime !== false ? ' checked' : '') + '></label>' +
      '<p class="tip">弱显示用虚线淡块标出单双周 / 指定周次里本周不上的课，仍可点开看详情。关掉「下课时间」后，周表节次列和导出图片只显示上课时间。</p></div>' +

      '<div class="card"><h3>课程 <button type="button" class="chip chip-primary" id="btnNewCourse">＋ 新建</button></h3>' +
      '<div id="courseList"></div></div>' +
      '<div class="card"><h3>便签 <button type="button" class="chip chip-primary" id="btnNewSticky">＋ 新建</button></h3>' +
      '<p class="tip">有安排 / 有截止 / 随手记三类，完整分类在底部「便签」页查看。</p>' +
      '<div id="stickyList"></div></div>' +

      '<button type="button" class="entry-card" id="entryImport"><span class="entry-ico">⇩</span>' +
      '<span><strong>批量导入课表</strong><em>截图对齐 / 文字解析 / OCR · 点开才加载</em></span><span class="entry-arrow">›</span></button>' +
      '<div id="importSlot"></div>' +

      '<button type="button" class="entry-card" id="entrySettings"><span class="entry-ico">⚙</span>' +
      '<span><strong>学期 · 时段 · 配色 · 备份</strong><em>周数、节次时间、6 套低饱和配色</em></span><span class="entry-arrow">›</span></button>' +
      '<div id="settingsSlot"></div>' +
      '<button type="button" class="entry-card" id="entryExport"><span class="entry-ico">▤</span>' +
      '<span><strong>导出课表图片</strong><em>生成可转发 / 打印的 PNG · 点开才加载</em></span><span class="entry-arrow">›</span></button>' +
      '<p class="footer-note">数据只存在本机 · 无账号 · 无追踪<br>' +
      '<span class="app-ver">素课表 ' + KB.esc(KB.version || '') + '</span></p>';
    host.dataset.ready = '1';

    $('btnExitEdit').onclick = function () { KB.switchView('day'); };
    $('btnNewCourse').onclick = function () { openCourse(null); };
    $('btnNewSticky').onclick = function () { openSticky(null); };
    $('edOffWeek').onchange = function () { KB.state.settings.showOffWeek = this.checked; KB.save(); KB.renderAll(); };
    $('edWeekend').onchange = function () { KB.state.settings.weekend = this.checked; KB.save(); KB.renderAll(); };
    $('edEndTime').onchange = function () { KB.setEndTime(this.checked); };
    $('entryImport').onclick = function () { importOpen = !importOpen; if (importOpen) openImport(); else $('importSlot').innerHTML = ''; $('entryImport').classList.toggle('is-open', importOpen); };
    $('entrySettings').onclick = function () { settingsOpen = !settingsOpen; if (settingsOpen) openSettings(); else $('settingsSlot').innerHTML = ''; $('entrySettings').classList.toggle('is-open', settingsOpen); };
    $('entryExport').onclick = function () { KB.exportImage(); };
    $('entryImport').classList.toggle('is-open', importOpen);
    $('entrySettings').classList.toggle('is-open', settingsOpen);

    refreshCourses();
    if (importOpen) openImport();
    if (settingsOpen) openSettings();
  }

  function refreshCourses() {
    refreshStickies();
    var list = $('courseList'); if (!list) return;
    var cs = KB.state.courses;
    if (!cs.length) { list.innerHTML = '<div class="course-empty">还没有课程。点「＋ 新建」，或用下面的批量导入。</div>'; return; }
    var h = '';
    for (var d = 1; d <= 7; d++) {
      var arr = cs.filter(function (c) { return c.day === d; }).sort(function (a, b) { return a.start - b.start; });
      if (!arr.length) continue;
      h += '<div class="course-group"><h4>周' + KB.DAY_NAMES[d - 1] + ' · ' + arr.length + ' 门</h4>';
      arr.forEach(function (c) {
        var meta = ['第 ' + c.start + (c.start !== c.end ? '-' + c.end : '') + ' 节'];
        if (c.location) meta.push(c.location);
        if (KB.repeatLabel(c)) meta.push(KB.repeatLabel(c));
        if (c.note) meta.push('✎ ' + c.note);
        h += '<div class="course-row" style="--rc:var(--c' + (c.color || 0) + ')" data-id="' + c.id + '">' +
          '<div class="cr-main"><b>' + KB.esc(c.name) + '</b><small>' + KB.esc(meta.join(' · ')) + '</small></div>' +
          '<button type="button" class="cr-btn" data-act="edit">编辑</button>' +
          '<button type="button" class="cr-del" data-act="del" aria-label="删除">×</button></div>';
      });
      h += '</div>';
    }
    list.innerHTML = h;
    list.onclick = function (e) {
      var row = e.target.closest('.course-row'); if (!row) return;
      var c = KB.state.courses.find(function (x) { return x.id === row.dataset.id; });
      if (!c) return;
      var act = (e.target.closest('[data-act]') || {}).dataset;
      if (act && act.act === 'del') {
        if (!window.confirm('删除「' + c.name + '」？')) return;
        KB.state.courses = KB.state.courses.filter(function (x) { return x.id !== c.id; });
        KB.save(); KB.renderAll(); KB.toast('已删除');
      } else openCourse(c);
    };
  }

  function refreshStickies() {
    var list = $('stickyList'); if (!list) return;
    var ns = (KB.state.notes || []).slice().sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start;
    });
    if (!ns.length) {
      list.innerHTML = '<div class="course-empty">还没有便签。完整分类请到底部「便签」页查看。</div>';
      return;
    }
    var today = KB.iso(new Date()), h = '';
    ns.forEach(function (n) {
      var k = KB.noteKind(n), meta = [];
      if (k === 'someday') meta.push('不设时间 · 只在便签页');
      else if (k === 'deadline') meta.push(n.date ? '截止 ' + KB.shortDate(n.date) : '未设截止日');
      else { meta.push(n.date ? KB.shortDate(n.date) : '未设日期'); if (n.time) meta.push(n.time); else if (n.start) meta.push('第 ' + n.start + (n.start !== n.end ? '-' + n.end : '') + ' 节'); }
      if (k === 'deadline' && n.time) meta.push(n.time);
      if (n.location) meta.push(n.location);
      if (n.note) meta.push('✎ ' + n.note);
      h += '<div class="course-row sticky-row" style="--rc:var(--sticky)" data-id="' + n.id + '">' +
        '<div class="cr-main"><b>' + KB.esc(n.name) + '<span class="note-kind-tag">' + KB.esc(KB.NOTE_KINDS[k] || '') + '</span>' +
        (n.date && n.date < today ? '<span class="past-tag">已过</span>' : '') + '</b>' +
        '<small>' + KB.esc(meta.join(' · ')) + '</small></div>' +
        '<button type="button" class="cr-btn" data-act="edit">编辑</button>' +
        '<button type="button" class="cr-del" data-act="del" aria-label="删除">×</button></div>';
    });
    list.innerHTML = h;
    list.onclick = function (e) {
      var row = e.target.closest('.sticky-row'); if (!row) return;
      var n = KB.findNote(row.dataset.id); if (!n) return;
      var act = (e.target.closest('[data-act]') || {}).dataset;
      if (act && act.act === 'del') {
        if (!window.confirm('删除便签「' + n.name + '」？')) return;
        KB.markDeleted(n.id);
        KB.state.notes = KB.state.notes.filter(function (x) { return x.id !== n.id; });
        KB.save(); KB.renderAll(); KB.toast('已删除');
      } else openSticky({ id: n.id });
    };
  }

  function openImport() {
    var slot = $('importSlot'); if (!slot) return;
    slot.innerHTML = '<div class="subpanel"><div class="edit-loading">正在载入导入工具…</div></div>';
    KB.ensureLoaded('importer').then(function (m) { if ($('importSlot')) m.render(slot); })
      .catch(function () { if ($('importSlot')) slot.innerHTML = '<div class="subpanel">导入工具加载失败，请联网重试</div>'; });
  }
  function openSettings() {
    var slot = $('settingsSlot'); if (!slot) return;
    slot.innerHTML = '<div class="subpanel"><div class="edit-loading">正在载入设置…</div></div>';
    KB.ensureLoaded('settings').then(function (m) { if ($('settingsSlot')) m.render(slot); })
      .catch(function () { if ($('settingsSlot')) slot.innerHTML = '<div class="subpanel">设置加载失败，请联网重试</div>'; });
  }

  /* ---------- 课程编辑弹层 ---------- */
  function ensureSheet() {
    if ($('courseSheet')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="sheet-backdrop" id="courseBackdrop" hidden></div>' +
      '<section class="sheet" id="courseSheet" aria-label="编辑课程" hidden>' +
      '<div class="sheet-handle"></div>' +
      '<div class="sheet-head"><h2 id="sheetTitle">添加课程</h2><button type="button" class="icon-btn" id="btnSheetClose" aria-label="关闭">×</button></div>' +
      '<div class="sheet-body">' +
      '<div class="field"><span>添加类型</span><div class="seg" id="fKind">' +
      '<button type="button" data-kind="course">每周课程</button>' +
      '<button type="button" data-kind="sticky">✦ 便利贴</button></div></div>' +
      '<p class="tip kind-tip">便利贴只在选定的那一天出现，不会同步到每周；周末也能放。</p>' +
      '<label class="field" id="fNameWrap"><span>名称</span><input type="text" id="fName" placeholder="如：高等数学" maxlength="30"></label>' +
      '<label class="field" id="fStickyTextWrap" hidden><span>内容</span><textarea id="fStickyText" rows="4" placeholder="想写什么就写什么，可以换行" maxlength="500"></textarea></label>' +
      '<div class="field" id="fNoteKindWrap" hidden><span>便签类型</span><div class="seg" id="fNoteKind">' +
      '<button type="button" data-ntype="event">有安排</button>' +
      '<button type="button" data-ntype="deadline">有截止</button>' +
      '<button type="button" data-ntype="someday">随手记</button></div></div>' +
      '<p class="tip" id="ntypeTip" hidden></p>' +
      '<label class="field" id="fDateWrap" hidden><span id="fDateLabel">日期</span><input type="date" id="fDate"></label>' +
      '<div class="field-grid" id="fPeriodWrap">' +
      '<label class="field" id="fDayWrap"><span>星期</span><select id="fDay" class="select"></select></label>' +
      '<label class="field"><span>开始节</span><select id="fStart" class="select"></select></label>' +
      '<label class="field"><span>结束节</span><select id="fEnd" class="select"></select></label></div>' +
      '<label class="field" id="fTimeWrap" hidden><span id="fTimeLabel">时间</span><input type="text" id="fTime" placeholder="如 14:30–16:00 / 全天" maxlength="24"></label>' +
      '<div class="quick-times" id="fQuick" hidden>' +
      '<button type="button" data-t="上午">上午</button>' +
      '<button type="button" data-t="下午">下午</button>' +
      '<button type="button" data-t="晚上">晚上</button>' +
      '<button type="button" data-t="全天">全天</button></div>' +
      '<p class="tip sticky-loc" id="stickyLoc" hidden></p>' +
      '<div class="field-grid" id="fFallbackWrap" hidden>' +
      '<label class="field"><span>贴在第几节</span><select id="fbStart" class="select"></select></label>' +
      '<label class="field"><span>到第几节</span><select id="fbEnd" class="select"></select></label></div>' +
      '<p class="tip" id="timeTip" hidden>支持 14:30–16:00、14点30分、全天 / 上午 / 下午 / 晚上。</p>' +
      '<div class="field-grid" style="grid-template-columns:1fr 1fr" id="fPlaceWrap">' +
      '<label class="field"><span>地点</span><input type="text" id="fLocation" placeholder="教三-201" maxlength="30"></label>' +
      '<label class="field" id="fTeacherWrap"><span>教师</span><input type="text" id="fTeacher" placeholder="选填" maxlength="20"></label></div>' +
      '<div class="field" id="fScopeWrap"><span>上课周次</span><div class="seg" id="fScope">' +
      '<button type="button" data-scope="all">全学期</button><button type="button" data-scope="range">指定周</button></div>' +
      '<div class="range-row" id="rangeRow" hidden><input type="text" id="fWeekRanges" placeholder="6-10、12-17" aria-label="上课周次" style="width:auto;flex:1;max-width:none"><span>周</span></div>' +
      '<p class="tip" id="rangeTip" hidden>可填多段，用顿号 / 逗号分隔：6-10、12-17 表示这两段都上课；单个数字表示只上那一周。</p></div>' +
      '<div class="field" id="fParityWrap"><span>单双周</span><div class="seg" id="fParity">' +
      '<button type="button" data-parity="all">每周</button><button type="button" data-parity="odd">单周</button>' +
      '<button type="button" data-parity="even">双周</button></div>' +
      '<p class="tip">与上面的周次叠加生效，例如「6-10周 + 单周」只上第 7、9 周。</p></div>' +
      '<div class="field" id="fColorWrap"><span>标记色</span><div class="color-picker" id="colorPicker"></div></div>' +
      '<label class="field" id="fNoteWrap"><span>备注</span><input type="text" id="fNote" placeholder="如：带教材 / 下雨改室内" maxlength="40"></label>' +
      '<div class="field" id="fDoneWrap" hidden><span>状态</span><label class="check-line"><input type="checkbox" id="fDone"> 标记为已完成</label></div>' +
      '</div><div class="sheet-foot"><button type="button" class="btn btn-danger" id="btnDeleteCourse" hidden>删除</button>' +
      '<button type="button" class="btn btn-primary" id="btnSaveCourse">保存</button></div></section>';
    document.body.appendChild(wrap);
    $('btnSheetClose').onclick = closeSheet;
    $('courseBackdrop').onclick = closeSheet;
    $('btnSaveCourse').onclick = saveCourse;
    $('btnDeleteCourse').onclick = deleteCourse;
    $('fKind').onclick = function (e) { var b = e.target.closest('button'); if (b) syncKind(b.dataset.kind); };
    $('fNoteKind').onclick = function (e) { var b = e.target.closest('button'); if (b) syncNType(b.dataset.ntype); };
    $('fTime').oninput = updateStickyLoc;
    $('fQuick').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $('fTime').value = b.dataset.t; updateStickyLoc();
    };
    $('fScope').onclick = function (e) { var b = e.target.closest('button'); if (b) syncScope(b.dataset.scope); };
    $('fParity').onclick = function (e) { var b = e.target.closest('button'); if (b) syncParity(b.dataset.parity); };
    $('colorPicker').onclick = function (e) { var b = e.target.closest('button'); if (b) pickColor(b.dataset.c); };
    $('fName').oninput = function () { if (draft && !draft.id) pickColor(KB.colorIndex(this.value || '课程')); };
  }
  function buildOptions() {
    $('fDay').innerHTML = KB.DAY_NAMES.map(function (n, i) { return '<option value="' + (i + 1) + '">周' + n + '</option>'; }).join('');
    var P = KB.state.settings.periods.length, opt = '';
    for (var i = 1; i <= P; i++) opt += '<option value="' + i + '">第 ' + i + ' 节</option>';
    $('fStart').innerHTML = opt; $('fEnd').innerHTML = opt;
    $('fbStart').innerHTML = opt; $('fbEnd').innerHTML = opt;
    $('colorPicker').innerHTML = [0, 1, 2, 3, 4, 5].map(function (i) {
      return '<button type="button" data-c="' + i + '" style="--cc:var(--c' + i + ')" aria-label="颜色 ' + (i + 1) + '"></button>';
    }).join('');
  }
  function openCourse(pre) {
    ensureSheet();
    var P = KB.state.settings.periods.length;
    var sticky = !!(pre && (pre.__sticky || pre.kind === 'sticky'));
    draft = pre && pre.id ? Object.assign({}, pre) : {
      id: null, name: '', day: (pre && pre.day) || KB.dayOfWeek(new Date()),
      start: (pre && pre.start) || 1, end: (pre && pre.end) || 2,
      location: '', teacher: '', note: '', repeat: 'all', parity: 'all', ranges: [],
      from: 1, to: Number(KB.state.settings.weeks),
      color: (pre && pre.color != null) ? Number(pre.color) : 0
    };
    draft.kind = sticky ? 'sticky' : 'course';   // 表单类型：课程 / 便签
    // ntype 才是三类便签：event 有安排、deadline 有截止、someday 随手记
    draft.ntype = (pre && pre.ntype) || 'event';
    draft.done = !!(pre && pre.done);
    draft.date = (pre && pre.date) || KB.iso(new Date());
    draft.time = (pre && pre.time) || '';
    draft.scope = KB.hasRanges(draft) ? 'range' : 'all';
    draft.parity = KB.parityOf(draft);
    buildOptions();
    $('btnDeleteCourse').hidden = !draft.id;
    $('fName').value = draft.name || '';
    $('fStickyText').value = draft.text || (draft.ntype === 'someday' ? (draft.note || draft.name || '') : '');
    $('fDay').value = draft.day;
    $('fDate').value = draft.date;
    $('fTime').value = draft.time;
    $('fStart').value = Math.min(draft.start, P);
    $('fEnd').value = Math.min(draft.end, P);
    $('fbStart').value = Math.min(draft.start, P);
    $('fbEnd').value = Math.min(draft.end, P);
    $('fLocation').value = draft.location || '';
    $('fTeacher').value = draft.teacher || '';
    $('fNote').value = draft.note || '';
    $('fDone').checked = draft.done;
    $('fWeekRanges').value = draft.scope === 'range' ? KB.rangeValue(draft) : '';
    syncScope(draft.scope); syncParity(draft.parity);
    pickColor(draft.color || 0);
    syncKind(draft.kind);
    $('courseBackdrop').hidden = false; $('courseSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { if (!draft.id) $('fName').focus(); }, 240);
  }
  /* 新建 / 编辑便利贴：复用课程表单，只把「每周」相关字段换成日期与自定义时间 */
  function openSticky(pre) {
    var p = Object.assign({}, pre || {});
    p.__sticky = true; p.kind = 'sticky';
    if (p.id) {
      var n = KB.findNote(p.id);
      if (!n) { KB.toast('这条便利贴已经不在了'); return; }
      Object.assign(p, n, { __sticky: true, kind: 'sticky', day: KB.dayOfWeek(KB.parseISO(n.date || KB.iso(new Date()))) });
      p.ntype = n.kind || 'event';
      p.done = !!n.done;
      p.__sticky = true; p.kind = 'sticky';
    } else {
      p.ntype = p.ntype || 'event';
      p.date = p.date || KB.iso(new Date());
      p.start = p.start || 1;
      p.end = p.end || 2;
      if (p.color == null) p.color = KB.STICKY_COLOR;
    }
    openCourse(p);
  }
  function syncKind(kind) {
    draft.kind = kind;
    var sticky = kind === 'sticky';
    Array.prototype.forEach.call($('fKind').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.kind === kind);
    });
    $('fDayWrap').hidden = sticky;
    $('fPeriodWrap').hidden = sticky;   // 便签不需要手选节次
    $('fDateWrap').hidden = !sticky;
    $('fTimeWrap').hidden = !sticky;
    $('fNoteKindWrap').hidden = !sticky;
    $('fNameWrap').hidden = false;
    $('fStickyTextWrap').hidden = true;
    $('fNoteWrap').hidden = false;
    $('ntypeTip').hidden = !sticky;
    $('fQuick').hidden = !sticky;
    $('stickyLoc').hidden = !sticky;
    $('timeTip').hidden = !sticky;
    $('fDoneWrap').hidden = !sticky || !draft.id;
    $('fTeacherWrap').hidden = sticky;
    $('fPlaceWrap').classList.toggle('one-col', sticky);
    $('fScopeWrap').hidden = sticky;
    $('fParityWrap').hidden = sticky;
    $('fColorWrap').hidden = sticky;   // 便签统一用淡黄纸片，选色不会生效，干脆不显示
    $('fName').placeholder = sticky ? '如：社团活动 / 组会 / 讲座' : '如：高等数学';
    $('fLocation').placeholder = sticky ? '会议室 / 线上 / 选填' : '教三-201';
    $('fNote').placeholder = sticky ? '如：带笔记本 / 提前 10 分钟到' : '如：带教材 / 下雨改室内';
    if (sticky) syncNType(draft.ntype || 'event');
    else {
      $('fFallbackWrap').hidden = true;
      $('sheetTitle').textContent = draft.id ? '编辑课程' : '添加课程';
    }
  }
  /* 三类便签各自的字段：随手记只留名称与备注，绝不写入 date/start/end */
  function syncNType(t) {
    if (!draft || draft.kind !== 'sticky') return;
    draft.ntype = t;
    Array.prototype.forEach.call($('fNoteKind').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.ntype === t);
    });
    var ev = t === 'event', dl = t === 'deadline', sd = t === 'someday';
    $('fDateWrap').hidden = sd;
    $('fDateLabel').textContent = dl ? '截止日期' : '日期';
    $('fTimeWrap').hidden = sd;
    $('fTimeLabel').textContent = dl ? '截止时间（选填）' : '时间';
    $('fQuick').hidden = !ev;
    $('stickyLoc').hidden = !ev;
    $('timeTip').hidden = !ev;
    $('fPlaceWrap').hidden = sd;
    $('fNameWrap').hidden = sd;
    $('fStickyTextWrap').hidden = !sd;
    $('fNoteWrap').hidden = sd;
    $('fDoneWrap').hidden = !draft.id;
    $('ntypeTip').textContent = ev ? '会显示在周表、今日安排和便签页。'
      : dl ? '到期当天与逾期会出现在今日页提醒，不占课表格子。'
        : '不设时间，只留在便签页，不会进入课表和今日安排。';
    $('ntypeTip').hidden = false;
    $('fName').placeholder = sd ? '如：借书 / 买耗材 / 一个想法' : (dl ? '如：交报告 / 报名截止' : '如：社团活动 / 组会 / 讲座');
    $('fNote').placeholder = sd ? '补一句说明（选填）' : '如：带笔记本 / 提前 10 分钟到';
    $('sheetTitle').textContent = (draft.id ? '编辑' : '添加') + (ev ? '有安排' : dl ? '有截止' : '随手记');
    if (ev) updateStickyLoc(); else $('fFallbackWrap').hidden = true;
  }
  /* 实时预览：填的时间会自动换算成周表哪一格，解析不出才展开节次兜底 */
  function updateStickyLoc() {
    if (!draft || draft.kind !== 'sticky') return;
    var raw = $('fTime').value.trim(), loc = KB.locateSticky(raw);
    $('fFallbackWrap').hidden = !!loc;
    $('stickyLoc').textContent = loc ? '✓ 按填写的时间，自动贴到' + loc.hint
      : (raw ? '没识别出时间，在下面选一下贴在第几节' : '不填时间就贴在最上方（第 1-2 节），也可以改');
    $('stickyLoc').classList.toggle('loc-warn', !loc);
    Array.prototype.forEach.call($('fQuick').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.t === raw);
    });
  }
  function closeSheet() {
    $('courseBackdrop').hidden = true; $('courseSheet').hidden = true;
    document.body.style.overflow = ''; draft = null;
  }
  function syncScope(s) {
    draft.scope = s;
    Array.prototype.forEach.call($('fScope').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.scope === s); });
    $('rangeRow').hidden = s !== 'range';
    $('rangeTip').hidden = s !== 'range';
  }
  function syncParity(p) {
    draft.parity = p;
    Array.prototype.forEach.call($('fParity').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.parity === p); });
  }
  function pickColor(c) {
    draft.color = Number(c);
    Array.prototype.forEach.call($('colorPicker').querySelectorAll('button'), function (b) { b.classList.toggle('on', Number(b.dataset.c) === Number(c)); });
  }
  function saveCourse() {
    var isSd = draft.kind === 'sticky' && draft.ntype === 'someday';
    var fullText = isSd ? $('fStickyText').value.trim() : '';
    // 随手记没有单独的标题，取第一行做摘要，全文存在 text 里
    var name = isSd ? ((fullText.split('\n')[0] || '').trim().slice(0, 30) || '随手记') : $('fName').value.trim();
    if (!name || (isSd && !fullText)) {
      KB.toast(isSd ? '先写点内容' : '先填课程名称');
      (isSd ? $('fStickyText') : $('fName')).focus(); return;
    }
    if (draft.kind === 'sticky') { saveSticky(name, fullText); return; }
    var st = Number($('fStart').value), en = Number($('fEnd').value);
    if (en < st) { KB.toast('结束节不能早于开始节'); return; }
    var ranges = [];
    if (draft.scope === 'range') {
      ranges = KB.parseRanges($('fWeekRanges').value);
      if (!ranges.length) { KB.toast('请填写上课周次，如 6-10、12-17'); $('fWeekRanges').focus(); return; }
    }
    var parity = draft.parity || 'all';
    // repeat 保留旧字段，让旧版本打开备份时仍能识别范围/单双周
    var repeat = ranges.length ? 'range' : parity;
    var c = {
      id: draft.id || KB.uid(), name: name, day: Number($('fDay').value),
      start: st, end: en, location: $('fLocation').value.trim(), teacher: $('fTeacher').value.trim(),
      note: $('fNote').value.trim(), repeat: repeat, parity: parity, ranges: ranges, updatedAt: Date.now(),
      from: ranges.length ? ranges[0][0] : 1,
      to: ranges.length ? ranges[ranges.length - 1][1] : Number(KB.state.settings.weeks),
      color: Number(draft.color) || 0
    };
    var wasEdit = !!draft.id, cs = KB.state.courses;
    if (wasEdit) KB.state.courses = cs.map(function (x) { return x.id === c.id ? c : x; });
    else cs.push(c);
    KB.save(); closeSheet(); KB.renderAll();
    KB.toast(wasEdit ? '已更新' : '已添加「' + c.name + '」');
  }
  function saveSticky(name, fullText) {
    var t = draft.ntype || 'event', sd = t === 'someday', dl = t === 'deadline';
    var date = sd ? '' : $('fDate').value;
    if (!sd && !date) { KB.toast(dl ? '先选一个截止日期' : '先选一个日期'); $('fDate').focus(); return; }
    var time = sd ? '' : $('fTime').value.trim();
    var start = 0, end = 0, where = '';
    // 只有「有安排」需要定位到周表格子；截止项与随手记不写入节次
    if (t === 'event') {
      var loc = KB.locateSticky(time);
      var s = loc ? loc.start : Number($('fbStart').value);
      var e = loc ? loc.end : Number($('fbEnd').value);
      if (e < s) { KB.toast('结束节不能早于开始节'); return; }
      var al = KB.alignSticky(date, s, e);
      start = al.start; end = al.end;
      where = ' · ' + (al.start === al.end ? '第 ' + al.start + ' 节' : '第 ' + al.start + '-' + al.end + ' 节') +
        (al.aligned ? ' · 与同段课程合并显示' : '');
    } else if (dl) where = ' · 截止 ' + KB.shortDate(date);
    else where = ' · 只留在便签页';
    var old = draft.id ? KB.findNote(draft.id) : null;
    var n = {
      id: draft.id || KB.uid(), kind: t, date: date, name: name, start: start, end: end,
      time: time, text: sd ? (fullText || '') : ((old && old.text) || ''),
      location: sd ? '' : $('fLocation').value.trim(),
      note: sd ? '' : $('fNote').value.trim(), done: $('fDone') ? $('fDone').checked : false,
      color: draft.color != null ? Number(draft.color) : KB.STICKY_COLOR,
      createdAt: old ? old.createdAt : Date.now(), updatedAt: Date.now()
    };
    // 周末「有安排」必须看得见：用户若关了周末列，保存时自动打开并告知
    var opened = false;
    if (t === 'event' && date) {
      var dow = KB.dayOfWeek(KB.parseISO(date));
      if (dow > 5 && !KB.state.settings.weekend) { KB.state.settings.weekend = true; opened = true; }
    }
    if (!Array.isArray(KB.state.notes)) KB.state.notes = [];
    var wasEdit = !!draft.id;
    if (wasEdit) KB.state.notes = KB.state.notes.map(function (x) { return x.id === n.id ? n : x; });
    else KB.state.notes.push(n);
    KB.save(); closeSheet(); KB.renderAll();
    KB.toast(opened ? '已贴上，并自动显示周末列' : (wasEdit ? '已更新便签' + where : '已贴上「' + n.name + '」' + where));
  }
  function deleteCourse() {
    if (!draft || !window.confirm('删除「' + draft.name + '」？')) return;
    KB.markDeleted(draft.id);
    if (draft.kind === 'sticky') KB.state.notes = KB.state.notes.filter(function (x) { return x.id !== draft.id; });
    else KB.state.courses = KB.state.courses.filter(function (c) { return c.id !== draft.id; });
    KB.save(); closeSheet(); KB.renderAll(); KB.toast('已删除');
  }

  /* ---------- 临时调整：某门课的某一次课（沿用详情卡容器，不新增弹层） ---------- */
  var excCtx = null;

  function openException(c, dateISO) {
    var base = dateISO || KB.iso(new Date());
    var d0 = KB.parseISO(base);
    var quick = [0, 7, 14].map(function (n) {
      var d = KB.addDays(d0, n);
      return { iso: KB.iso(d), label: (d.getMonth() + 1) + '/' + d.getDate() + ' 周' + KB.DAY_NAMES[KB.dayOfWeek(d) - 1] };
    });
    excCtx = { c: c, base: base, date: base, type: 'online' };
    $('detailBody').innerHTML =
      '<div class="detail-hero" style="--dc:var(--c' + (c.color || 0) + ')">' +
      '<div class="dh-kicker">临时调整 · 只改这一次</div>' +
      '<h2>' + KB.esc(c.name) + '</h2>' +
      '<div class="dh-sub">不动每周规则，其他周照常上课</div></div>' +
      '<div class="exc-form">' +
      '<div class="field"><span>哪一次课</span><div class="seg" id="excQuick">' +
      quick.map(function (q) { return '<button type="button" data-date="' + q.iso + '">' + q.label + '</button>'; }).join('') +
      '</div><input type="date" id="excDate" value="' + base + '"></div>' +
      '<div class="field"><span>这次怎么上</span><div class="seg" id="excType">' +
      '<button type="button" data-type="online">线上上课</button>' +
      '<button type="button" data-type="off">停课一次</button>' +
      '<button type="button" data-type="none">恢复正常</button></div></div>' +
      '<label class="field"><span>补充说明（选填）</span><input type="text" id="excNote" maxlength="40" placeholder="如：腾讯会议 123-456-789"></label>' +
      '<p class="tip">「线上」在课表上标出线上；「停课」会划线淡显。两种都只在选中日期生效，选「恢复正常」可取消这次调整。</p>' +
      '<div id="excList"></div></div>' +
      '<div class="detail-actions"><button type="button" class="btn btn-ghost" id="excCancel">返回</button>' +
      '<button type="button" class="btn btn-primary" id="excSave">保存</button></div>';

    $('excQuick').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $('excDate').value = b.dataset.date; loadExc();
    };
    $('excDate').onchange = loadExc;
    $('excType').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      excCtx.type = b.dataset.type; syncExcType();
    };
    $('excList').onclick = function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      if (c.exceptions) {
        delete c.exceptions[b.dataset.del];
        c.updatedAt = Date.now();
        KB.save(); KB.renderAll(); renderExcList(c); loadExc(); KB.toast('已取消这次调整');
      }
    };
    $('excCancel').onclick = function () {
      var d = KB.parseISO(excCtx.base);
      KB.openDetail(c, !KB.applies(c, KB.weekOf(d)), excCtx.base);
    };
    $('excSave').onclick = saveExc;
    renderExcList(c);
    loadExc();
  }
  function loadExc() {
    var d = $('excDate').value || excCtx.base;
    excCtx.date = d;
    var ex = KB.exceptionOn(excCtx.c, d);
    excCtx.type = ex ? ex.type : 'online';
    $('excNote').value = ex ? (ex.note || '') : '';
    Array.prototype.forEach.call($('excQuick').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.date === d);
    });
    syncExcType();
  }
  function syncExcType() {
    Array.prototype.forEach.call($('excType').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset.type === excCtx.type);
    });
  }
  function renderExcList(c) {
    var keys = Object.keys(c.exceptions || {}).sort();
    $('excList').innerHTML = keys.length ?
      '<div class="exc-list"><div class="exc-list-h">已标记的 ' + keys.length + ' 次</div>' +
      keys.map(function (d) {
        var e = c.exceptions[d], off = e.type === 'off';
        return '<div class="exc-row"><span class="exc-pill ' + (off ? 'ev-off' : 'ev-online') + '">' + (off ? '停课' : '线上') + '</span>' +
          '<span class="exc-when">' + KB.esc(KB.shortDate(d)) + '</span>' +
          '<span class="exc-what">' + KB.esc(e.note || '') + '</span>' +
          '<button type="button" class="exc-del" data-del="' + d + '" aria-label="删除">×</button></div>';
      }).join('') + '</div>' : '';
  }
  function saveExc() {
    var c = excCtx.c, d = $('excDate').value;
    if (!d) { KB.toast('请先选一个日期'); return; }
    if (!c.exceptions) c.exceptions = {};
    if (excCtx.type === 'none') delete c.exceptions[d];
    else c.exceptions[d] = { type: excCtx.type, note: $('excNote').value.trim() };
    c.updatedAt = Date.now();
    KB.save(); KB.closeDetail(); KB.renderAll();
    KB.toast(excCtx.type === 'none' ? '已恢复正常上课' : (excCtx.type === 'off' ? '已标记停课一次' : '已标记线上上课'));
  }

  window.KBEditor = { init: init, renderHome: renderHome, refreshCourses: refreshCourses,
    openCourse: openCourse, openSticky: openSticky, openException: openException };
})();
