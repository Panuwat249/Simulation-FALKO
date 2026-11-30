/*
 * ui/dialog.js  หน้าต่าง dialog แบบ modal (เลียน "Input: ..." ของ FALKO แต่ขอบมน)
 * ------------------------------------------------------------
 *   var d = FALKO.ui.dialog.open({
 *     title: 'Input: Trip',
 *     body: element | function (bodyEl) { ... },
 *     buttons: [{ label: 'OK', primary: true, action: function () { return false; } }   (คืน false = ไม่ปิดหน้าต่าง), { label: 'Cancel' }],
 *     onClose: fn
 *   });
 *   d.close();
 * Esc = ปิด, Enter ในช่องกรอก = ปุ่ม primary, Tab วนอยู่ในหน้าต่าง
 */
FALKO.ui.dialog = (function () {
  var D = FALKO.ui.dom, h = D.h;
  var stack = [];

  function open(opt) {
    var prevFocus = document.activeElement;
    var body = h('div', { class: 'dlg-body' });
    if (typeof opt.body === 'function') opt.body(body); else if (opt.body) body.appendChild(opt.body);
    var titleId = 'dlg-t-' + Date.now();
    var foot = h('div', { class: 'dlg-foot' });
    var dlg = h('div', { class: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, style: opt.width ? 'width:' + opt.width : null }, [
      h('div', { class: 'dlg-title' }, [h('h2', { id: titleId, text: opt.title || '' }),
        h('button', { class: 'x', type: 'button', 'aria-label': 'ปิด', onclick: function () { close(); } }, [D.icon('close')])]),
      body, foot
    ]);
    var back = h('div', { class: 'dlg-backdrop' }, [dlg]);
    var primary = null;
    (opt.buttons || [{ label: 'OK', primary: true }]).forEach(function (b) {
      var btn = h('button', { class: 'btn' + (b.primary ? ' btn-primary' : ''), type: 'button', text: b.label });
      btn.addEventListener('click', function () {
        var r = b.action ? b.action() : undefined;
        if (r !== false) close();
      });
      if (b.primary) primary = btn;
      foot.appendChild(btn);
    });
    back.addEventListener('mousedown', function (ev) { if (ev.target === back) close(); });
    dlg.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
      if (ev.key === 'Enter' && primary && ev.target.tagName === 'INPUT' && ev.target.type !== 'checkbox') { ev.preventDefault(); primary.click(); }
      if (ev.key === 'Tab') {
        var f = Array.prototype.filter.call(dlg.querySelectorAll('button, input, textarea, [tabindex="0"]'), function (x) { return !x.disabled && x.offsetParent !== null; });
        if (!f.length) return;
        if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
        else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
      }
    });
    document.body.appendChild(back);
    var first = body.querySelector('input:not([readonly]):not([disabled]), textarea, button') || primary;
    if (first) setTimeout(function () { first.focus(); }, 20);

    var api = { el: dlg, body: body, close: close };
    stack.push(api);
    function close() {
      if (!back.parentNode) return;
      back.remove();
      stack.splice(stack.indexOf(api), 1);
      if (opt.onClose) opt.onClose();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    }
    return api;
  }

  /* กล่องข้อความแบบ FALKO (info / warning / error / question) */
  function message(kind, title, text, buttons) {
    var ic = { info: 'info', warning: 'warn', error: 'err', question: 'info' }[kind] || 'info';
    return open({ title: title, body: D.h('div', { class: 'msg ' + (kind === 'error' ? 'error' : kind === 'warning' ? 'warning' : '') }, [D.icon(ic), D.h('div', {}, [text])]), buttons: buttons });
  }

  function isOpen() { return stack.length > 0; }
  return { open: open, message: message, isOpen: isOpen };
})();
