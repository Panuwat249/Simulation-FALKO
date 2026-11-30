/*
 * ui/dom.js  ตัวช่วย DOM ที่ทุกไฟล์ใน ui/ ใช้ร่วมกัน
 */
FALKO.ui.dom = (function () {
  function $(id) { return document.getElementById(id); }

  /* สร้าง element: h('div', {class:'x', onclick:fn}, [child, 'text']) */
  function h(tag, attrs, children) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c == null) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }

  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
    var u = document.createElementNS(ns, 'use'); u.setAttribute('href', '#i-' + name); s.appendChild(u);
    return s;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* แท็บแบบ ARIA: คลิก, ลูกศรซ้าย/ขวา ; onChange(panelId) */
  function setupTabs(tablist, onChange) {
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role=tab]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) tab.focus();
      if (onChange) onChange(tab.getAttribute('aria-controls'));
    }
    tabs.forEach(function (t, i) {
      t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1;
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight') select(tabs[(i + 1) % tabs.length], true);
        if (ev.key === 'ArrowLeft') select(tabs[(i - 1 + tabs.length) % tabs.length], true);
      });
    });
    return { select: function (panelId) { var t = tabs.find(function (x) { return x.getAttribute('aria-controls') === panelId; }); if (t) select(t); } };
  }

  /* ปุ่มกลุ่มแบบ segmented: options [{value,label}] */
  function segmented(options, value, onChange, label) {
    var wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
    options.forEach(function (o) {
      var b = h('button', { type: 'button', 'aria-pressed': o.value === value ? 'true' : 'false', text: o.label });
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(wrap.children, function (c) { c.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        onChange(o.value);
      });
      wrap.appendChild(b);
    });
    return wrap;
  }

  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var a = h('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function downloadBytes(filename, bytes, mime) {
    var blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    var a = h('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { toast('คัดลอกแล้ว'); });
    var ta = h('textarea', {}); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('คัดลอกแล้ว'); } catch (e) { toast('คัดลอกไม่สำเร็จ'); }
    ta.remove();
  }

  /* สีของรถคันที่ n (1-based) จาก token --s1..--s8 ; คันที่ 9+ ใช้สีซ้ำแต่เป็นเส้นประ */
  function vehicleStyle(n) {
    var cs = getComputedStyle(document.documentElement);
    var slot = ((n - 1) % 8) + 1;
    return { color: cs.getPropertyValue('--s' + slot).trim(), dash: n > 8 ? [6, 3] : [] };
  }
  /* สีที่ผู้ใช้กำหนดให้ Line (LINEDEF ... COLOR #hex) หรือ null = ใช้สีตามรถ */
  function lineColor(model, lineId) {
    var d = lineId && model && model.lineDefs && model.lineDefs[lineId];
    return d && d.color ? d.color : null;
  }
  /* สีของเที่ยว: Service บน Line ที่กำหนดสี -> สีของ Line ; อื่น ๆ -> สีของรถ */
  function runStyle(run, model) {
    var vs = vehicleStyle(run.vehicle), lc = run.type === 'SERVICE' ? lineColor(model, run.line) : null;
    return { color: lc || vs.color, dash: vs.dash, lineColored: !!lc };
  }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  /* แถวข้อความ error/warning/ok */
  function msgItem(kind, text, action) {
    var li = h('li', { class: 'msg ' + kind }, [icon(kind === 'error' ? 'err' : kind === 'warning' ? 'warn' : 'ok'), h('span', {}, [text])]);
    if (action) li.lastChild.appendChild(h('span', {}, [' ', h('button', { class: 'linklike', type: 'button', onclick: action.fn, text: action.label })]));
    return li;
  }

  return { $: $, h: h, icon: icon, esc: esc, setupTabs: setupTabs, segmented: segmented, toast: toast,
           download: download, downloadBytes: downloadBytes, copy: copy, vehicleStyle: vehicleStyle, lineColor: lineColor, runStyle: runStyle, cssVar: cssVar, msgItem: msgItem };
})();
