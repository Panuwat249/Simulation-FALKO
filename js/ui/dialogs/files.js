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

  var BLANK = ['# Scenario ใหม่', 'PLAN NEW_SCENARIO', 'TRAINTYPE city_line_130', 'FLEET 6', 'DEPOT DP1 CAPACITY 100', 'RUNLEVEL 1', 'MINHEADWAY 2:00', 'MINTURN 1:00', '',
    'TRIP F0 LINE CITY', '  SLOT 05:00 24:00 EVERY 15:00', '  DWELL ALL 30', '  DWELL PTH 180', '  DWELL SVB 180', 'END', ''].join('\n');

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

  function exportDialog() {
    var R = app.getResult();
    if (!R.sched) { FALKO.ui.dialog.message('warning', 'Export', 'ยังไม่มีตาราง: กด F5 ก่อน'); return; }
    var fpl = FALKO.core.fpl.exportFpl(R.model), sim = app.getState().simulated;
    function opt(title, desc, label, fn) {
      return h('div', { style: 'border:1px solid var(--c-border);border-radius:10px;padding:10px 14px;display:grid;gap:6px' }, [h('b', { text: title }), h('span', { class: 'muted', style: 'font-size:12px', text: desc }),
        h('div', {}, [h('button', { class: 'btn btn-sm', type: 'button', onclick: fn }, [D.icon('save'), label])])]);
    }
    FALKO.ui.dialog.open({ title: 'Timetable Export', width: '720px', body: h('div', { style: 'display:grid;gap:10px' }, [
      opt('Operative Timetable (.csv)', 'เวลาถึง/ออกทุกสถานี รูปแบบคอลัมน์เดียวกับ Excel "(3 By Services)" เปิดใน Excel ได้', 'ดาวน์โหลด CSV', function () { exportCsv(false); }),
      sim ? opt('Simulated Timetable (.csv)', 'เวลาจริงหลังจำลอง Initial Delay', 'ดาวน์โหลด CSV', function () { exportCsv(true); }) : null,
      opt('Symbolic Timetable FALKO (.FPL, V 2)', 'ไฟล์รูปแบบเดียวกับ แผนปัจจุบัน/*.FPL ใช้เป็นต้นแบบกรอกใน FALKO-OFFLINE', 'ดาวน์โหลด .FPL', function () { D.download(R.model.plan + '.FPL', fpl); }),
      h('pre', { class: 'listing', style: 'max-height:200px', text: fpl })
    ]), buttons: [{ label: 'OK', primary: true }] });
  }

  return { init: init, newScenario: newScenario, openScenario: openScenario, openFile: openFile, saveScript: saveScript, exportDialog: exportDialog, exportCsv: exportCsv, servicesCsv: servicesCsv };
})();
