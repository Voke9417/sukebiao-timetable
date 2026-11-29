/* 素课表 · 便签整页（按需加载，不进首屏）
   三类便利贴：
     event    有具体日期 / 时间段 → 周表 + 今日安排 + 本页
     deadline 有截止日期         → 今日页截止提醒 + 本页
     someday  没有时间限制       → 只在本页，绝不进课表和今日安排
*/
(function () {
  'use strict';
  var KB = null;
  function $(id) { return document.getElementById(id); }
  function init(kb) { KB = kb; }

  function byDate(a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : (a.date || '9999') > (b.date || '9999') ? 1 : 0; }
  function byNew(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }
  function esc(s) { return KB.esc(s == null ? '' : s); }
  function dayName(dateISO) {
    if (!dateISO) return '';
    return KB.shortDate(dateISO);
  }
  function metaOf(n, today) {
    var parts = [], k = KB.noteKind(n);   // 走 noteKind 兼容旧备份里没有 kind 的便签
    if (k === 'event') {
      parts.push(n.date ? dayName(n.date) : '未设日期');
      if (n.time) parts.push(n.time);
      else if (n.date) parts.push('全天');
    } else if (k === 'deadline') {
      var late = n.date && n.date < today;
      parts.push(n.date ? (late ? '已逾期 · ' : '截止 ') + dayName(n.date) : '未设截止日');
      if (n.time) parts.push(n.time);
    } else {
      parts.push('随手记 · 不设时间');
    }
    if (n.location) parts.push('◉ ' + n.location);
    if (n.note) parts.push('✎ ' + n.note);
    return parts.join(' · ');
  }
  function rowHTML(n, today) {
    var k = KB.noteKind(n);
    var late = k === 'deadline' && n.date && n.date < today && !n.done;
    var cls = 'note-row kind-' + k + (late ? ' is-late' : '') + (n.done ? ' is-done' : '');
    // 随手记保留桌面便签的多行原文，不再压成一行标题
    var body = (k === 'someday' && n.text)
      ? '<span class="note-text">' + esc(n.text) + '</span>'
      : '<b>' + esc(n.name || '未命名') + (late ? '<span class="late-tag">逾期</span>' : '') + '</b>' +
        '<small>' + esc(metaOf(n, today)) + '</small>';
    return '<div class="' + cls + '" data-id="' + esc(n.id) + '">' +
      '<button type="button" class="note-check" data-act="done" aria-label="' + (n.done ? '取消完成' : '标记完成') + '">' + (n.done ? '✓' : '') + '</button>' +
      '<button type="button" class="note-main" data-act="edit">' + body + '</button>' +
      '<button type="button" class="note-edit" data-act="edit">编辑</button>' +
      '<button type="button" class="note-del" data-act="del" aria-label="删除">×</button></div>';
  }
  function emptyRow(text) { return '<div class="notes-empty">' + esc(text) + '</div>'; }

  function group(title, desc, list, today, key) {
    return '<section class="notes-group">' +
      '<h3>' + title + '<span>' + list.length + '</span>' +
      '<button type="button" class="notes-add" data-new="' + key + '">＋ 添加</button></h3>' +
      '<p class="notes-desc">' + esc(desc) + '</p>' +
      '<div class="notes-list">' + (list.length ? list.map(function (n) { return rowHTML(n, today); }).join('') : emptyRow('还没有这一类，点右上角添加')) + '</div>' +
      '</section>';
  }

  function render() {
    var host = $('notesHost');
    if (!host || !KB) return;
    var st = KB.state, today = KB.iso(new Date());
    var all = st.notes || [];
    var open = all.filter(function (n) { return !n.done; });
    var ev = open.filter(function (n) { return KB.noteKind(n) === 'event'; }).sort(byDate);
    var dl = open.filter(function (n) { return KB.noteKind(n) === 'deadline'; }).sort(byDate);
    var sd = open.filter(function (n) { return KB.noteKind(n) === 'someday'; }).sort(byNew);
    var done = all.filter(function (n) { return n.done; }).sort(byNew);
    var lateCount = dl.filter(function (n) { return n.date && n.date < today; }).length;

    var h = '<div class="notes-head"><h2>便签</h2>' +
      '<p>一次性的安排、有截止的事，和没有时间限制的随手记。</p></div>' +
      '<div class="notes-new">' +
      '<button type="button" data-new="event">＋ 有安排</button>' +
      '<button type="button" data-new="deadline">＋ 有截止</button>' +
      '<button type="button" data-new="someday">＋ 随手记</button></div>' +
      '<p class="notes-summary">共 ' + open.length + ' 条未完成' +
      (lateCount ? ' · <b class="late-ink">' + lateCount + ' 项已逾期</b>' : '') +
      (done.length ? ' · ' + done.length + ' 条已完成' : '') + '</p>';

    h += group('✦ 有安排', '有具体哪天、几点到几点。会显示在周表与今日安排。', ev, today, 'event');
    h += group('⏳ 有截止', '只需要「到哪天为止」。到期当天和逾期会出现在今日页提醒，不占课表格子。', dl, today, 'deadline');
    h += group('◌ 随手记', '不设时间，一直留在这里直到标记完成。不会进入课表和今日安排。', sd, today, 'someday');

    if (done.length) {
      h += '<section class="notes-group is-done-group"><h3>✓ 已完成<span>' + done.length + '</span></h3>' +
        '<div class="notes-list">' + done.map(function (n) { return rowHTML(n, today); }).join('') + '</div></section>';
    }
    h += '<div class="notes-import">' +
      '<button type="button" data-import="desk">从桌面便利贴导入</button>' +
      '<input type="file" id="deskFile" accept=".json,application/json" hidden>' +
      '<p>选桌面便利贴里导出的 JSON，一次性搬成「随手记」。之后只开素课表就够了。</p></div>';
    h += '<p class="notes-foot">数据只存在本机 · 便利贴不会重复到每一周</p>';
    host.innerHTML = h;
    host.onclick = onClick;
    var fi = $('deskFile');
    if (fi) fi.onchange = function () {
      if (fi.files && fi.files[0]) importDesk(fi.files[0]);
      fi.value = '';
    };
  }
  /* 把桌面便利贴的 {app:'Desk Notes', notes:[{text,color,createdAt,updatedAt}]} 搬成随手记 */
  function importDesk(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var o = JSON.parse(r.result);
        var arr = Array.isArray(o) ? o : (o && Array.isArray(o.notes) ? o.notes : null);
        if (!arr) throw new Error('bad');
        var seen = {};
        (KB.state.notes || []).forEach(function (n) { seen[String(n.text || n.name || '').trim()] = 1; });
        var added = 0;
        arr.forEach(function (d) {
          var text = String((d && d.text) || '').trim();
          if (!text || seen[text]) return;
          seen[text] = 1;
          var first = (text.split('\n')[0] || '').trim().slice(0, 30) || '随手记';
          KB.state.notes.push({
            id: KB.uid(), kind: 'someday', date: '', name: first, text: text,
            time: '', start: 0, end: 0, location: '', note: '', done: false,
            color: Number(d.color) || 0, src: 'desk',
            createdAt: Number(d.createdAt) || Date.now(),
            updatedAt: Number(d.updatedAt) || Date.now()
          });
          added++;
        });
        KB.save(); KB.renderAll();
        KB.toast(added ? '已导入 ' + added + ' 条桌面便签' : '没有新便签可导入');
      } catch (e) { KB.toast('文件不是桌面便利贴的备份'); }
    };
    r.readAsText(file);
  }

  function onClick(e) {
    var imp = e.target.closest('[data-import]');
    if (imp) { var fi = $('deskFile'); if (fi) fi.click(); return; }
    var btn = e.target.closest('[data-new]');
    if (btn) {
      KB.requestSticky({ ntype: btn.dataset.new, date: KB.iso(new Date()), start: 1, end: 2 });
      return;
    }
    var row = e.target.closest('.note-row'); if (!row) return;
    var n = KB.findNote(row.dataset.id); if (!n) return;
    var act = (e.target.closest('[data-act]') || {}).dataset;
    if (!act) return;
    if (act.act === 'done') {
      n.done = !n.done; n.updatedAt = Date.now();
      KB.save(); KB.renderAll(); KB.toast(n.done ? '已完成' : '已恢复');
    } else if (act.act === 'del') {
      if (!window.confirm('删除便签「' + (n.name || '未命名') + '」？')) return;
      KB.markDeleted(n.id);
      KB.state.notes = KB.state.notes.filter(function (x) { return x.id !== n.id; });
      KB.save(); KB.renderAll(); KB.toast('已删除');
    } else if (act.act === 'edit') {
      KB.requestSticky({ id: n.id });
    }
  }

  window.KBNotes = { init: init, render: render };
})();
