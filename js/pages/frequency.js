/*
 * pages/frequency.js  หน้า "ตัวช่วยปรับความถี่" (frequency.html)
 * ------------------------------------------------------------
 * ใช้แผนเดียวกับหน้า FALKO (เก็บใน localStorage ผ่าน FALKO.ui.store)
 * ทุกการแก้:  model ของ Trip -> codeGen.tripBlock -> codeEdit.replaceTrip -> โค้ดใหม่
 *             -> pipeline.generate -> วาดผลใหม่ทันที
 *
 * ซ้าย : จำนวนรถ (FLEET), เครื่องมือด่วน (ตั้งความถี่ช่วงเวลา), ตาราง Slot ของทุก Trip
 * ขวา  : รถที่ต้องใช้, สถิติ, กราฟความถี่ตลอดวัน, กราฟรถบนสายทาง, ปัญหา,
 *        ค่าที่ต้องกรอกใน FALKO จริง (Input: Trip > Slot)
 */
(function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time, G = FALKO.core.codeGen, E = FALKO.core.codeEdit, ST = FALKO.ui.store;
  var S = { code: '', R: null, undo: [], quickTrip: null, qFrom: '07:00', qTo: '09:00', qEvery: '7:00', qAll: '12:00' };

  /* ---------------- core ---------------- */
  function run() {
    S.R = FALKO.core.pipeline.generate(S.code);
    ST.setCode(S.code);
    render();
  }
  function commit(code, msg) {
    if (code === S.code) return;
    S.undo.push(S.code); if (S.undo.length > 50) S.undo.shift();
    S.code = code; run();
    if (msg) D.toast(msg);
  }
  function model() { return S.R && S.R.model; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function hwStr(s) { return (s.headways && s.headways.length ? s.headways : [s.headway]).map(G.dur).join(' '); }

  /* รอบวิ่งไป-กลับของ Trip (ใช้คำนวณรถที่ต้องใช้ต่อ slot) */
  function cycleOf(trip) {
    var R = S.R; if (!R.runs) return null;
    var eb = R.runs.find(function (r) { return r.trip === trip.name && r.dir === 'EB'; });
    var wb = R.runs.find(function (r) { return r.trip === trip.name && r.dir === 'WB'; });
    if (!eb || !wb) return null;
    var turn = FALKO.core.scheduling.turnTime;
    var turnS = Math.max((trip.effectiveOffset || 0) - (eb.arr - eb.dep), turn(R.model, eb));
    return { eb: eb.arr - eb.dep, wb: wb.arr - wb.dep, turnS: turnS, turnP: turn(R.model, wb), total: (eb.arr - eb.dep) + turnS + (wb.arr - wb.dep) + turn(R.model, wb) };
  }
  function slotCount(s) {
    var hws = s.headways && s.headways.length ? s.headways : [s.headway], n = 0;
    for (var t = s.start, k = 0; t <= s.end + .5; t += hws[k % hws.length], k++) n++;
    return n;
  }
  function avgHw(s) { var hws = s.headways && s.headways.length ? s.headways : [s.headway]; return hws.reduce(function (a, b) { return a + b; }, 0) / hws.length; }

  /* ---------------- แก้ Trip ---------------- */
  function updateTrip(trip, mutate, msg) {
    var nt = clone(trip); mutate(nt);
    nt.slots.sort(function (a, b) { return a.start - b.start; });
    for (var k = 1; k < nt.slots.length; k++) {
      if (nt.slots[k].start < nt.slots[k - 1].end) { D.toast('ช่วงเวลาทับกัน: ' + G.clk(nt.slots[k - 1].start) + '-' + G.clk(nt.slots[k - 1].end) + ' กับ ' + G.clk(nt.slots[k].start) + '-' + G.clk(nt.slots[k].end)); render(); return; }
    }
    commit(E.replaceTrip(S.code, trip.name, G.tripBlock(nt)), msg);
  }

  /* ---------------- render ---------------- */
  function render() {
    var ae = document.activeElement, key = ae && ae.dataset ? ae.dataset.key : null;
    D.$('scn').textContent = model() ? model().plan : '';
    D.$('undoBtn').disabled = !S.undo.length;
    renderLeft(); renderRight();
    if (key) { var el = document.querySelector('[data-key="' + key + '"]'); if (el) el.focus(); }
  }

  function renderLeft() {
    var L = D.$('left'); L.innerHTML = '';
    var M = model(), R = S.R;
    if (!M) { L.appendChild(h('div', { class: 'card' }, [D.msgItem('error', 'โค้ดแผนมีข้อผิดพลาด: ' + (R.errors[0] ? R.errors[0].msg : '') + ' (แก้ในหน้า FALKO > Window > Timetable Script)')])); return; }

    // ---- FLEET ----
    var need = R.sched ? R.sched.vehicles.length : null, fleet = M.fleet;
    var fleetI = h('input', { value: fleet != null ? fleet : '', inputmode: 'numeric', 'aria-label': 'จำนวนรถ FLEET', 'data-key': 'fleet' });
    fleetI.addEventListener('change', function () { var v = parseInt(fleetI.value, 10); if (v > 0) commit(E.setTopLevel(S.code, 'FLEET', v), 'FLEET = ' + v); });
    function step(d) { var v = Math.max(1, (fleet || need || 6) + d); commit(E.setTopLevel(S.code, 'FLEET', v), 'FLEET = ' + v); }
    L.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: 'รถที่มีให้ใช้ (FLEET)' }),
      h('p', { class: 'sub', text: 'ชนิดรถ ' + M.trainType + ' ; ใน FALKO คือ Input: Vehicles > Numbers' }),
      h('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' }, [
        h('div', { class: 'stepper' }, [h('button', { type: 'button', 'aria-label': 'ลดรถ 1 ขบวน', onclick: function () { step(-1); } }, ['-']), fleetI, h('button', { type: 'button', 'aria-label': 'เพิ่มรถ 1 ขบวน', onclick: function () { step(1); } }, ['+'])]),
        h('span', { class: 'muted', style: 'font-size:13px', text: 'ขบวน' + (fleet != null ? ' (FALKO Numbers: 11-' + (10 + fleet) + ')' : '') }),
        need != null && need !== fleet ? h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { commit(E.setTopLevel(S.code, 'FLEET', need), 'FLEET = ' + need); } }, ['ตั้งให้พอดีกับที่ต้องใช้ (' + need + ')']) : null
      ])
    ]));

    // ---- เครื่องมือด่วน ----
    var active = M.trips.filter(function (t) { return t.active !== false; });
    if (!S.quickTrip || !M.trips.some(function (t) { return t.name === S.quickTrip; })) S.quickTrip = (active[0] || M.trips[0]).name;
    function qi(k, ph, label) {
      var i = h('input', { class: 'input', value: S[k], placeholder: ph, 'aria-label': label, 'data-key': 'q-' + k });
      i.addEventListener('input', function () { S[k] = i.value; });
      return i;
    }
    function applyRange() {
      var f = T.parseClock(S.qFrom), t = T.parseClock(S.qTo), hw = T.parseDuration(S.qEvery);
      if (isNaN(f) || isNaN(t) || t <= f || !(hw >= 60)) { D.toast('กรอกเวลาเป็น HH:MM และความถี่ นาที:วินาที (อย่างน้อย 1:00)'); return; }
      var res = E.setFrequency(S.code, S.quickTrip, f, t, hw);
      if (res.error) { D.toast(res.error); return; }
      commit(res.text, 'ตั้ง ' + S.qFrom + '-' + S.qTo + ' ทุก ' + S.qEvery + ' นาที (แก้ ' + res.changes.length + ' จุด)');
    }
    /* หาเวลาเริ่ม (และ OFFSET) ที่ไม่ conflict อัตโนมัติ : core/advisor.js */
    function suggest() {
      var f = T.parseClock(S.qFrom), t = T.parseClock(S.qTo), hw = T.parseDuration(S.qEvery);
      if (isNaN(f) || isNaN(t) || t <= f || !(hw >= 60)) { D.toast('กรอกเวลาเป็น HH:MM และความถี่ นาที:วินาที (อย่างน้อย 1:00)'); return; }
      if (!FALKO.core.advisor) { D.toast('ไม่มีตัวช่วย (core/advisor.js)'); return; }
      S.adv = { busy: true, label: S.quickTrip + ' ' + S.qFrom + '-' + S.qTo + ' ทุก ' + S.qEvery }; render();
      setTimeout(function () {   // ให้หน้าจอแสดง "กำลังค้นหา" ก่อนคำนวณ
        var r = FALKO.core.advisor.suggestStart(S.code, S.quickTrip, f, t, hw, { step: 30 });
        S.adv = { busy: false, label: S.adv.label, r: r, hw: hw, f: f }; render();
      }, 30);
    }
    function adviceCard() {
      var a = S.adv; if (!a) return null;
      if (a.busy) return h('div', { class: 'advice' }, [D.msgItem('ok', 'กำลังหาเวลาเริ่มที่ไม่ conflict ให้ ' + a.label + ' ...')]);
      var b = a.r.best; if (!b) return h('div', { class: 'advice' }, [D.msgItem('error', 'หาไม่ได้: ตรวจชื่อ Trip และช่วงเวลา')]);
      function clk(x) { return Math.round(x) % 60 ? T.fmt(x) : T.fmt(x, false); }   // แสดงวินาทีเมื่อไม่ลงตัว (เช่น 07:03:30)
      var sh = b.shift === 0 ? 'ตามเวลาที่กรอก' : (b.shift > 0 ? 'ช้ากว่าที่กรอก ' : 'เร็วกว่าที่กรอก ') + (b.shift ? T.fmtDur(Math.abs(b.shift)) : '');
      var head = b.n === 0
        ? 'แนะนำ: เริ่ม ' + clk(b.from) + ' ถึง ' + clk(b.to) + ' ทุก ' + G.dur(a.hw) + ' นาที (' + sh + ')' + (b.offset != null ? ' และ OFFSET ' + G.dur(b.offset) : '') + ' : ไม่มี conflict, ใช้รถ ' + b.vehicles + ' ขบวน'
        : 'ยังหาแบบที่ไม่ conflict เลยไม่ได้ ดีที่สุด: เริ่ม ' + clk(b.from) + (b.offset != null ? ' OFFSET ' + G.dur(b.offset) : '') + ' เหลือ ' + (b.errors ? 'error ' + b.errors + ' + ' : '') + 'conflict ' + b.conflicts.length + ' จุด (เทียบเวลาที่กรอก ' + a.r.base.conflicts.length + ' จุด)';
      var ul = h('ul', { class: 'msgs' });
      b.conflicts.slice(0, 4).forEach(function (c) { ul.appendChild(D.msgItem('error', c.msg)); });
      if (b.errors && b.vehicles && FALKO.core.pipeline) ul.appendChild(D.msgItem('warning', 'รถไม่พอ (FLEET): ใช้ปุ่ม "ตั้งให้พอดีกับที่ต้องใช้" ด้านบน หรือลดความถี่'));
      return h('div', { class: 'advice' }, [D.msgItem(b.n === 0 ? 'ok' : 'warning', head), ul,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
          h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: function () { S.adv = null; commit(b.code, 'ใช้เวลาเริ่มที่แนะนำ ' + T.fmt(b.from, false) + (b.offset != null ? ' OFFSET ' + G.dur(b.offset) : '')); } }, ['ใช้แบบที่แนะนำ']),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { S.adv = null; render(); } }, ['ปิด'])]),
        h('p', { class: 'sub', style: 'margin:6px 0 0', text: 'ตรวจ ' + a.r.tried + ' แบบ (เลื่อนทีละ 30 วินาที ครบหนึ่งรอบความถี่ และ OFFSET +-10 นาที) ด้วยการตรวจ conflict เดียวกับหน้าหลัก: MINHEADWAY, แซงกัน, รางจอด, จองเส้นทางชนกันแบบ FALKO' })]);
    }
    function applyAllDay() {
      var hw = T.parseDuration(S.qAll); if (!(hw >= 60)) { D.toast('ความถี่ไม่ถูกต้อง'); return; }
      var all = [];
      M.trips.forEach(function (t) { t.slots.forEach(function (s) { all.push(s); }); });
      var f = Math.min.apply(null, all.map(function (s) { return s.start; })), t = Math.max.apply(null, all.map(function (s) { return s.end; }));
      var res = E.setFrequency(S.code, S.quickTrip, f, t, hw);
      if (res.error) { D.toast(res.error); return; }
      commit(res.text, 'ทั้งวัน ' + G.clk(f) + '-' + G.clk(t) + ' ทุก ' + S.qAll + ' นาที');
    }
    var tripSeg = D.segmented(M.trips.map(function (t) { return { value: t.name, label: t.name }; }), S.quickTrip, function (v) { S.quickTrip = v; }, 'Trip ที่จะปรับ');
    L.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: 'ปรับความถี่ด่วน' }),
      h('p', { class: 'sub', text: 'ระบบจะตัด Slot เดิมที่ทับช่วงเวลานี้ให้เอง (รวมถึง Trip อื่นที่วิ่งช่วงเดียวกัน) เพื่อไม่ให้เที่ยวซ้อน' }),
      h('div', { class: 'quick' }, [
        h('div', { class: 'qrow' }, [h('span', { class: 't', text: 'ใส่ลงใน Trip' }), tripSeg]),
        h('div', { class: 'qrow' }, [h('span', { class: 't', text: 'ช่วงเวลา' }), qi('qFrom', '07:00', 'เวลาเริ่ม'), h('span', { text: 'ถึง' }), qi('qTo', '09:00', 'เวลาสิ้นสุด'), h('span', { text: 'ทุก' }), qi('qEvery', '7:00', 'ความถี่ นาที:วินาที'), h('span', { text: 'นาที' }),
          h('span', { class: 'grow' }), h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: applyRange }, ['ใช้']),
          h('button', { class: 'btn btn-sm', type: 'button', title: 'หาเวลาเริ่ม (และ OFFSET) ใกล้เวลาที่กรอกที่สุดที่ไม่ conflict', onclick: suggest }, [D.icon('search'), 'หาเวลาเริ่มที่ไม่ conflict'])]),
        adviceCard(),
        h('div', { class: 'qrow' }, [h('span', { class: 't', text: 'ตัวช่วยเลือกช่วง' }),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { S.qFrom = '07:00'; S.qTo = '09:00'; render(); } }, ['Peak เช้า 07-09']),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { S.qFrom = '17:00'; S.qTo = '20:00'; render(); } }, ['Peak เย็น 17-20']),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { S.qFrom = '09:00'; S.qTo = '16:59'; render(); } }, ['กลางวัน 09-17']),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { S.qFrom = '20:00'; S.qTo = '24:00'; render(); } }, ['ค่ำ 20-24'])]),
        h('div', { class: 'qrow' }, [h('span', { class: 't', text: 'ทั้งวัน' }), h('span', { text: 'ทุก' }), qi('qAll', '12:00', 'ความถี่ทั้งวัน'), h('span', { text: 'นาที' }),
          h('span', { class: 'grow' }), h('button', { class: 'btn btn-sm', type: 'button', onclick: applyAllDay }, ['ใช้ทั้งวัน'])])
      ])
    ]));

    // ---- ตาราง Slot ของแต่ละ Trip ----
    M.trips.forEach(function (trip, ti) { L.appendChild(tripCard(trip, ti)); });
  }

  function tripCard(trip, ti) {
    var M = model(), cyc = cycleOf(trip), fleet = M.fleet;
    var actC = h('input', { type: 'checkbox', 'data-key': 't' + ti + 'act' }); actC.checked = trip.active !== false;
    actC.addEventListener('change', function () { updateTrip(trip, function (nt) { nt.active = actC.checked; }, trip.name + (actC.checked ? ' เปิดใช้' : ' ปิดใช้')); });
    var rows = trip.slots.slice().sort(function (a, b) { return a.start - b.start; }).map(function (s, j) {
      function field(k, val, label, w) {
        var i = h('input', { class: 'input', value: val, 'aria-label': label, 'data-key': 't' + ti + 's' + j + k, style: 'width:' + w });
        i.addEventListener('change', function () {
          var v = k === 'hw' ? i.value.trim().split(/\s+/).map(T.parseDuration) : T.parseClock(i.value);
          var bad = k === 'hw' ? v.some(function (x) { return !(x >= 60); }) : isNaN(v);
          if (bad) { i.setAttribute('aria-invalid', 'true'); D.toast(k === 'hw' ? 'ความถี่ใช้รูปแบบ นาที:วินาที เช่น 7:00 (อย่างน้อย 1:00)' : 'เวลาใช้รูปแบบ HH:MM'); return; }
          updateTrip(trip, function (nt) {
            var x = nt.slots.find(function (q) { return q.start === s.start && q.end === s.end; });
            if (k === 'start') x.start = v; else if (k === 'end') x.end = v; else { x.headways = v; x.headway = v[0]; }
            if (x.end < x.start) { var tmp = x.end; x.end = x.start; x.start = tmp; }
          }, 'แก้ ' + trip.name);
        });
        return i;
      }
      var n = slotCount(s), needV = cyc ? Math.ceil(cyc.total / avgHw(s)) : null;
      var chipTxt = G.falkoSlot(s);
      return h('tr', {}, [
        h('td', { 'data-l': 'เริ่ม' }, [field('start', G.clk(s.start), 'เวลาเริ่ม', '86px')]),
        h('td', { 'data-l': 'ถึง' }, [field('end', G.clk(s.end), 'เวลาสิ้นสุด', '86px')]),
        h('td', { 'data-l': 'ทุก (นาที:วินาที)' }, [field('hw', hwStr(s), 'ความถี่', '82px')]),
        h('td', { class: 'num', 'data-l': 'เที่ยว/ทิศ' }, [String(n)]),
        h('td', { class: 'num', 'data-l': 'รถที่ต้องใช้' }, [needV != null ? h('span', { class: 'need' + (fleet != null && needV > fleet ? ' over' : ''), title: 'ceil(' + T.fmtDur(cyc.total) + ' / ' + T.fmtDur(avgHw(s)) + ')', text: needV }) : '-']),
        h('td', { class: 'wide', 'data-l': 'กรอกใน FALKO' }, [h('button', { class: 'falko-chip', type: 'button', title: 'คัดลอกไปวางในช่อง Slot ของ FALKO', onclick: function () { D.copy(chipTxt); } }, [D.icon('copy'), chipTxt])]),
        h('td', {}, [h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': 'ลบช่วงเวลานี้', title: 'ลบ', onclick: function () {
          if (trip.slots.length <= 1 && !(trip.departs || []).length) { D.toast('Trip ต้องมีอย่างน้อย 1 ช่วงเวลา (หรือปิดใช้ Trip แทน)'); return; }
          updateTrip(trip, function (nt) { nt.slots = nt.slots.filter(function (q) { return !(q.start === s.start && q.end === s.end); }); }, 'ลบช่วง ' + G.clk(s.start) + '-' + G.clk(s.end));
        } }, [D.icon('trash')])])
      ]);
    });
    function addSlot() {
      var last = trip.slots.slice().sort(function (a, b) { return a.end - b.end; }).pop();
      var st = last ? last.end + (last.headway || 600) : 5 * 3600, hw = last ? last.headway : 600;
      updateTrip(trip, function (nt) { nt.slots.push({ start: st, end: Math.min(st + 3600, 26 * 3600), headway: hw, headways: [hw] }); }, 'เพิ่มช่วงเวลาใน ' + trip.name);
    }
    var col = D.vehicleStyle(ti + 1).color;
    return h('div', { class: 'card' }, [
      h('div', { class: 'trip-head' }, [h('span', { class: 'swatch', style: 'background:' + col }), h('span', { class: 'name', text: 'Trip ' + trip.name }),
        h('span', { class: 'meta', text: 'Set M' + ti + ' · ' + trip.line + (trip.dir !== 'BOTH' ? ' ' + trip.dir : '') + (cyc ? ' · รอบวิ่ง ' + T.fmtDur(cyc.total) + ' นาที' : '') }),
        h('label', { class: 'check' }, [actC, 'active'])]),
      h('table', { class: 'slot-table' }, [h('thead', {}, [h('tr', {}, ['เริ่ม', 'ถึง', 'ทุก (นาที:วินาที)', 'เที่ยว/ทิศ', 'รถ (ประมาณ)', 'กรอกใน FALKO', ''].map(function (x) { return h('th', { text: x }); }))]), h('tbody', {}, rows)]),
      (trip.departs || []).length ? h('p', { class: 'muted', style: 'font-size:12px', text: 'เที่ยวเดี่ยว: ' + trip.departs.map(G.clk).join(', ') }) : null,
      h('button', { class: 'btn btn-sm', type: 'button', onclick: addSlot }, [D.icon('plus'), 'เพิ่มช่วงเวลา'])
    ]);
  }

  function renderRight() {
    var Rt = D.$('right'); Rt.innerHTML = '';
    var R = S.R, M = model();
    if (!R.ok) {
      var ul = h('ul', { class: 'msgs' });
      R.errors.slice(0, 6).forEach(function (e) { ul.appendChild(D.msgItem('error', (e.line ? 'บรรทัด ' + e.line + ': ' : '') + e.msg)); });
      Rt.appendChild(h('div', { class: 'card' }, [h('h2', { text: 'สร้างตารางไม่ได้' }), ul])); return;
    }
    var s = R.ops.stats, need = s.vehicles, fleet = M.fleet, bad = fleet != null && need > fleet;
    var conf = R.ops.conflicts.filter(function (c) { return c.severity === 'error'; }).length;
    Rt.appendChild(h('div', { class: 'card lead-card' }, [
      h('div', { class: 'hero' }, [
        h('div', {}, [h('div', { class: 'lbl', text: 'รถที่ต้องใช้' }), h('div', { class: 'big ' + (bad ? 'bad' : 'good'), text: need + ' ขบวน' })]),
        h('div', {}, [D.msgItem(bad ? 'error' : 'ok', bad ? 'มีรถ ' + fleet + ' ขบวน ไม่พอ ต้องเพิ่มอีก ' + (need - fleet) + ' หรือทำความถี่ให้ห่างขึ้น' : fleet != null ? 'มีรถ ' + fleet + ' ขบวน เพียงพอ' + (fleet > need ? ' (เหลือ ' + (fleet - need) + ')' : '') : 'ยังไม่ได้กำหนด FLEET')])
      ]),
      h('div', { class: 'stats', style: 'margin-top:12px' }, [
        stat('เที่ยว/วัน', s.services + ''), stat('ถี่สุด (EB)', s.hwEB.min != null ? T.fmtDur(s.hwEB.min) : '-'),
        stat('ห่างสุด (EB)', s.hwEB.max != null ? T.fmtDur(s.hwEB.max) : '-'), stat('Conflicts', conf + '')
      ])
    ]));

    var x0 = 4 * 3600, x1 = 25 * 3600;
    var hwPts = R.ops.headways.EB.map(function (p) { return { x: p.t, y: p.gap / 60, id: p.id }; });
    var c1 = h('div', { class: 'chart' });
    Rt.appendChild(h('div', { class: 'card' }, [h('h2', { text: 'ความถี่ตลอดวัน (EB ออกจาก PTH)' }), h('p', { class: 'sub', text: 'ยิ่งต่ำ = รถมาถี่ ; ชี้เพื่อดูเวลา' }), c1]));
    FALKO.ui.charts.stepChart(c1, { points: hwPts, x0: x0, x1: x1, yMax: Math.max(5, Math.ceil(Math.max.apply(null, hwPts.map(function (p) { return p.y; }).concat([5])) / 5) * 5), yStep: 5,
      color: 'var(--s1)', yFmt: function (y) { return y + "'"; }, xFmt: function (x) { return T.pad(Math.floor(x / 3600) % 24); },
      tipFmt: function (p) { return '<b>' + T.fmt(p.x, false) + '</b> ออก PTH<br>ห่างจากขบวนก่อน ' + T.fmtDur(p.y * 60) + ' นาที'; }, label: 'กราฟ headway ตลอดวัน' });

    var vol = FALKO.core.operational.vehiclesOnLine(R.sched, x0, x1, 300).map(function (p) { return { x: p.t, y: p.n }; });
    var c2 = h('div', { class: 'chart' });
    Rt.appendChild(h('div', { class: 'card' }, [h('h2', { text: 'จำนวนรถบนสายทาง' }), h('p', { class: 'sub', text: 'เส้นประ = รถที่มี (FLEET)' }), c2]));
    var yMax2 = Math.max(need, fleet || 0) + 1;
    FALKO.ui.charts.stepChart(c2, { points: vol, x0: x0, x1: x1, yMax: yMax2, yStep: yMax2 > 10 ? 2 : 1, area: true, color: 'var(--s3)',
      ref: fleet != null ? { y: fleet, label: 'FLEET ' + fleet } : null, xFmt: function (x) { return T.pad(Math.floor(x / 3600) % 24); },
      tipFmt: function (p, t) { return '<b>' + T.fmt(t, false) + '</b><br>รถบนสายทาง ' + p.y + ' ขบวน'; }, label: 'กราฟจำนวนรถบนสายทางตลอดวัน' });

    // ปัญหา
    var probs = R.errors.concat(R.ops.conflicts);
    var ul2 = h('ul', { class: 'msgs' });
    probs.slice(0, 6).forEach(function (c) { ul2.appendChild(D.msgItem(c.severity === 'warning' ? 'warning' : 'error', c.msg)); });
    if (probs.length > 6) ul2.appendChild(D.msgItem('warning', 'และอีก ' + (probs.length - 6) + ' รายการ (ดูในหน้า FALKO > List > Messages)'));
    if (!probs.length) ul2.appendChild(D.msgItem('ok', 'ไม่มี conflict ระยะห่างขบวนและรางจอดปลายทางผ่านทั้งหมด'));
    Rt.appendChild(h('div', { class: 'card' }, [h('h2', { text: 'ผลการตรวจ' }), ul2]));

    // ค่าที่ต้องกรอกใน FALKO จริง
    var allTxt = [];
    var list = h('div', { class: 'falko-list' });
    M.trips.forEach(function (t, i) {
      var slots = t.slots.slice().sort(function (a, b) { return a.start - b.start; }).map(G.falkoSlot);
      if (t.departs && t.departs.length) slots.push(t.departs.map(T.fmtFalkoClock).join(' '));
      allTxt.push("Input: Trip '" + t.name + "' (Line/Set M" + i + (t.active === false ? ', ไม่ active' : '') + ')');
      slots.forEach(function (x, k) { allTxt.push('  ' + (k + 1) + '. Slot: ' + x); });
      list.appendChild(h('div', {}, [h('div', { class: 'tripname', text: "Input: Trip '" + t.name + "'" + (t.active === false ? ' (ไม่ active)' : '') }),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:4px' }, slots.map(function (x, k) {
          return h('button', { class: 'falko-chip', type: 'button', title: 'คัดลอก', onclick: function () { D.copy(x); } }, [(k + 1) + '. ' + x]);
        }))]));
    });
    if (fleet != null) allTxt.push("Input: Vehicles 'FZ1'  Train Type: " + M.trainType + '  Numbers: 11-' + (10 + fleet));
    Rt.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: 'กรอกในโปรแกรม FALKO จริง' }),
      h('p', { class: 'sub', text: 'Timetable > ดับเบิลคลิก Trip > ช่อง Slot (เวลาเริ่ม-สิ้นสุด และ headway เป็นวินาที) แล้วกด F5' }),
      list,
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px' }, [
        h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { D.copy(allTxt.join('\n')); } }, [D.icon('copy'), 'คัดลอกทั้งหมด']),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { D.download(M.plan + '.FPL', FALKO.core.fpl.exportFpl(M, { vehicles: R.sched ? R.sched.vehicles.length : 0 })); } }, [D.icon('save'), 'ดาวน์โหลด .FPL']),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { D.copy(S.code); } }, [D.icon('copy'), 'คัดลอกโค้ดแผน'])
      ]),
      h('details', { class: 'code' }, [h('summary', { text: 'ดูโค้ดแผนที่ได้' }), h('pre', { class: 'listing', text: S.code })])
    ]));
  }
  function stat(k, v) { return h('div', { class: 'stat' }, [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v })]); }

  /* ---------------- header ---------------- */
  function presetMenu() {
    var btn = D.$('presetBtn'), pop;
    btn.addEventListener('click', function () {
      if (pop) { close(); return; }
      pop = h('div', { class: 'menu-pop', role: 'menu' });
      FALKO.data.presets.forEach(function (p) {
        var it = h('button', { type: 'button', role: 'menuitem', style: 'flex-direction:column;align-items:flex-start;gap:0' }, [h('span', { style: 'font-weight:600', text: p.title }), h('span', { class: 'muted', style: 'font-size:12px;white-space:normal', text: p.description })]);
        it.addEventListener('click', function () { close(); commit(p.code, 'โหลดแผน ' + p.title); });
        pop.appendChild(it);
      });
      document.body.appendChild(pop);
      var r = btn.getBoundingClientRect();
      pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px'; pop.style.maxWidth = '420px';
      btn.setAttribute('aria-expanded', 'true');
      pop.querySelector('button').focus();
    });
    function close() { if (pop) pop.remove(); pop = null; btn.setAttribute('aria-expanded', 'false'); }
    document.addEventListener('mousedown', function (ev) { if (pop && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) close(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
  }

  function init() {
    S.code = ST.getCode();
    presetMenu();
    D.$('undoBtn').addEventListener('click', function () { if (!S.undo.length) return; S.code = S.undo.pop(); run(); D.toast('ย้อนกลับแล้ว'); });
    D.$('themeBtn').addEventListener('click', function () { ST.toggleTheme(); render(); });
    ['backBtn', 'applyBtn'].forEach(function (id) { D.$(id).addEventListener('click', function () { ST.setCode(S.code); }); });
    document.addEventListener('keydown', function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !(ev.target.tagName === 'INPUT')) { ev.preventDefault(); D.$('undoBtn').click(); }
    });
    run();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
