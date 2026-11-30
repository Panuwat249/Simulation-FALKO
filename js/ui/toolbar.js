/*
 * ui/toolbar.js  แถบเครื่องมือแบบ FALKO พร้อม Quick-Info-Text (กล่องเหลือง) เมื่อชี้ค้าง
 * ------------------------------------------------------------
 * build(el, groups)
 *   groups = [[ { id, icon, tip, action, pressed:fn, disabled:fn, hot:bool }, ... ], ...]
 * refresh() อัปเดตสถานะ pressed/disabled ทุกปุ่ม (เรียกหลังเปลี่ยน view หรือสร้างตาราง)
 * animSlot  = element ว่างท้าย toolbar สำหรับปุ่มควบคุม Animation (views/animation.js เติมเอง)
 */
FALKO.ui.toolbar = (function () {
  var D = FALKO.ui.dom, h = D.h;
  var tools = [], qi, qiTimer, animSlot;

  function build(el, groups) {
    qi = D.$('quickInfo');
    groups.forEach(function (g, gi) {
      if (gi) el.appendChild(h('span', { class: 'sep', 'aria-hidden': 'true' }));
      var grp = h('div', { class: 'grp', role: 'group' });
      g.forEach(function (t) {
        var b = h('button', { class: 'tool' + (t.hot ? ' hot' : ''), type: 'button', 'aria-label': t.tip, 'data-tool': t.id }, [D.icon(t.icon)]);
        b.addEventListener('click', function () { hideQi(); if (!b.disabled) t.action(); });
        b.addEventListener('mouseenter', function () { showQi(b, t.tip); });
        b.addEventListener('mouseleave', hideQi);
        b.addEventListener('focus', function () { showQi(b, t.tip); });
        b.addEventListener('blur', hideQi);
        t.el = b; tools.push(t); grp.appendChild(b);
      });
      el.appendChild(grp);
    });
    animSlot = h('div', { class: 'anim', id: 'animTools' });
    el.appendChild(h('span', { class: 'sep', 'aria-hidden': 'true' }));
    el.appendChild(animSlot);
    refresh();
    return animSlot;
  }

  function showQi(b, text) {
    clearTimeout(qiTimer);
    qiTimer = setTimeout(function () {
      qi.textContent = text; qi.hidden = false;
      var r = b.getBoundingClientRect();
      qi.style.left = Math.min(r.left, window.innerWidth - qi.offsetWidth - 8) + 'px';
      qi.style.top = (r.bottom + 6) + 'px';
    }, 450);
  }
  function hideQi() { clearTimeout(qiTimer); if (qi) qi.hidden = true; }

  function refresh() {
    tools.forEach(function (t) {
      if (t.pressed) t.el.setAttribute('aria-pressed', t.pressed() ? 'true' : 'false');
      t.el.disabled = t.disabled ? !!t.disabled() : false;
    });
  }
  function setBusy(id, busy) { var t = tools.find(function (x) { return x.id === id; }); if (t) { if (busy) t.el.setAttribute('aria-busy', 'true'); else t.el.removeAttribute('aria-busy'); } }

  return { build: build, refresh: refresh, setBusy: setBusy, getAnimSlot: function () { return animSlot; } };
})();
