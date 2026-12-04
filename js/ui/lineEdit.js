/*
 * ui/lineEdit.js  เมนูแก้ไขเส้นกราฟ (คลิกเส้นใน Time Distance Diagram)
 * ------------------------------------------------------------
 * คลิกเส้นบริการ -> เมนู: เลื่อนเวลา, แก้เวลาถึง/ออก/จอดรายสถานี, ชานชาลา, คัดลอก/สร้างเส้นเพิ่ม, ลบ,
 *   ตัดเชื่อม (รถเข้า depot), ใช้รถออกจาก depot, เปลี่ยนเป็นนำรถเข้า depot, เชื่อมกับเส้นอื่น (คลิกเส้นปลายทาง), ยกเลิกการแก้ไข
 * คลิกเส้น depot -> เมนูของเส้นบริการก่อน/หลังที่ต่อกัน
 * ทุกคำสั่งเขียนเป็นบรรทัด EDIT ต่อท้ายโค้ดแผน (core/edits.js) แล้วสร้างตารางใหม่ (Undo = Ctrl+Z / Edit > Undo)
 */
FALKO.ui.lineEdit = (function () {
  var D = FALKO.ui.dom, T = FALKO.core.time, h = D.h;
  var app = null, pop = null, linkFrom = null, hi = null, onChange = null;
  var HEAD = '# ---- แก้ไขเส้นรายเที่ยว (คลิกเส้นใน Time Distance Diagram) ใช้ตามลำดับบนลงล่าง ลบบรรทัด = ยกเลิก ----';

  function init(a, changed) { app = a; onChange = changed; document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { close(); if (linkFrom) cancelLink(); } }); }
  function close() { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', outside, true); } }
  function outside(ev) { if (pop && !pop.contains(ev.target)) close(); }
  function changed() { if (onChange) onChange(); }

  function addEdits(lines, label) {
    var code = app.getCode().replace(/\s+$/, '');
    if (code.indexOf(HEAD) < 0) code += '\n\n' + HEAD;
    app.applyCode(code + '\n' + lines.join('\n') + '\n', label);
    var R = app.getResult();
    var bad = (R.warnings || []).filter(function (w) { return /^EDIT /.test(w.msg) && lines.some(function (l) { return w.msg.indexOf(l.replace(/^EDIT /, '')) >= 0; }); });
    if (bad.length) FALKO.ui.dialog.message('warning', 'แก้ไขเส้น', bad.map(function (w) { return w.msg; }).join('\n'));
    else if (D.toast) D.toast(label + ' แล้ว (Undo ได้)');
  }
  function removeEditsOf(ref) {
    var esc = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp('^EDIT \\S+ (.* )?' + esc + '( |$)');
    var lines = app.getCode().split('\n'), kept = lines.filter(function (l) { return !re.test(l.trim()); });
    if (kept.length === lines.length) return;
    app.applyCode(kept.join('\n'), 'ยกเลิกการแก้ไขเส้น ' + ref);
  }

  function name(r) { return r.trainId + ' (' + r.dir + ' ' + r.origin + ' ' + T.fmt(r.dep) + ')'; }
  function vehicleOf(R, r) { return R.sched.vehicles.find(function (v) { return v.runs.indexOf(r) >= 0; }); }

  /* คลิกเส้นในกราฟ */
  function click(run, x, y) {
    var R = app.getResult(); if (!R || !R.sched) return;
    if (linkFrom) {
      if (run.type !== 'SERVICE') { D.toast && D.toast('เลือกเส้นบริการ (เส้นทึบ) ที่ต้องการเชื่อม หรือกด Esc ยกเลิก'); return; }
      var a = linkFrom; linkFrom = null; hi = null;
      if (run.ref === a.ref) { cancelLink(); return; }
      if (a.reverse) addEdits(['EDIT LINK ' + run.ref + ' ' + a.ref], 'เชื่อม ' + run.trainId + ' -> ' + a.label);
      else addEdits(['EDIT LINK ' + a.ref + ' ' + run.ref], 'เชื่อม ' + a.label + ' -> ' + run.trainId);
      return;
    }
    hi = run.ref || null; changed();
    if (run.type === 'SERVICE') menu(serviceItems(R, run), x, y, name(run) + ' · Train ' + (10 + run.vehicle));
    else {
      var v = vehicleOf(R, run), i = v ? v.runs.indexOf(run) : -1, prev = null, next = null;
      for (var a2 = i - 1; v && a2 >= 0; a2--) if (v.runs[a2].type === 'SERVICE') { prev = v.runs[a2]; break; }
      for (var b2 = i + 1; v && b2 < v.runs.length; b2++) if (v.runs[b2].type === 'SERVICE') { next = v.runs[b2]; break; }
      var items = [];
      if (prev && run.type === 'PULL_IN') items.push({ group: 'รถเข้า depot หลังเที่ยว ' + name(prev) },
        { label: 'ไม่ต้องเข้า depot: ให้รถวิ่งต่อเส้นอื่น... (คลิกเส้นปลายทาง)', action: function () { startLink(prev); } },
        { label: 'เมนูของเส้น ' + prev.trainId + '...', action: function () { click(prev, x, y); } });
      if (next && run.type === 'PULL_OUT') items.push({ group: 'รถออกจาก depot มาวิ่งเที่ยว ' + name(next) },
        { label: 'ไม่ต้องออกจาก depot: ใช้รถจากเส้นอื่น... (คลิกเส้นต้นทาง)', action: function () { startLink(next, true); } },
        { label: 'เมนูของเส้น ' + next.trainId + '...', action: function () { click(next, x, y); } });
      if (!items.length) items.push({ label: 'เส้น depot ระบบสร้างให้เอง: แก้ที่เส้นบริการก่อน/หลัง', disabled: true });
      menu(items, x, y, (run.type === 'PULL_IN' ? 'Pull-In ' : 'Pull-Out ') + run.trainId + ' · Train ' + (10 + run.vehicle));
    }
  }

  function serviceItems(R, r) {
    var v = vehicleOf(R, r), i = v ? v.runs.indexOf(r) : -1;
    var hasNext = v && v.runs.slice(i + 1).some(function (x) { return x.type === 'SERVICE'; });
    var hasPrev = v && v.runs.slice(0, i).some(function (x) { return x.type === 'SERVICE'; });
    var edited = (app.getCode().match(new RegExp('^EDIT .*' + r.ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( |$)', 'gm')) || []).length;
    return [
      { group: 'เวลา' },
      { label: 'เลื่อนเวลาเส้นนี้...', action: function () { shiftDialog(r, false); } },
      { label: 'เลื่อนเส้นนี้และทุกเส้นต่อจากนี้ของ Train ' + (10 + r.vehicle) + '...', action: function () { shiftDialog(r, true); } },
      { label: 'แก้เวลาถึง / ออก / จอด รายสถานี...', action: function () { timesDialog(r); } },
      { label: 'เปลี่ยนชานชาลา...', action: function () { platDialog(r); } },
      { group: 'เส้น' },
      { label: 'คัดลอกเส้นนี้ / สร้างเส้นเพิ่ม...', action: function () { copyDialog(r); } },
      { label: 'ลบเส้นนี้ (จัดรถใหม่)', action: function () { confirmDo('ลบเส้น ' + name(r) + ' ออกจากตาราง?', ['EDIT DELETE ' + r.ref], 'ลบเส้น ' + r.trainId); } },
      { group: 'การเชื่อมรถ (Train ' + (10 + r.vehicle) + ')' },
      { label: 'ตัดเชื่อมหลังเส้นนี้ (รถเข้า depot, เส้นถัดไปใช้รถใหม่)', disabled: !hasNext, action: function () { addEdits(['EDIT CUT ' + r.ref], 'ตัดเชื่อมหลัง ' + r.trainId); } },
      { label: 'ให้เส้นนี้ใช้รถออกจาก depot (ตัดจากเส้นก่อนหน้า)', disabled: !hasPrev, action: function () { addEdits(['EDIT FROMDEPOT ' + r.ref], r.trainId + ' ออกจาก depot'); } },
      { label: 'เชื่อมต่อจากเส้นนี้ไปเส้นอื่น... (คลิกเส้นปลายทาง)', action: function () { startLink(r); } },
      { label: 'เปลี่ยนเส้นนี้จากวิ่งบริการเป็นนำรถเข้า depot', action: function () { confirmDo('เส้น ' + name(r) + ' จะไม่วิ่งบริการ รถเข้า depot แทน และเส้นถัดไปของรถคันนี้ใช้รถใหม่จาก depot', ['EDIT TODEPOT ' + r.ref], r.trainId + ' เข้า depot'); } },
      { sep: true },
      { label: 'ยกเลิกการแก้ไขของเส้นนี้ (' + edited + ' บรรทัด)', disabled: !edited, action: function () { removeEditsOf(r.ref); } },
      { label: 'เปิด Input: Trip ' + r.trip + '...', action: function () { app.openObject('trip', r.trip); } }
    ];
  }

  function menu(items, x, y, title) {
    close();
    pop = h('div', { class: 'menu-pop', role: 'menu', 'aria-label': title });
    pop.appendChild(h('div', { class: 'grp', style: 'font-weight:600;color:var(--c-text)', text: title }));
    var btns = [];
    items.forEach(function (it) {
      if (it.sep) { pop.appendChild(h('hr')); return; }
      if (it.group) { pop.appendChild(h('div', { class: 'grp', text: it.group })); return; }
      var b = h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-disabled': it.disabled ? 'true' : null }, [h('span', { text: it.label })]);
      b.addEventListener('click', function () { if (it.disabled) return; close(); it.action(); });
      b.addEventListener('keydown', function (ev) {
        var k = btns.indexOf(b);
        if (ev.key === 'ArrowDown') { ev.preventDefault(); btns[(k + 1) % btns.length].focus(); }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); btns[(k - 1 + btns.length) % btns.length].focus(); }
      });
      btns.push(b); pop.appendChild(b);
    });
    document.body.appendChild(pop);
    pop.style.left = Math.max(8, Math.min(x, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, Math.min(y, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    var f = btns.find(function (b) { return b.getAttribute('aria-disabled') !== 'true'; }); if (f) f.focus();
    setTimeout(function () { document.addEventListener('mousedown', outside, true); }, 0);
  }

  function startLink(r, reverse) {
    linkFrom = { ref: r.ref, label: r.trainId, reverse: !!reverse };
    hi = r.ref; changed();
    app.status(reverse ? 'คลิกเส้นบริการที่รถคันนั้นจะวิ่งก่อนมาวิ่ง ' + r.trainId + ' (Esc = ยกเลิก)' : 'คลิกเส้นบริการที่จะให้รถของ ' + r.trainId + ' วิ่งต่อ (Esc = ยกเลิก)');
    if (D.toast) D.toast(reverse ? 'คลิกเส้นที่รถจะวิ่งก่อน ' + r.trainId : 'คลิกเส้นที่ต้องการเชื่อมต่อจาก ' + r.trainId);
  }
  function cancelLink() { linkFrom = null; hi = null; app.status('ยกเลิกการเชื่อมเส้น'); changed(); }

  function confirmDo(text, lines, label) {
    FALKO.ui.dialog.open({ title: 'แก้ไขเส้น', width: '520px', body: h('p', { text: text }),
      buttons: [{ label: 'ตกลง', primary: true, action: function () { addEdits(lines, label); } }, { label: 'Cancel' }] });
  }
  function row(l, c, help) { return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: l }), h('div', { class: 'field' }, [c, help ? h('div', { class: 'help', text: help }) : null])]); }

  function shiftDialog(r, next) {
    var inp = h('input', { class: 'input mono', value: '-0:30', 'aria-label': 'เวลาที่เลื่อน' }), err = h('div');
    var quick = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, ['-2:00', '-1:00', '-0:30', '+0:30', '+1:00', '+2:00'].map(function (v) {
      return h('button', { type: 'button', class: 'btn btn-sm', text: v, onclick: function () { inp.value = v; } });
    }));
    FALKO.ui.dialog.open({ title: next ? 'เลื่อนเส้นนี้และเส้นต่อจากนี้ของ Train ' + (10 + r.vehicle) : 'เลื่อนเวลาเส้น ' + r.trainId, width: '560px',
      body: h('div', { style: 'display:grid;gap:12px' }, [h('div', { class: 'muted', text: name(r) + ' ถึง ' + r.dest + ' ' + T.fmt(r.arr) }),
        row('เลื่อน (+ช้าลง / -เร็วขึ้น)', inp, 'นาที:วินาที เช่น -0:30 = ออกเร็วขึ้น 30 วินาที, +1:00 = ช้าลง 1 นาที'), quick, err]),
      buttons: [{ label: 'OK', primary: true, action: function () {
        var v = inp.value.trim(); if (!/^[+-]/.test(v)) v = '+' + v;
        if (!FALKO.core.edits.delta(v) || FALKO.core.edits.delta(v).rel == null) { err.innerHTML = ''; err.appendChild(D.msgItem('error', 'รูปแบบเวลาไม่ถูกต้อง เช่น -0:30 หรือ +1:00')); return false; }
        addEdits(['EDIT ' + (next ? 'SHIFTNEXT ' : 'SHIFT ') + r.ref + ' ' + v], 'เลื่อน ' + r.trainId + ' ' + v);
      } }, { label: 'Cancel' }] });
  }

  function timesDialog(r) {
    var rows = [], err = h('div');
    var tbl = h('table', { class: 'data', style: 'width:100%' }, [h('thead', {}, [h('tr', {}, [h('th', { text: 'สถานี' }), h('th', { text: 'ถึง' }), h('th', { text: 'ออก' }), h('th', { text: 'จอด' })])])]);
    var tb = h('tbody'); tbl.appendChild(tb);
    r.stops.forEach(function (s) {
      if (s.pass || s.depot) return;
      var a = s.arr != null ? h('input', { class: 'input mono', value: T.fmt(s.arr), 'aria-label': 'เวลาถึง ' + s.st, style: 'width:100px' }) : h('span', { class: 'muted', text: '-' });
      var d = s.dep != null ? h('input', { class: 'input mono', value: T.fmt(s.dep), 'aria-label': 'เวลาออก ' + s.st, style: 'width:100px' }) : h('span', { class: 'muted', text: '-' });
      var dw = h('span', { class: 'mono', text: s.arr != null && s.dep != null ? T.fmtDur(s.dep - s.arr) : '' });
      rows.push({ s: s, a: s.arr != null ? a : null, d: s.dep != null ? d : null });
      tb.appendChild(h('tr', {}, [h('td', { text: s.st }), h('td', {}, [a]), h('td', {}, [d]), h('td', {}, [dw])]));
    });
    FALKO.ui.dialog.open({ title: 'แก้เวลาถึง / ออก / จอด: ' + r.trainId, width: '600px',
      body: h('div', { style: 'display:grid;gap:10px' }, [h('div', { class: 'help', text: 'แก้เวลาถึง = เปลี่ยนเวลาวิ่งเข้าสถานี, แก้เวลาออก = เปลี่ยนเวลาจอด ; สถานีหลังจากนั้นเลื่อนตามอัตโนมัติ (hh:mm:ss)' }), tbl, err]),
      buttons: [{ label: 'OK', primary: true, action: function () {
        var lines = [], bad = null;
        rows.forEach(function (x) {
          [['ARR', x.a, x.s.arr], ['DEP', x.d, x.s.dep]].forEach(function (f) {
            if (!f[1] || bad) return;
            var v = f[1].value.trim(); if (v === T.fmt(f[2])) return;
            if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) { bad = x.s.st + ': ' + v; return; }
            lines.push('EDIT ' + f[0] + ' ' + r.ref + ' ' + x.s.st + ' ' + v);
          });
        });
        if (bad) { err.innerHTML = ''; err.appendChild(D.msgItem('error', 'เวลาไม่ถูกต้อง ' + bad)); return false; }
        if (lines.length) addEdits(lines, 'แก้เวลา ' + r.trainId);
      } }, { label: 'Cancel' }] });
  }

  function platDialog(r) {
    var st = r.stops.filter(function (s) { return !s.pass && !s.depot; }).map(function (s) { return s.st; });
    var which = st[st.length - 1], plat = h('input', { class: 'input mono', value: '', placeholder: 'เช่น PTH_WB', 'aria-label': 'ชานชาลา' });
    FALKO.ui.dialog.open({ title: 'เปลี่ยนชานชาลา: ' + r.trainId, width: '560px', body: h('div', { style: 'display:grid;gap:12px' }, [
      row('สถานี', D.segmented(st.map(function (c) { return { value: c, label: c }; }), which, function (v) { which = v; }, 'สถานี')),
      row('ชานชาลา', plat, 'ชื่อชานชาลาแบบ FALKO เช่น PTH_EB, PTH_WB, SVB_CITY_WB, SVB_CITY_EB')]),
      buttons: [{ label: 'OK', primary: true, action: function () { if (!plat.value.trim()) return false; addEdits(['EDIT PLATFORM ' + r.ref + ' ' + which + ' ' + plat.value.trim().toUpperCase()], r.trainId + ' ใช้ชานชาลา ' + plat.value.trim()); } }, { label: 'Cancel' }] });
  }

  function copyDialog(r) {
    var mode = 'rel', rel = h('input', { class: 'input mono', value: '+7:30', 'aria-label': 'เลื่อนจากเส้นเดิม' }), abs = h('input', { class: 'input mono', value: T.fmt(r.dep + 450), 'aria-label': 'เวลาออกต้นทางของเส้นใหม่' }), err = h('div');
    FALKO.ui.dialog.open({ title: 'คัดลอกเส้น / สร้างเส้นเพิ่ม: ' + r.trainId, width: '600px', body: h('div', { style: 'display:grid;gap:12px' }, [
      h('div', { class: 'muted', text: 'เส้นใหม่วิ่งเส้นทางและเวลาจอดเหมือน ' + name(r) + ' ; ระบบจัดรถให้ใหม่ (รถว่างที่ปลายทางหรือออกจาก depot)' }),
      row('กำหนดเวลาโดย', D.segmented([{ value: 'rel', label: 'เลื่อนจากเส้นเดิม' }, { value: 'abs', label: 'เวลาออกต้นทาง' }], mode, function (v) { mode = v; }, 'โหมด')),
      row('เลื่อน', rel, 'นาที:วินาที เช่น +7:30 หรือ -5:00'), row('เวลาออก ' + r.origin, abs, 'hh:mm:ss'), err]),
      buttons: [{ label: 'OK', primary: true, action: function () {
        var v = mode === 'rel' ? rel.value.trim() : '@' + abs.value.trim();
        if (mode === 'rel' && !/^[+-]/.test(v)) v = '+' + v;
        if (!FALKO.core.edits.delta(v)) { err.innerHTML = ''; err.appendChild(D.msgItem('error', 'เวลาไม่ถูกต้อง')); return false; }
        addEdits(['EDIT COPY ' + r.ref + ' ' + v], 'คัดลอก ' + r.trainId + ' ' + v);
      } }, { label: 'Cancel' }] });
  }

  return { init: init, click: click, close: close, highlight: function () { return hi; }, linking: function () { return !!linkFrom; } };
})();
