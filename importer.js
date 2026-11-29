/* 素课表 · 批量导入（点开「批量导入课表」才加载） */
(function () {
  'use strict';
  var KB, textValue = '', parsed = [], ocrBusy = false;

  var SAMPLE = '周一 1-2节 高等数学 教三-201 张老师 带教材\n' +
    '周二 3-4节 线性代数 @教二-305 李老师\n' +
    '周三 1-2节 大学英语 单周 明理楼-402\n' +
    '周四 3-4节 数据结构 双周 信息楼-601\n' +
    '周五 5-6节 体育 操场 陈老师\n' +
    '周一 9-10节 中国近现代史 6-10周、12-17周 文科楼-203\n' +
    '周二 5-6节 有机化学实验 6-10周 单周 化学楼-108';
  var DAY_MAP = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7 };

  function init(core) { KB = core; document.addEventListener('paste', onPaste); }
  function $(id) { return document.getElementById(id); }

  /* ---------- 面板 ---------- */
  function render(slot) {
    slot.innerHTML = '<div class="subpanel">' +
      '<details class="fold" id="foldShot" open><summary><span class="fold-num">01</span><span><strong>截图导入</strong><em>推荐 · 最可靠 · 完全离线</em></span><span class="fold-arrow">⌄</span></summary>' +
      '<div class="fold-body"><p class="muted">把课表截图衬在网格下方，拖到对齐，再照着点格子填课。排版再乱也不怕。</p>' +
      '<div class="dropzone" id="dropzone" tabindex="0" role="button"><div class="dz-icon">▧</div>' +
      '<div class="dz-title">点这里选择截图</div><div class="dz-sub">也可 Ctrl/⌘ + V 粘贴，或直接拖进来</div>' +
      '<input type="file" id="fileInput" accept="image/*" hidden></div>' +
      '<div class="shot-preview" id="shotPreview" hidden><img id="shotImg" alt="截图预览"><div class="shot-meta" id="shotMeta"></div></div>' +
      '<div class="row-actions" id="shotActions" hidden><button type="button" class="btn btn-ghost" id="btnClearShot">移除截图</button>' +
      '<button type="button" class="btn btn-primary" id="btnUseShot">作为底图对齐 →</button></div></div></details>' +

      '<details class="fold" id="foldText"><summary><span class="fold-num">02</span><span><strong>粘贴文字自动解析</strong><em>批量最快</em></span><span class="fold-arrow">⌄</span></summary>' +
      '<div class="fold-body"><p class="muted">从教务系统复制文字，或把 OCR 结果贴进来，一行一门课。支持单双周、指定周次（可多段，如 6-10周、12-17周），两者可叠加（如「6-10周 单周」），以及地点、教师、备注。</p>' +
      '<textarea id="importText" rows="6" spellcheck="false" placeholder="周一 1-2节 高等数学 教三-201 张老师"></textarea>' +
      '<div class="row-actions"><button type="button" class="btn btn-ghost" id="btnSample">填入示例</button>' +
      '<button type="button" class="btn btn-primary" id="btnParse">解析并预览</button></div>' +
      '<div class="parse-result" id="parseResult" hidden></div></div></details>' +

      '<details class="fold" id="foldOcr"><summary><span class="fold-num">03</span><span><strong>截图文字识别（实验性）</strong><em>需联网 · 首次较慢</em></span><span class="fold-arrow">⌄</span></summary>' +
      '<div class="fold-body"><p class="muted">按需下载识别引擎，中文课表排版复杂时准确率有限。结果会填进上面的文本框，改完再导入。不点就不会下载。</p>' +
      '<div class="row-actions"><button type="button" class="btn btn-ghost" id="btnOcr">识别已导入的截图</button></div>' +
      '<div class="ocr-status" id="ocrStatus" hidden></div></div></details>' +
      '</div>';

    $('importText').value = textValue;
    $('importText').oninput = function () { textValue = this.value; };
    renderShot();
    bind();
    if (parsed.length) renderParse(parsed, 0);
  }

  function renderShot() {
    var o = KB.overlay;
    $('shotPreview').hidden = !o; $('shotActions').hidden = !o;
    if (o) {
      $('shotImg').src = o.src;
      $('shotMeta').textContent = '原图 ' + (o.w || '?') + ' × ' + (o.h || '?') + ' px · 已压缩存到本机';
    }
  }

  function bind() {
    var dz = $('dropzone'), fi = $('fileInput');
    dz.onclick = function () { fi.click(); };
    dz.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    fi.onchange = function () { if (fi.files[0]) compress(fi.files[0]); fi.value = ''; };
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('is-over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('is-over'); }); });
    dz.addEventListener('drop', function (e) { var f = e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) compress(f); });
    $('btnClearShot').onclick = function () { KB.clearOverlay(); renderShot(); KB.toast('截图已移除'); };
    $('btnUseShot').onclick = function () { KB.startAlign(); };
    $('btnSample').onclick = function () { textValue = SAMPLE; $('importText').value = SAMPLE; KB.toast('已填入示例，可改成自己的'); };
    $('btnParse').onclick = function () {
      textValue = $('importText').value.trim();
      if (!textValue) { KB.toast('先粘贴课程文字'); return; }
      var res = parseText(textValue);
      parsed = res.rows;
      renderParse(res.rows, res.skipped);
    };
    $('btnOcr').onclick = runOcr;
  }
  function onPaste(e) {
    if (!$('foldShot') || KB.state.ui.view !== 'edit') return;
    var items = (e.clipboardData || {}).items || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') === 0) {
        var f = items[i].getAsFile(); if (f) { compress(f); e.preventDefault(); }
        break;
      }
    }
  }

  /* ---------- 图片压缩 ---------- */
  function compress(file) {
    var r = new FileReader();
    r.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1400, sc = Math.min(1, max / Math.max(img.width, img.height));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        KB.setOverlay(cv.toDataURL('image/jpeg', 0.72), { w: img.width, h: img.height });
        renderShot(); KB.toast('截图已就绪');
      };
      img.onerror = function () { KB.toast('图片读取失败'); };
      img.src = r.result;
    };
    r.onerror = function () { KB.toast('文件读取失败'); };
    r.readAsDataURL(file);
  }

  /* ---------- 文本解析 ---------- */
  function parseText(text) {
    var out = [], skipped = 0, P = KB.state.settings.periods.length;
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(); if (!line) return;
      var day = 0, start = 0, end = 0, m;
      // 周次块必须带「周」字，避免把「1-2节」误判成周次；可含多段：6-10周、12-17周
      var weekBlock = line.match(/(?:\d{1,2}\s*[-~—－至]\s*\d{1,2}|\d{1,2})\s*周(?:\s*[,，、;；\/和及与]?\s*(?:\d{1,2}\s*[-~—－至]\s*\d{1,2}|\d{1,2})\s*周?)*/);
      var ranges = weekBlock ? KB.parseRanges(weekBlock[0]) : [];
      if (weekBlock) line = line.replace(weekBlock[0], ' ');

      m = line.match(/(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/);
      if (m) { day = DAY_MAP[m[1]]; line = line.replace(m[0], ' '); }
      if (!day) {
        m = line.match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*/i);
        if (m) { day = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(m[1].toLowerCase().slice(0, 3)) + 1; line = line.replace(m[0], ' '); }
      }
      m = line.match(/第?\s*(\d{1,2})\s*[-~—－至,、]\s*(\d{1,2})\s*节?/);
      if (m) { start = +m[1]; end = +m[2]; line = line.replace(m[0], ' '); }
      if (!start) {
        m = line.match(/(\d{1,2}):(\d{2})\s*[-~—]\s*(\d{1,2}):(\d{2})/);
        if (m) {
          var a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4], bs = 1e9, be = 1e9, bestS = 1, bestE = 1;
          KB.state.settings.periods.forEach(function (p, i) {
            if (Math.abs(KB.minutes(p.start) - a) < bs) { bs = Math.abs(KB.minutes(p.start) - a); bestS = i + 1; }
            if (Math.abs(KB.minutes(p.end) - b) < be) { be = Math.abs(KB.minutes(p.end) - b); bestE = i + 1; }
          });
          start = bestS; end = Math.max(start, bestE); line = line.replace(m[0], ' ');
        }
      }
      if (!start) { m = line.match(/第?\s*(\d{1,2})\s*节/); if (m) { start = end = +m[1]; line = line.replace(m[0], ' '); } }

      // 单双周与指定周次是两个可叠加的维度：6-10周 单周 → 只上 7、9 周
      var parity = 'all';
      if (/单周|奇数周/.test(line)) { parity = 'odd'; line = line.replace(/单周|奇数周/g, ' '); }
      else if (/双周|偶数周/.test(line)) { parity = 'even'; line = line.replace(/双周|偶数周/g, ' '); }
      var repeat = ranges.length ? 'range' : parity;
      var from = ranges.length ? ranges[0][0] : 1;
      var to = ranges.length ? ranges[ranges.length - 1][1] : Number(KB.state.settings.weeks);

      var location = '', teacher = '', note = '';
      var nm = line.match(/备?注\s*[:：]\s*([^\s,，;；]+)/);
      if (nm) { note = nm[1]; line = line.replace(nm[0], ' '); }
      var lm = line.match(/(?:地点|教室)\s*[:：]?\s*([^\s,，;；]+)/);
      if (lm) { location = lm[1]; line = line.replace(lm[0], ' '); }
      var at = line.match(/@\s*([^\s,，;；]+)/);
      if (at) { location = at[1]; line = line.replace(at[0], ' '); }
      var tm = line.match(/(?:教师|老师|任课)\s*[:：]?\s*([^\s,，;；]+)/);
      if (tm) { teacher = tm[1]; line = line.replace(tm[0], ' '); }

      var tokens = line.split(/[\s,，;；|]+/).filter(Boolean);
      if (!location) {
        var li = tokens.findIndex(function (t) { return /[楼栋馆场室区院堂中心操场]|\d{3,4}|[A-Za-z]+-\d|\d{1,2}-\d{2,3}/.test(t) && !/^[0-9-]+$/.test(t); });
        if (li >= 0) location = tokens.splice(li, 1)[0];
      }
      var ti = tokens.findIndex(function (t) { return /(老师|教授|讲师|博士)$/.test(t); });
      if (!teacher && ti >= 0) teacher = tokens.splice(ti, 1)[0];
      tokens = tokens.map(function (t) { return t.replace(/^[（(]|[)）]$/g, ''); }).filter(function (t) { return t && !/^(第|节|周|单|双)$/.test(t); });
      var name = (tokens.sort(function (a, b) { return b.length - a.length; })[0] || '').replace(/^[：:\-]+|[：:\-]+$/g, '');
      if (!note && tokens.length > 1) note = tokens.slice(1).join(' ').slice(0, 40);

      if (!day || !start || !name) { skipped++; return; }
      start = Math.max(1, Math.min(P, start)); end = Math.max(start, Math.min(P, end));
      out.push({
        name: name.slice(0, 30), day: day, start: start, end: end,
        location: location.slice(0, 30), teacher: teacher.slice(0, 20), note: note.slice(0, 40),
        repeat: repeat, parity: parity, ranges: ranges, from: from, to: to, color: KB.colorIndex(name)
      });
    });
    return { rows: out, skipped: skipped };
  }

  function renderParse(rows, skipped) {
    var box = $('parseResult'); box.hidden = false;
    if (!rows.length) {
      box.innerHTML = '<div class="parse-head"><span>没能识别出课程</span></div><div style="padding:16px;font-size:12px;color:var(--muted)">试试「周一 1-2节 高等数学 教三-201」这种格式</div>';
      return;
    }
    var h = '<div class="parse-head"><span>识别到 ' + rows.length + ' 门</span><span>' + (skipped ? '跳过 ' + skipped + ' 行' : '可直接导入') + '</span></div>';
    rows.forEach(function (r) {
      h += '<div class="parse-row"><span>周' + KB.DAY_NAMES[r.day - 1] + ' ' + r.start + (r.start !== r.end ? '-' + r.end : '') + '节</span>' +
        '<b>' + KB.esc(r.name) + (r.location ? ' <em>@' + KB.esc(r.location) + '</em>' : '') + '</b>' +
        '<em>' + (KB.repeatLabel(r) || '每周') + '</em></div>';
    });
    h += '<div class="parse-foot"><button type="button" class="btn btn-ghost" id="btnParseCancel">取消</button>' +
      '<button type="button" class="btn btn-primary" id="btnParseConfirm">导入并查看周表</button></div>';
    box.innerHTML = h;
    $('btnParseCancel').onclick = function () { box.hidden = true; parsed = []; };
    $('btnParseConfirm').onclick = function () {
      KB.addCourses(parsed);
      parsed = []; box.hidden = true;
      KB.toast('已导入 ' + rows.length + ' 门课');
      KB.switchView('week');
    };
  }

  /* ---------- OCR（第三方引擎按需下载） ---------- */
  function loadScript(url) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = url; s.async = true;
      s.onload = res; s.onerror = function () { s.remove(); rej(new Error('load failed')); };
      document.head.appendChild(s);
    });
  }
  function ensureTesseract() {
    if (window.Tesseract) return Promise.resolve();
    var urls = ['https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', 'https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js'];
    return urls.reduce(function (p, u) {
      return p.catch(function () { return loadScript(u).then(function () { if (!window.Tesseract) throw new Error('no Tesseract'); }); });
    }, Promise.reject());
  }
  function runOcr() {
    if (!KB.overlay) { KB.toast('请先在「截图导入」里放入一张截图'); return; }
    if (ocrBusy) return;
    ocrBusy = true;
    var box = $('ocrStatus'), btn = $('btnOcr');
    box.hidden = false; btn.disabled = true;
    var set = function (t, pct) { box.innerHTML = '<span>' + KB.esc(t) + '</span><div class="ocr-bar"><i style="width:' + (pct || 0) + '%"></i></div>'; };
    set('正在加载识别引擎（首次需联网）…', 8);
    ensureTesseract().then(function () {
      set('正在下载中文语言包，首次约十几秒…', 25);
      return window.Tesseract.createWorker('chi_sim+eng', 1, {
        logger: function (m) {
          if (m.status === 'recognizing text') set('正在识别文字…', 25 + Math.round((m.progress || 0) * 70));
        }
      });
    }).then(function (worker) {
      return worker.recognize(KB.overlay.src).then(function (res) { return worker.terminate().then(function () { return res; }); });
    }).then(function (res) {
      var t = (res && res.data && res.data.text || '').trim();
      if (!t) { set('没识别出文字，建议改用截图手动对齐。', 100); return; }
      textValue = t; $('importText').value = t; $('foldText').open = true;
      set('识别完成，已填入上方文本框，请校对后解析。', 100);
      $('importText').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }).catch(function (e) {
      set('识别失败（' + (e && e.message ? e.message : '网络不可用') + '）。改用截图手动对齐，完全离线可用。', 100);
    }).then(function () { ocrBusy = false; btn.disabled = false; });
  }

  window.KBImporter = { init: init, render: render };
})();
