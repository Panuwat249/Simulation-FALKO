/*
 * ui/dialogs/settings.js  เมนู Settings (กด F2 = เปิด Settings ของหน้าต่างที่แสดงอยู่ เหมือน FALKO)
 * ------------------------------------------------------------
 *   Scenario              PLAN
 *   Construction          Generate Pull-Out/Pull-In, Default Train Type, Runtime Reserve [%],
 *                         Run Level, Special Technical Turn Time, Pass bonus  (ภาพ konstruktion_par.gif)
 *   Vehicle Scheduling    IDLE (ส่งรถเข้า depot เมื่อว่างนาน)
 *   Operational Planning  MINHEADWAY, MAXHEADWAY
 *   Simulation            RECOVERY
 * แต่ละค่าแมปกับคำสั่งระดับแผนในโค้ด (ดู docs/DSL_REFERENCE.md)
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.settings = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time, G = FALKO.core.codeGen, E = FALKO.core.codeEdit;
  var app;
  function init(a) { app = a; }
  function M() { return app.getResult().model; }
  function input(v, attrs) { return h('input', Object.assign({ class: 'input', value: v == null ? '' : v, spellcheck: 'false' }, attrs || {})); }
  function row(label, control, help) {
    return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: label }), h('div', { class: 'field' }, [control, help ? h('div', { class: 'help', text: help }) : null])]);
  }
  function bad(i) { i.setAttribute('aria-invalid', 'true'); return false; }

  function scenario() {
    var nameI = input(M().plan);
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Scenario', body: h('div', { style: 'display:grid;gap:12px' }, [row('Scenario name', nameI, 'ใช้ตั้งชื่อไฟล์ export และแสดงบน title bar')]),
      buttons: [{ label: 'OK', primary: true, action: function () {
        var v = nameI.value.trim().replace(/\s+/g, '_'); if (!v) return bad(nameI);
        app.applyCode(E.setTopLevel(app.getCode(), 'PLAN', v), 'เปลี่ยนชื่อ Scenario');
      } }, { label: 'Cancel' }] });
  }

  function construction() {
    var m = M(), R = app.getResult();
    var pio = m.pullInOut || 'ALL', tt = m.trainType, lv = String(m.runLevel);
    var first = R.sched && R.sched.allRuns.length ? R.sched.allRuns[0].dep : null;
    var last = R.sched && R.sched.allRuns.length ? Math.max.apply(null, R.sched.allRuns.map(function (r) { return r.arr; })) : null;
    var resI = input(Math.round((m.runFactor - 1) * 1000) / 10, { inputmode: 'decimal' });
    var turnI = input(m.minTurn, { inputmode: 'numeric' });
    var passI = input(m.passBonus, { inputmode: 'numeric' });
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Start Time [h:m:s]', input(first != null ? T.fmt(first) : '', { readonly: true })),
      row('End Time [h:m:s]', input(last != null ? T.fmt(last) : '', { readonly: true })),
      row('Generate Pull-Out/Pull-In Trips', D.segmented([{ value: 'NONE', label: 'none' }, { value: 'ALL', label: 'all' }], pio, function (v) { pio = v; }, 'Pull-Out/Pull-In')),
      row('Default Train Type', D.segmented(Object.keys(FALKO.core.expand.allTrainTypes(m)).map(function (k) { return { value: k, label: k }; }), tt, function (v) { tt = v; }, 'Train Type')),
      row('Run Level (vicos500_stt)', D.segmented(['1', '2', '3', '4'].map(function (k) { return { value: k, label: k }; }), lv, function (v) { lv = v; }, 'Run level'), '1 = เวลาวิ่งตรงกับแผนจริง, 4 = เร็วที่สุด'),
      row('Runtime Reserve [%]', resI, 'เผื่อเวลาวิ่งเพิ่ม เช่น 5 = ช้าลง 5%'),
      row('Special Technical Turn Time [s]', turnI, 'เวลากลับหัวรถขั้นต่ำที่ปลายทาง (MINTURN)'),
      row('Pass-through saving [s]', passI, 'เวลาที่ประหยัดได้เมื่อรถ Express วิ่งผ่านสถานี')
    ]);
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Construction', body: body, width: '780px', buttons: [{ label: 'OK', primary: true, action: function () {
      var res = parseFloat(resI.value), turn = parseInt(turnI.value, 10), pass = parseInt(passI.value, 10);
      if (isNaN(res) || res <= -50 || res >= 100) return bad(resI);
      if (!(turn >= 0)) return bad(turnI);
      if (!(pass >= 0)) return bad(passI);
      var c = app.getCode();
      c = E.setTopLevel(c, 'PULLINOUT', pio); c = E.setTopLevel(c, 'TRAINTYPE', tt); c = E.setTopLevel(c, 'RUNLEVEL', lv);
      c = E.setTopLevel(c, 'RUNFACTOR', String(Math.round((1 + res / 100) * 1000) / 1000));
      c = E.setTopLevel(c, 'MINTURN', G.dur(turn)); c = E.setTopLevel(c, 'PASSBONUS', pass);
      app.applyCode(c, 'แก้ Settings/Construction');
    } }, { label: 'Cancel' }] });
  }

  function vehicleScheduling() {
    var idleI = input(G.dur(M().idlePullIn));
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Vehicle Scheduling', body: h('div', { style: 'display:grid;gap:12px' }, [
      row('Pull-In if idle longer than [m:s]', idleI, 'รถว่างที่ปลายทางนานกว่านี้ จะถูกส่งเข้า depot แล้วออกมาใหม่ (ช่วยไม่ให้ปลายทางแน่น)'),
      h('p', { class: 'muted', style: 'font-size:12px;margin:0', text: 'การจัดรถพยายามใช้รถให้น้อยที่สุด (เหมือน FALKO Vehicle Scheduling) และใช้รถคันที่เพิ่งพร้อมก่อน เพื่อให้รถส่วนเกินว่างยาวและเข้า depot ได้' })
    ]), buttons: [{ label: 'OK', primary: true, action: function () {
      var v = T.parseDuration(idleI.value); if (isNaN(v)) return bad(idleI);
      app.applyCode(E.setTopLevel(app.getCode(), 'IDLE', G.dur(v)), 'แก้ Settings/Vehicle Scheduling');
    } }, { label: 'Cancel' }] });
  }

  function operational() {
    var m = M();
    var minI = input(G.dur(m.minHeadway)), maxI = input(m.maxHeadway ? G.dur(m.maxHeadway) : '', { placeholder: 'ไม่ตรวจ' });
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Operational Planning', body: h('div', { style: 'display:grid;gap:12px' }, [
      row('Minimum Headway [m:s]', minI, 'รถทิศเดียวกันที่สถานีเดียวกันห่างกันน้อยกว่านี้ = conflict (สีแดง)'),
      row('Maximum Headway [m:s]', maxI, 'เตือนเมื่อรถห่างกันเกินนี้ (ว่าง = ไม่ตรวจ)')
    ]), buttons: [{ label: 'OK', primary: true, action: function () {
      var mn = T.parseDuration(minI.value); if (isNaN(mn)) return bad(minI);
      var c = E.setTopLevel(app.getCode(), 'MINHEADWAY', G.dur(mn));
      if (maxI.value.trim()) { var mx = T.parseDuration(maxI.value); if (isNaN(mx)) return bad(maxI); c = E.setTopLevel(c, 'MAXHEADWAY', G.dur(mx)); }
      else c = E.removeCommand(c, 'MAXHEADWAY');
      app.applyCode(c, 'แก้ Settings/Operational Planning');
    } }, { label: 'Cancel' }] });
  }

  function simulation() {
    var recI = input(M().recovery, { inputmode: 'numeric' });
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Simulation', body: h('div', { style: 'display:grid;gap:12px' }, [
      row('Delay recovery per stop [s]', recI, 'รถที่ล่าช้าลดเวลาจอดได้สถานีละกี่วินาที (เลียนการควบคุม regler ของ FALKO)'),
      row('Punctuality limit', input('3:00', { readonly: true }), 'ถึงปลายทางช้าไม่เกินนี้ = ตรงเวลา')
    ]), buttons: [{ label: 'OK', primary: true, action: function () {
      var v = parseInt(recI.value, 10); if (!(v >= 0)) return bad(recI);
      app.applyCode(E.setTopLevel(app.getCode(), 'RECOVERY', v), 'แก้ Settings/Simulation');
    } }, { label: 'Cancel' }] });
  }

  return { init: init, scenario: scenario, construction: construction, vehicleScheduling: vehicleScheduling, operational: operational, simulation: simulation };
})();
