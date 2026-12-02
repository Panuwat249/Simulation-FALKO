/*
 * ui/dialogs/files.js  เมนู File และ Timetable > Export
 * ------------------------------------------------------------
 *   New Scenario         เริ่มแผนว่าง (1 Trip ตัวอย่าง)
 *   Open Scenario...     เลือกแผนตัวอย่าง (data/presets.js)
 *   Open / Import...     เปิดไฟล์โค้ดแผน .txt หรือไฟล์ FALKO .FPL
 *   Save Script          ดาวน์โหลดโค้ดแผน
 *   Export               CSV แบบ By Services / CSV ผลจำลอง / ไฟล์ .FPL รูปแบบ FALKO
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.files = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time;
  var app, fileInput;
  function init(a) {
    app = a;
    fileInput = h('input', { type: 'file', accept: '.txt,.falko,.fpl,.FPL,text/plain', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' });
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      var f = fileInput.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result);
        var isFpl = /\.fpl$/i.test(f.name) || /^V 2\s*$/.test(text.split(/\r?\n/)[0]);
        if (isFpl) text = FALKO.core.fpl.importFpl(text, f.name.replace(/\.[^.]+$/, ''));
        app.applyCode(text, isFpl ? 'Import FALKO ' + f.name : 'เปิด ' + f.name);
        app.status(isFpl ? 'Read timetable from file \'' + f.name + '\' (แปลงเป็นโค้ดแล้ว กรุณาตรวจ DWELL / OFFSET)' : 'เปิดไฟล์ ' + f.name);
        fileInput.value = '';
      };
      reader.readAsText(f, 'utf-8');
    });
  }

  // Scenario ใหม่ = ไม่มี Trip เลย ผู้ใช้สร้างเอง (Timetable > Insert Line / Insert Trip หรือเขียน TRIP ... END)
  var BLANK = ['# Scenario ใหม่ (ยังไม่มี Trip)', '# สร้างเส้นทาง: Timetable > Insert Line (คลิกบนราง) แล้วติ๊ก "สร้าง Trip ใหม่ด้วย"', '# หรือ Timetable > Insert Trip / เขียน TRIP ... END ต่อท้ายไฟล์นี้',
    'PLAN NEW_SCENARIO', 'TRAINTYPE city_line_130', 'FLEET 6', 'DEPOT DP1 CAPACITY 100', 'RUNLEVEL 1', 'MINHEADWAY 2:00', 'MINTURN 1:00', ''].join('\n');

  function newScenario() { app.applyCode(BLANK, 'New Scenario'); app.setView('topofpl'); }

  function openScenario() {
    var list = h('div', { role: 'listbox', 'aria-label': 'Scenarios', style: 'display:grid;gap:8px' });
    var dlg;
    FALKO.data.presets.forEach(function (p) {
      var b = h('button', { type: 'button', role: 'option', class: 'btn', style: 'display:block;text-align:left;white-space:normal;height:auto;padding:10px 14px' }, [
        h('div', { style: 'font-weight:600', text: p.title }), h('div', { class: 'muted', style: 'font-size:12px;font-weight:400;line-height:1.5', text: p.description })]);
      b.addEventListener('click', function () { app.applyCode(p.code, 'Open Scenario ' + p.title); dlg.close(); });
      list.appendChild(b);
    });
    dlg = FALKO.ui.dialog.open({ title: 'Open Scenario (Project SARL)', width: '640px', body: list, buttons: [{ label: 'Cancel' }] });
  }

  function openFile() { fileInput.click(); }
  function saveScript() {
    var m = app.getResult().model;
    D.download((m ? m.plan : 'plan') + '.falko.txt', app.getCode());
    app.status('บันทึกโค้ดแผนแล้ว');
  }

  function servicesCsv(R, useActual) {
    var st = FALKO.data.stations;
    var head1 = ['Train ID', 'Train', 'Trip'], head2 = ['', '', ''];
    st.forEach(function (s) { head1.push(s.code, ''); head2.push('Arrive', 'Departure'); });
    var rows = [[R.model.plan + (useActual ? ' (Simulated)' : '')], head1, head2];
    R.sched.allRuns.forEach(function (r) {
      var act = useActual && R.sim ? R.sim.actual[r.trainId] : null, map = {};
      r.stops.forEach(function (s, i) { map[s.st] = act ? act.stops[i] : s; });
      var row = [r.trainId, 10 + r.vehicle, r.trip];
      st.forEach(function (s) { var x = map[s.code]; row.push(x && !x.pass ? T.fmt(x.arr) : '', x && !x.pass ? T.fmt(x.dep) : ''); });
      rows.push(row);
    });
    return '﻿' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
  }
  function exportCsv(sim) {
    var R = app.getResult(); if (!R.sched) return;
    D.download(R.model.plan + (sim ? ' (Simulated)' : ' (By Services)') + '.csv', servicesCsv(R, sim), 'text/csv');
  }

  /* Timetable > Export : ชุดไฟล์ทั้งหมดเป็น .zip (เหมือนโฟลเดอร์ แผนปัจจุบัน/CHW1510851215_130) หรือเลือกทีละไฟล์ */
  var GROUPS = [['FALKO', 'ไฟล์ของ FALKO (โฟลเดอร์ <แผน>/)'], ['VICOS', 'ไฟล์ส่ง VICOS OC 501 (โฟลเดอร์ <แผน>/)'], ['EXCEL', 'Excel (โฟลเดอร์ <แผน>_Excel/)'],
                ['SIM', 'ผลการจำลอง (โฟลเดอร์ <แผน>_Extra/)'], ['WEB', 'README / ไฟล์ของเว็ป (โฟลเดอร์ <แผน>_Extra/)']];
  function exportDialog() {
    var R = app.getResult();
    if (!R.sched) { FALKO.ui.dialog.message('warning', 'Export', 'ยังไม่มีตาราง: กด F5 ก่อน'); return; }
    var simAvail = app.getState().simulated && R.sim && R.sim.summary.hasDisturbance, useSim = !!simAvail;
    var listBox = h('div', { style: 'display:grid;gap:10px' }), pack, checks = {};
    var sizeEl = h('span', { class: 'muted', style: 'font-size:12px' });
    function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function len(d) { return typeof d === 'string' ? FALKO.core.zip.utf8(d).length : d.length; }
    function rebuild() {
      try { pack = FALKO.core.exportPack.build(R, { simulated: useSim }); }
      catch (e) { listBox.innerHTML = ''; listBox.appendChild(D.msgItem('error', 'สร้างไฟล์ไม่สำเร็จ: ' + e.message)); console.error(e); return; }
      listBox.innerHTML = '';
      GROUPS.forEach(function (g) {
        var fs = pack.files.filter(function (f) { return f.group === g[0]; }); if (!fs.length) return;
        var fset = h('fieldset', {}, [h('legend', { text: g[1] + ' (' + fs.length + ' ไฟล์)' })]);
        fs.forEach(function (f) {
          if (checks[f.name] == null) checks[f.name] = true;
          var c = h('input', { type: 'checkbox' }); c.checked = checks[f.name];
          c.addEventListener('change', function () { checks[f.name] = c.checked; total(); });
          var one = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: 'ดาวน์โหลดไฟล์นี้ไฟล์เดียว', 'aria-label': 'ดาวน์โหลด ' + f.name, onclick: function () { saveOne(f); } }, [D.icon('save')]);
          fset.appendChild(h('div', { style: 'display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px;align-items:start' }, [
            c, h('div', {}, [h('div', { class: 'mono', style: 'font-size:12px;font-weight:600;word-break:break-all', text: f.name }), h('div', { class: 'muted', style: 'font-size:12px;line-height:1.5', text: f.desc })]),
            h('span', { class: 'muted', style: 'font-size:11px;white-space:nowrap', text: size(len(f.data)) }), one]));
        });
        listBox.appendChild(fset);
      });
      total();
    }
    function total() {
      var sel = pack.files.filter(function (f) { return checks[f.name]; });
      sizeEl.textContent = 'เลือก ' + sel.length + '/' + pack.files.length + ' ไฟล์, ประมาณ ' + size(sel.reduce(function (s, f) { return s + len(f.data); }, 0));
    }
    function saveOne(f) {
      var leaf = f.name.split('/').pop();
      if (typeof f.data === 'string') D.download(leaf, f.data);
      else D.downloadBytes(leaf, f.data, /\.xlsx$/.test(leaf) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/octet-stream');
    }
    function setAll(v) { pack.files.forEach(function (f) { checks[f.name] = v; }); rebuild(); }
    // FLEET น้อยกว่ารถที่แผนต้องใช้ -> FALKO: "Vehicle scheduler has not found a solution" ; ไฟล์ .FPL ใช้จำนวนที่ต้องใช้จริงแทน
    var needV = R.sched.vehicles.length, fleetV = R.model.fleet;
    var fleetWarn = fleetV != null && needV > fleetV ? D.msgItem('warning', 'แผนนี้ต้องใช้รถ ' + needV + ' ขบวน แต่ FLEET = ' + fleetV +
      ' : ไฟล์ .FPL จะใส่รถ ' + needV + ' ขบวน (11-' + (10 + needV) + ') ให้ FALKO จัดรถได้ ถ้ามีรถจริงแค่ ' + fleetV + ' ขบวน ให้ลดความถี่หรือเวลาจอดก่อน Export') : null;
    var head = h('div', { style: 'display:grid;gap:8px' }, [
      fleetWarn,
      D.msgItem('ok', 'ชุดไฟล์ของแผน ' + R.model.plan + ' : ' + R.ops.stats.services + ' เที่ยว, รถ ' + R.ops.stats.vehicles + ' ขบวน  |  ใน .zip: ' + R.model.plan + '/ = ไฟล์ scenario ของ FALKO (คัดลอกทั้งโฟลเดอร์ไปเปิดใน FALKO ได้ เหมือน แผนปัจจุบัน/CHW12_120), ' +
        R.model.plan + '_Excel/ = Excel, ' + R.model.plan + '_Extra/ = README และไฟล์ของเว็ป'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [
        simAvail ? D.segmented([{ value: false, label: 'Operative' }, { value: true, label: 'Simulated (รวม Delay)' }], useSim, function (v) { useSim = v; rebuild(); }, 'ชนิดตาราง') : h('span', { class: 'muted', style: 'font-size:12px', text: 'ตาราง Operative (กด F6 + Initial Delay ก่อน ถ้าต้องการผลจำลอง)' }),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { setAll(true); } }, ['เลือกทั้งหมด']),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { setAll(false); } }, ['ไม่เลือก']),
        sizeEl])
    ]);
    FALKO.ui.dialog.open({ title: 'Timetable Export', width: '820px', body: h('div', { style: 'display:grid;gap:12px' }, [head, listBox]), buttons: [
      { label: 'ดาวน์โหลด ' + R.model.plan + '.zip', primary: true, action: function () {
        var only = {}; pack.files.forEach(function (f) { if (checks[f.name]) only[f.name] = 1; });
        if (!Object.keys(only).length) { D.toast('ยังไม่ได้เลือกไฟล์'); return false; }
        D.downloadBytes(R.model.plan + (useSim ? '_simulated' : '') + '.zip', FALKO.core.exportPack.zip(pack, only), 'application/zip');
        app.status('Export: ' + R.model.plan + '.zip (' + Object.keys(only).length + ' ไฟล์)');
        return false;
      } },
      { label: 'CSV (By Services)', action: function () { exportCsv(useSim); return false; } },
      { label: 'ปิด' }] });
    rebuild();
  }

  return { init: init, newScenario: newScenario, openScenario: openScenario, openFile: openFile, saveScript: saveScript, exportDialog: exportDialog, exportCsv: exportCsv, servicesCsv: servicesCsv };
})();
