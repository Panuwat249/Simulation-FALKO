/*
 * ui/menubar.js  แถบเมนูแบบ FALKO (File Edit View Topology Train Type Timetable Construction Simulation List Settings Window Help)
 * ------------------------------------------------------------
 * build(el, spec)
 *   spec = [{ label:'File', items:[ { label, shortcut, action, disabled:fn|bool, checked:fn, hint }, { sep:true }, { group:'หัวข้อ' } ] }]
 * คีย์บอร์ด: คลิก/Enter/ลูกศรลง = เปิด, ลูกศรขึ้นลง = เลื่อน, ซ้ายขวา = เมนูถัดไป, Esc = ปิด
 * ตัวอักษรแรกของชื่อเมนูถูกขีดเส้นใต้ และกด Alt+อักษรนั้นเพื่อเปิดได้ (เหมือน FALKO)
 */
FALKO.ui.menubar = (function () {
  var D = FALKO.ui.dom, h = D.h;
  var bar, spec, buttons = [], pop = null, openIdx = -1;

  function val(x) { return typeof x === 'function' ? x() : x; }

  function build(el, s) {
    bar = el; spec = s; buttons = [];
    spec.forEach(function (m, i) {
      var b = h('button', { type: 'button', role: 'menuitem', 'aria-haspopup': 'true', 'aria-expanded': 'false', id: 'mb-' + i });
      b.appendChild(h('u', { text: m.label.charAt(0) })); b.appendChild(document.createTextNode(m.label.slice(1)));
      b.addEventListener('click', function () { if (openIdx === i) close(); else openMenu(i, false); });
      b.addEventListener('mouseenter', function () { if (openIdx >= 0 && openIdx !== i) openMenu(i, false); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openMenu(i, true); }
        if (ev.key === 'ArrowRight') { ev.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
      });
      buttons.push(b); bar.appendChild(b);
    });
    document.addEventListener('mousedown', function (ev) { if (pop && !pop.contains(ev.target) && !bar.contains(ev.target)) close(); });
    window.addEventListener('resize', close);
    bar.addEventListener('scroll', close);
    document.addEventListener('keydown', function (ev) {
      if (ev.altKey && !ev.ctrlKey && ev.key.length === 1) {
        var i = spec.findIndex(function (m) { return m.label.charAt(0).toLowerCase() === ev.key.toLowerCase(); });
        if (i >= 0) { ev.preventDefault(); openMenu(i, true); }
      }
    });
  }

  function openMenu(i, focusFirst) {
    close();
    openIdx = i;
    var m = spec[i], btn = buttons[i];
    btn.setAttribute('aria-expanded', 'true');
    pop = h('div', { class: 'menu-pop', role: 'menu', 'aria-labelledby': btn.id });
    var items = [];
    m.items.forEach(function (it) {
      if (it.sep) { pop.appendChild(h('hr')); return; }
      if (it.group) { pop.appendChild(h('div', { class: 'grp', text: it.group })); return; }
      var dis = !!val(it.disabled), chk = it.checked ? !!val(it.checked) : null;
      var row = h('button', { type: 'button', role: chk === null ? 'menuitem' : 'menuitemradio', tabindex: '-1', 'aria-disabled': dis ? 'true' : null,
        'aria-checked': chk === null ? null : String(chk), title: it.hint || null }, [
        h('span', { class: 'tick' }, [chk ? D.icon('check') : null]), h('span', { text: val(it.label) }), it.shortcut ? h('span', { class: 'sc', text: it.shortcut }) : null
      ]);
      row.addEventListener('click', function () { if (dis) return; close(); if (it.action) it.action(); });
      row.addEventListener('keydown', function (ev) {
        var k = items.indexOf(row);
        if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(k + 1) % items.length].focus(); }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(k - 1 + items.length) % items.length].focus(); }
        if (ev.key === 'Escape') { ev.preventDefault(); close(); btn.focus(); }
        if (ev.key === 'ArrowRight') { ev.preventDefault(); openMenu((i + 1) % spec.length, true); }
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); openMenu((i - 1 + spec.length) % spec.length, true); }
      });
      items.push(row); pop.appendChild(row);
    });
    document.body.appendChild(pop);
    var r = btn.getBoundingClientRect();
    var left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8);
    pop.style.left = Math.max(8, left) + 'px'; pop.style.top = (r.bottom + 4) + 'px';
    if (focusFirst) { var f = items.find(function (x) { return x.getAttribute('aria-disabled') !== 'true'; }); if (f) f.focus(); }
  }

  function close() {
    if (pop) { pop.remove(); pop = null; }
    if (openIdx >= 0 && buttons[openIdx]) buttons[openIdx].setAttribute('aria-expanded', 'false');
    openIdx = -1;
  }

  return { build: build, close: close };
})();
