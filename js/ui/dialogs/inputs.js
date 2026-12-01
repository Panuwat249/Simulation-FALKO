/*
 * ui/dialogs/inputs.js  หน้าต่าง "Input: ..." ของวัตถุในตารางเชิงสัญลักษณ์ (เมนู Timetable)
 * ------------------------------------------------------------
 * ช่องกรอกเลียนคู่มือ FALKO (benutzerhandbuch/fahrplan_editor.htm):
 *   Input: Trip         Name, Line/Set, Trip Type, active, Gap, Slot 1..n ("7-9:30 600"), + เวลาจอด, OFFSET
 *   Input: Line         Stops / modify Times (เวลาจอดแต่ละสถานีของทิศนั้น)
 *   Input: Set          Structure (L0+L1), Ser. Gap = OFFSET
 *   Input: Vehicles     Name, Train Type, Numbers (11-16), Pull-Out/Temporary/Pull-In Depots
 *   Input: Depot        Name, Type, Capacity, Minimum Dwell Time
 *   Input: Circulation  Trips ที่ใช้รถชุดนี้ (ติ๊กออก = Trip ไม่ active)
 *   Input: Initial Delay (Simulation > Disturbances)
 * กด OK -> สร้างข้อความโค้ดใหม่ -> app.applyCode(text, คำอธิบาย) -> สร้างตารางใหม่
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.inputs = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time, G = FALKO.core.codeGen, E = FALKO.core.codeEdit;
  var app;
  function init(appApi) { app = appApi; }

  function input(value, attrs) { var i = h('input', Object.assign({ class: 'input', value: value == null ? '' : value, spellcheck: 'false' }, attrs || {})); return i; }
  function row(label, control, help) {
    return h('div', { class: 'dlg-grid two' }, [h('label', { class: 'label', style: 'font-size:13px;font-weight:500', text: label }), h('div', { class: 'field' }, [control, help ? h('div', { class: 'help', text: help }) : null])]);
  }
  function durStr(sec) { return sec == null ? '' : G.dur(sec); }
  function cloneTrip(t) { return JSON.parse(JSON.stringify(t)); }
  function model() { return app.getResult() && app.getResult().model; }
  function blankTrip(name) { return { name: name, line: 'CITY', dir: 'BOTH', slots: [], departs: [], dwell: { EB: {}, WB: {}, ANY: { ALL: 30 } }, offset: null, gap: 0, active: true }; }

  /* ================= Input: Trip ================= */
  function trip(name) {
    var M = model(); if (!M) return;
    var orig = name ? M.trips.find(function (t) { return t.name === name; }) : null;
    var t = orig ? cloneTrip(orig) : blankTrip('F' + M.trips.length);
    if (!t.dwell.ANY) t.dwell.ANY = {};

    var nameI = input(t.name, { 'aria-label': 'Name' });
    var line = t.line, dir = t.dir;
    var lineSeg = D.segmented(Object.keys(FALKO.core.expand.allLines(M)).map(function (k) { return { value: k, label: k }; }), line, function (v) { line = v; }, 'Line/Set');
    var dirSeg = D.segmented([{ value: 'BOTH', label: 'ไป-กลับ (L+L)' }, { value: 'EB', label: 'EB เท่านั้น' }, { value: 'WB', label: 'WB เท่านั้น' }], dir, function (v) { dir = v; }, 'ทิศ');
    var typeSeg = D.segmented([{ value: 'R', label: 'Regular Trip' }, { value: 'C', label: 'Connection Trip' }], 'R', function () {}, 'Trip Type');
    typeSeg.lastChild.disabled = true; typeSeg.lastChild.title = 'Connection Trip ยังไม่รองรับในแบบจำลองนี้';
    var activeC = h('input', { type: 'checkbox' }); activeC.checked = t.active !== false;
    var gapI = input(t.gap || 0, { inputmode: 'numeric', 'aria-label': 'Gap [s]' });

    // ---- Slots ----
    var slotBox = h('div', { class: 'slot-rows' });
    var slotInputs = [];
    function addSlot(text) {
      var i = input(text, { placeholder: '7-9:30 600  หรือ  8:10 5:20', 'aria-label': 'Slot' });
      var desc = h('div', { class: 'desc' });
      var del = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': 'ลบ Slot นี้', title: 'ลบ Slot' }, [D.icon('trash')]);
      var r = h('div', { class: 'slot-row' }, [h('div', { class: 'lab' }), h('div', {}, [i, desc]), del]);
      function upd() {
        var p = G.parseFalkoSlot(i.value);
        i.setAttribute('aria-invalid', p.error ? 'true' : 'false');
        desc.className = 'desc' + (p.error ? ' bad' : '');
        desc.textContent = p.error ? p.error : p.slot ? G.describeSlot(p.slot) : p.departs ? 'เที่ยวเดี่ยว ' + p.departs.length + ' เที่ยว: ' + p.departs.map(G.clk).join(', ') : 'ว่าง (ไม่ใช้)';
      }
      i.addEventListener('input', upd);
      del.addEventListener('click', function () { r.remove(); slotInputs.splice(slotInputs.indexOf(i), 1); relabel(); });
      slotInputs.push(i); slotBox.appendChild(r); upd(); relabel();
      return i;
    }
    function relabel() { Array.prototype.forEach.call(slotBox.children, function (r, k) { r.firstChild.textContent = (k + 1) + '. Slot'; }); }
    t.slots.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (s) { addSlot(G.falkoSlot(s)); });
    if (t.departs && t.departs.length) addSlot(t.departs.map(T.fmtFalkoClock).join(' '));
    // จำนวนช่อง Slot = จำนวน Slot มากสุดในแผน (ค่าเดียวกับ default_slot_anzahl ใน .par ที่ Export) ให้ FALKO กับเว็ปแสดงเท่ากัน
    var nBox = Math.max(1, Math.max.apply(null, [0].concat(M.trips.map(function (x) { return x.slots.length + (x.departs && x.departs.length ? 1 : 0); }))));
    while (slotInputs.length < nBox) addSlot('');

    // ---- dwell + offset ----
    var dw = t.dwell;
    var dAllEB = input(dw.EB.ALL != null ? dw.EB.ALL : dw.ANY.ALL != null ? dw.ANY.ALL : 30, { inputmode: 'numeric' });
    var dAllWB = input(dw.WB.ALL != null ? dw.WB.ALL : dw.ANY.ALL != null ? dw.ANY.ALL : 30, { inputmode: 'numeric' });
    var Ld = FALKO.core.expand.lineDef(t.line, M);
    var firstSt = Ld.stops[0], lastSt = Ld.stops[Ld.stops.length - 1];
    var dFirst = input(dw.ANY[firstSt] != null ? dw.ANY[firstSt] : 180, { inputmode: 'numeric' });
    var dLast = input(dw.ANY[lastSt] != null ? dw.ANY[lastSt] : 180, { inputmode: 'numeric' });
    var offI = input(t.offset != null ? durStr(t.offset) : '', { placeholder: 'อัตโนมัติ' + (orig && orig.effectiveOffset ? ' (' + durStr(orig.effectiveOffset) + ')' : '') });
    var err = h('div', { class: 'field' });

    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', nameI),
      row('Line/Set', h('div', { style: 'display:grid;gap:6px' }, [lineSeg, dirSeg]), 'CITY = จอดทุกสถานี, EXPRESS = MAS-SVB ไม่จอดระหว่างทาง, R.. = Line ที่ลากเองบนราง (Timetable > Insert Line) ; ไป-กลับ = Line set แบบ serial (L' + 'EB + L' + 'WB)'),
      row('Trip Type', typeSeg),
      row('active', h('label', { class: 'check' }, [activeC, 'ใช้ Trip นี้ในการสร้างตาราง'])),
      row('Gap [s]', gapI, 'เลื่อนเวลาทุกเที่ยวของ Trip นี้เพิ่มอีกกี่วินาที'),
      h('fieldset', {}, [h('legend', { text: 'Slots: "เริ่ม-สิ้นสุด headway(วินาที)" หรือ รายการเวลาเที่ยวเดี่ยว (เหมือนช่อง Slot ใน FALKO)' }), slotBox,
        h('div', {}, [h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { addSlot('').focus(); } }, [D.icon('plus'), 'เพิ่ม Slot'])])]),
      h('fieldset', {}, [h('legend', { text: 'เวลาจอด [s] (Stops / modify Times)' }), h('div', { class: 'dwell-grid' }, [
        h('div', { class: 'field' }, [h('label', { text: 'จอด EB' }), dAllEB]), h('div', { class: 'field' }, [h('label', { text: 'จอด WB' }), dAllWB]),
        h('div', { class: 'field' }, [h('label', { text: firstSt }), dFirst]), h('div', { class: 'field' }, [h('label', { text: lastSt }), dLast])]),
        h('div', { class: 'help', style: 'font-size:12px;color:var(--c-text-muted)', text: 'จอด EB/WB = ทุกสถานีระหว่างทาง ; ' + firstSt + '/' + lastSt + ' = เวลาจอดกลับหัวรถที่ปลายทาง ; ตั้งค่ารายสถานีได้ที่ Input: Line (ดับเบิลคลิก L...)' })]),
      row('OFFSET [m:s]', offI, 'เที่ยวกลับ (WB) ออกจากปลายทางหลังเที่ยว EB ออกต้นทางเท่านี้ ว่าง = คำนวณเอง'),
      err
    ]);

    var buttons = [{ label: 'OK', primary: true, action: function () {
      err.innerHTML = '';
      var problems = [];
      var nm = nameI.value.trim().replace(/\s+/g, '_');
      if (!nm) problems.push('ต้องใส่ Name');
      if (M.trips.some(function (x) { return x.name === nm && x !== orig; })) problems.push('ชื่อ ' + nm + ' ซ้ำกับ Trip อื่น');
      var slots = [], departs = [];
      slotInputs.forEach(function (i, k) {
        var p = G.parseFalkoSlot(i.value);
        if (p.error) problems.push('Slot ' + (k + 1) + ': ' + p.error);
        if (p.slot) slots.push(p.slot);
        if (p.departs) departs = departs.concat(p.departs);
      });
      slots.sort(function (a, b) { return a.start - b.start; });
      for (var k = 1; k < slots.length; k++) if (slots[k].start < slots[k - 1].end) problems.push('Slot ทับช่วงเวลากัน (' + G.clk(slots[k - 1].start) + '-' + G.clk(slots[k - 1].end) + ' กับ ' + G.clk(slots[k].start) + '-' + G.clk(slots[k].end) + ') FALKO ไม่อนุญาตให้ Slot ทับกัน');
      if (!slots.length && !departs.length) problems.push('ต้องมีอย่างน้อย 1 Slot');
      var off = offI.value.trim() ? T.parseDuration(offI.value) : null;
      if (offI.value.trim() && isNaN(off)) problems.push('OFFSET อ่านไม่ได้ (ใช้ 29:12)');
      var nums = [gapI, dAllEB, dAllWB, dFirst, dLast].map(function (i) { return +i.value; });
      if (nums.some(function (n) { return isNaN(n) || n < 0; })) problems.push('Gap และเวลาจอดต้องเป็นตัวเลขวินาที');
      if (problems.length) { problems.forEach(function (p) { err.appendChild(D.msgItem('error', p)); }); return false; }

      var nt = { name: nm, line: line, dir: dir, active: activeC.checked, gap: nums[0], slots: slots, departs: departs, offset: off,
                 dwell: { EB: {}, WB: {}, ANY: {} } };
      // เก็บค่าจอดรายสถานีเดิมไว้ (ตั้งจาก Input: Line)
      ['EB', 'WB', 'ANY'].forEach(function (d) { Object.keys(t.dwell[d] || {}).forEach(function (st) { if (st !== 'ALL') nt.dwell[d][st] = t.dwell[d][st]; }); });
      if (nums[1] === nums[2]) nt.dwell.ANY.ALL = nums[1]; else { nt.dwell.EB.ALL = nums[1]; nt.dwell.WB.ALL = nums[2]; }
      var L2 = FALKO.core.expand.lineDef(line, M);
      nt.dwell.ANY[L2.stops[0]] = nums[3]; nt.dwell.ANY[L2.stops[L2.stops.length - 1]] = nums[4];
      var text = E.replaceTrip(app.getCode(), orig ? orig.name : null, G.tripBlock(nt));
      app.applyCode(text, (orig ? 'แก้ Trip ' : 'เพิ่ม Trip ') + nm);
      app.select({ kind: 'trip', id: nm });
    } }, { label: 'Cancel' }];
    if (orig) buttons.splice(1, 0, { label: 'Remove Object', action: function () { removeTrip(orig.name); } });
    FALKO.ui.dialog.open({ title: 'Input: Trip' + (orig ? " '" + orig.name + "'" : ''), body: body, buttons: buttons, width: '760px' });
  }

  function removeTrip(name) {
    var M = model();
    // ลบ Trip สุดท้ายได้ (แผนว่างใช้ได้) ; LINEDEF ของ Trip ยังอยู่ (แสดงเป็น Line เส้นประ "ยังไม่มี Trip")
    if (!M.trips.some(function (t) { return t.name === name; })) return false;
    app.applyCode(E.removeTrip(app.getCode(), name), 'ลบ Trip ' + name);
    app.select(null);
  }

  /* ================= Input: Line (Stops / modify Times) ================= */
  function line(lineName) {
    var M = model(); if (!M) return;
    var L = FALKO.ui.views.topology.linesOf(M).find(function (l) { return l.name === lineName; });
    if (!L) return;
    var t = cloneTrip(L.trip), dir = L.dir;
    var path = FALKO.core.expand.path(t.line, dir, M);
    var stops = path.filter(function (p) { return !p.pass; });
    var inputs = stops.map(function (p, j) {
      var term = j === 0 || j === stops.length - 1;
      return { st: p.st, term: term, before: FALKO.core.expand.dwellOf(L.trip, dir, p.st, term), el: input(FALKO.core.expand.dwellOf(L.trip, dir, p.st, term), { inputmode: 'numeric', 'aria-label': 'เวลาจอด ' + p.st }) };
    });
    var tbl = h('table', { class: 'data' }, [h('thead', {}, [h('tr', {}, [h('th', { text: 'Stop' }), h('th', { text: 'Dwell Time [s]' }), h('th', { class: 'left', text: 'หมายเหตุ' })])]),
      h('tbody', {}, inputs.map(function (x) { return h('tr', {}, [h('td', { text: x.st }), h('td', {}, [x.el]), h('td', { class: 'left', text: x.term ? 'ต้น/ปลายทาง (กลับหัวรถ)' : '' })]); }))]);
    var col = D.lineColor(M, t.line) || D.vehicleStyle(L.tripIdx + 1).color;
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', input(L.name, { readonly: true })),
      row('Color', h('div', {}, [h('span', { class: 'swatch', style: 'background:' + col + ';width:28px;height:14px' }), D.lineColor(M, t.line) ? ' สีของ Line ' + t.line + ' (LINEDEF COLOR)' : ' ตามสีของ Trip']), null),
      row('Line', h('div', { text: FALKO.core.expand.lineDef(t.line, M).name + ' ทิศ ' + dir + ' (Trip ' + t.name + ', Set ' + L.set + ')' })),
      h('div', { class: 'table-wrap', style: 'max-height:46vh' }, [tbl])
    ]);
    var plats = FALKO.core.topology.linePlatforms(t.line, dir, M).filter(Boolean);
    var ld = FALKO.core.expand.lineDef(t.line, M);
    body.appendChild(h('fieldset', {}, [h('legend', { text: 'เส้นทางบนราง (ชานชาลาที่ใช้)' }),
      h('div', { class: 'mono', style: 'font-size:12px', text: plats.join(' > ') + (ld.via && ld.via[dir] ? '  (ลากเอง)' : '  (ตามชนิดสาย)') }),
      h('p', { class: 'muted', style: 'font-size:12px;margin:6px 0 0', text: ld.custom ? 'แก้เส้นทาง = ลากจุดบนรางใหม่ บันทึกลง LINEDEF ' + t.line : 'สายมาตรฐาน: แก้เส้นทางแล้วระบบสร้าง LINEDEF ใหม่ (R#) ให้ Trip ' + t.name + ' ใช้แทน' })]));
    var dlg = FALKO.ui.dialog.open({ title: "Input: Line '" + L.name + "' Stops / modify Times", body: body, buttons: [{ label: 'แก้เส้นทางบนราง', action: function () {
      setTimeout(function () { FALKO.ui.views.topology.startInsert({ lineId: t.line, dir: dir, tripName: t.name }); }, 0);
    } }, { label: 'OK', primary: true, action: function () {
      var changed = false;
      inputs.forEach(function (x) {
        var v = +x.el.value;
        if (isNaN(v) || v < 0) return;
        if (v !== x.before) { changed = true; if (x.term) t.dwell.ANY[x.st] = v; else t.dwell[dir][x.st] = v; }
      });
      if (changed) app.applyCode(E.replaceTrip(app.getCode(), t.name, G.tripBlock(t)), 'แก้เวลาจอด ' + L.name);
    } }, { label: 'Cancel' }] });
  }

  /* ================= Input: Set ================= */
  function set(setId) {
    var M = model(); if (!M) return;
    var i = +setId.slice(1), t = M.trips[i]; if (!t) return;
    var ln = FALKO.core.expand.lineNames(M)[i], struct = [ln.EB, ln.WB].filter(Boolean).join('+');
    var offI = input(t.offset != null ? durStr(t.offset) : '', { placeholder: 'อัตโนมัติ (' + durStr(t.effectiveOffset) + ')' });
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', input(setId, { readonly: true })),
      row('Structure', input(struct, { readonly: true }), 'serial "+" = เที่ยวบน Line แรกวิ่งต่อเป็น Line ถัดไปด้วยรถคันเดิม'),
      row('Ser. Gap (OFFSET) [m:s]', offI, 'เวลาตั้งแต่ออกต้นทางของ Line แรกจนออกต้นทางของ Line ถัดไป ว่าง = ใช้เวลาวิ่ง + เวลาจอดปลายทาง'),
      row('Trip', input(t.name, { readonly: true }))
    ]);
    FALKO.ui.dialog.open({ title: "Input: Set '" + setId + "'", body: body, buttons: [{ label: 'OK', primary: true, action: function () {
      var v = offI.value.trim(), nt = cloneTrip(t);
      if (v && isNaN(T.parseDuration(v))) { offI.setAttribute('aria-invalid', 'true'); return false; }
      nt.offset = v ? T.parseDuration(v) : null;
      app.applyCode(E.replaceTrip(app.getCode(), t.name, G.tripBlock(nt)), 'แก้ OFFSET ' + setId);
    } }, { label: 'Cancel' }] });
  }

  /* ================= Input: Vehicles ================= */
  function vehicles() {
    var M = model(); if (!M) return;
    var tt = M.trainType;
    var ttSeg = D.segmented(Object.keys(FALKO.core.expand.allTrainTypes(M)).map(function (k) { return { value: k, label: k }; }), tt, function (v) { tt = v; }, 'Train Type');
    var fleet = M.fleet || (app.getResult().sched ? app.getResult().sched.vehicles.length : 6);
    var numI = input('11-' + (10 + fleet), { 'aria-label': 'Numbers' });
    var depC = h('input', { type: 'checkbox' }); depC.checked = M.pullInOut !== 'NONE';
    var need = app.getResult().sched ? app.getResult().sched.vehicles.length : null;
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', input('FZ1', { readonly: true })),
      row('Train Type', ttSeg, 'ข้อมูลจากไฟล์ .zug ; ชนิดรถมีผลกับเวลาวิ่ง'),
      row('Numbers', numI, 'เช่น 11-16 หรือ 11 12 14-17 ; จำนวนเลข = จำนวนรถที่มี (FLEET)' + (need ? ' ; ตารางปัจจุบันต้องใช้ ' + need + ' ขบวน' : '')),
      row('Minimum Number of Vehicles', input('0', { readonly: true })),
      row('Pull-Out / Temporary / Pull-In Depots', h('label', { class: 'check' }, [depC, M.depot.code + ' (สร้างเที่ยว Pull-Out / Pull-In)']))
    ]);
    FALKO.ui.dialog.open({ title: "Input: Vehicles 'FZ1'", body: body, width: '720px', buttons: [{ label: 'OK', primary: true, action: function () {
      var n = countNumbers(numI.value);
      if (!n) { numI.setAttribute('aria-invalid', 'true'); return false; }
      var code = E.setTopLevel(app.getCode(), 'TRAINTYPE', tt);
      code = E.setTopLevel(code, 'FLEET', n);
      code = E.setTopLevel(code, 'PULLINOUT', depC.checked ? 'ALL' : 'NONE');
      app.applyCode(code, 'แก้ Vehicles: ' + tt + ' ' + n + ' ขบวน');
    } }, { label: 'Cancel' }] });
  }
  function countNumbers(str) {
    var set = {};
    String(str).split(/[\s;,]+/).forEach(function (p) {
      var m = /^(\d+)-(\d+)$/.exec(p);
      if (m) { for (var k = +m[1]; k <= +m[2] && k - m[1] < 500; k++) set[k] = 1; }
      else if (/^\d+$/.test(p)) set[p] = 1;
    });
    return Object.keys(set).length;
  }

  /* ================= Input: Depot ================= */
  function depot() {
    var M = model(); if (!M) return;
    var capI = input(M.depot.capacity, { inputmode: 'numeric' });
    var idleI = input(durStr(M.idlePullIn));
    var typ = 'internal';
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name of Depot', input(M.depot.code, { readonly: true })),
      row('Type of Depot', D.segmented([{ value: 'internal', label: 'internal' }, { value: 'external', label: 'external' }], typ, function (v) { typ = v; }, 'Type'), 'แบบจำลองนี้ไม่แยกความต่างของสองแบบ'),
      row('Capacity', capI),
      row('Minimum Dwell Time [m:s]', idleI, 'รถว่างที่ปลายทางนานกว่านี้ จะถูกส่งเข้า depot (IDLE)')
    ]);
    FALKO.ui.dialog.open({ title: "Input: Depot '" + M.depot.code + "'", body: body, buttons: [{ label: 'OK', primary: true, action: function () {
      var cap = parseInt(capI.value, 10), idle = T.parseDuration(idleI.value);
      if (!(cap > 0)) { capI.setAttribute('aria-invalid', 'true'); return false; }
      if (isNaN(idle)) { idleI.setAttribute('aria-invalid', 'true'); return false; }
      var code = E.setTopLevel(app.getCode(), 'DEPOT', M.depot.code + ' CAPACITY ' + cap);
      app.applyCode(E.setTopLevel(code, 'IDLE', G.dur(idle)), 'แก้ Depot');
    } }, { label: 'Cancel' }] });
  }

  /* ================= Input: Circulation ================= */
  function circulation() {
    var M = model(); if (!M) return;
    var checks = M.trips.map(function (t) { var c = h('input', { type: 'checkbox' }); c.checked = t.active !== false; return { t: t, c: c }; });
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', input('U1', { readonly: true })),
      row('Trips', h('div', { style: 'display:grid;gap:6px' }, checks.map(function (x) { return h('label', { class: 'check' }, [x.c, x.t.name]); })), 'ติ๊กออก = ไม่ใช้ Trip นั้น (active = ปิด)'),
      row('Vehicles', input('FZ1', { readonly: true }))
    ]);
    FALKO.ui.dialog.open({ title: "Input: Circulation 'U1'", body: body, buttons: [{ label: 'OK', primary: true, action: function () {
      var code = app.getCode(), n = 0;
      checks.forEach(function (x) {
        if ((x.t.active !== false) === x.c.checked) return;
        var nt = cloneTrip(x.t); nt.active = x.c.checked; n++;
        code = E.replaceTrip(code, x.t.name, G.tripBlock(nt));
      });
      if (n) app.applyCode(code, 'แก้ Circulation U1');
    } }, { label: 'Cancel' }] });
  }

  /* ================= Simulation > Insert Initial Delay ================= */
  function initialDelay() {
    var M = model(); if (!M) return;
    var mode = 'dir', dir = 'EB', stn = 'RKH';
    var timeI = input('07:30'), idI = input('', { placeholder: 'เช่น 100104' }), secI = input('4:00');
    var stSeg = D.segmented(FALKO.data.stations.map(function (s) { return { value: s.code, label: s.code }; }), stn, function (v) { stn = v; }, 'สถานี');
    var byDir = h('div', { style: 'display:grid;gap:8px' }, [D.segmented([{ value: 'EB', label: 'EB' }, { value: 'WB', label: 'WB' }], dir, function (v) { dir = v; }, 'ทิศ'), timeI]);
    var byId = h('div', { hidden: true }, [idI]);
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('เลือกขบวนโดย', D.segmented([{ value: 'dir', label: 'ทิศ + เวลา' }, { value: 'id', label: 'เลขขบวน' }], mode, function (v) { mode = v; byDir.hidden = v !== 'dir'; byId.hidden = v !== 'id'; }, 'วิธีเลือก')),
      row('ขบวน', h('div', {}, [byDir, byId]), 'ทิศ + เวลา = ขบวนแรกที่ออกต้นทาง ณ/หลังเวลานั้น ; เลขขบวนดูได้ที่ List > Operative Timetable'),
      row('Station', stSeg),
      row('Initial Delay [m:s]', secI, 'รถค้างที่สถานีนั้นเพิ่มจากเวลาจอดปกติ')
    ]);
    FALKO.ui.dialog.open({ title: 'Input: Initial Delay', body: body, width: '760px', buttons: [{ label: 'OK', primary: true, action: function () {
      var d = T.parseDuration(secI.value);
      if (isNaN(d) || d <= 0) { secI.setAttribute('aria-invalid', 'true'); return false; }
      var line;
      if (mode === 'dir') { if (isNaN(T.parseClock(timeI.value))) { timeI.setAttribute('aria-invalid', 'true'); return false; } line = 'DELAY ' + dir + ' ' + timeI.value + ' ' + stn + ' ' + G.dur(d); }
      else { if (!/^\d+$/.test(idI.value.trim())) { idI.setAttribute('aria-invalid', 'true'); return false; } line = 'DELAY ' + idI.value.trim() + ' ' + stn + ' ' + G.dur(d); }
      app.applyCode(E.appendLine(app.getCode(), line), 'เพิ่ม Initial Delay');
      app.action('simulate');
    } }, { label: 'Cancel' }] });
  }

  return { init: init, trip: trip, line: line, set: set, vehicles: vehicles, depot: depot, circulation: circulation, initialDelay: initialDelay, removeTrip: removeTrip };
})();
