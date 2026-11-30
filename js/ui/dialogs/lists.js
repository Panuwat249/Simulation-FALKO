/*
 * ui/dialogs/lists.js  เมนู List (แสดงผลเป็นข้อความ/ตาราง ในหน้าต่างแบบ FALKO)
 * ------------------------------------------------------------
 *   Timetable            ตารางเชิงสัญลักษณ์แบบข้อความ (ภาพ fpl.gif)
 *   Vehicle Schedules    ลำดับเที่ยวของรถแต่ละคัน (ภาพ umlaeufe.gif)
 *   Operative Timetable  เวลาถึง/ออกทุกสถานี (เหมือน Excel "By Services")
 *   Headways             จำนวนเที่ยวและความถี่รายชั่วโมง
 *   Messages             error / conflict / warning ทั้งหมด
 *   Simulation Results   ขบวนที่ล่าช้าหลังจำลอง
 *   Disturbances         รายการ Initial Delay (ลบได้)
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.lists = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time, G = FALKO.core.codeGen;
  var app;
  function init(a) { app = a; }
  function R() { return app.getResult(); }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function t(sec) { return sec == null ? '' : T.fmt(sec).replace(/^0/, ''); }
  function needSched() { if (!R() || !R().sched) { FALKO.ui.dialog.message('warning', 'FALKO', 'ยังไม่มีตาราง: Construction > Generate operative Timetable (F5)'); return false; } return true; }
  function listing(title, text, extraButtons) {
    FALKO.ui.dialog.open({ title: title, width: '860px', body: h('pre', { class: 'listing', text: text }),
      buttons: (extraButtons || []).concat([{ label: 'คัดลอก', action: function () { D.copy(text); return false; } }, { label: 'OK', primary: true }]) });
  }

  /* -------- List > Timetable -------- */
  function timetable() {
    var m = R().model; if (!m) return;
    var lines = FALKO.ui.views.topology.linesOf(m);
    var out = ['Connections:', pad('', 60).replace(/ /g, '-'), '', 'Lines:', 'Line  Direction  Stops', pad('', 60).replace(/ /g, '-')];
    lines.forEach(function (l) {
      var stops = FALKO.core.expand.path(l.trip.line, l.dir, m).filter(function (p) { return !p.pass; }).map(function (p) { return p.st; });
      out.push(pad(l.name, 6) + pad(l.dir, 11) + stops.join(' '));
    });
    out.push('', 'Sets:', 'Name  Structure  Ser.Gap', pad('', 60).replace(/ /g, '-'));
    m.trips.forEach(function (tr, i) {
      var st = tr.dir === 'BOTH' ? 'L' + 2 * i + '+L' + (2 * i + 1) : tr.dir === 'EB' ? 'L' + 2 * i : 'L' + (2 * i + 1);
      out.push(pad('M' + i, 6) + pad(st, 11) + (tr.effectiveOffset != null ? tr.effectiveOffset : '-'));
    });
    out.push('', 'Trips:', 'Name                 Line/Set  TripType      Gap  State     Slots', pad('', 90).replace(/ /g, '-'));
    m.trips.forEach(function (tr, i) {
      var slots = tr.slots.map(function (s) { return '(' + G.falkoSlot(s) + ')'; }).concat(tr.departs && tr.departs.length ? ['(' + tr.departs.map(T.fmtFalkoClock).join(' ') + ')'] : []);
      out.push(pad(tr.name, 21) + pad('M' + i, 10) + pad('Regular Trip', 14) + pad(tr.gap || 0, 5) + pad(tr.active === false ? 'inactive' : 'active', 10) + slots.join(' '));
    });
    var fleet = m.fleet || (R().sched ? R().sched.vehicles.length : 0);
    out.push('', 'Circulations:', 'U1    Trips: ' + m.trips.map(function (x) { return x.name; }).join(', ') + '   Vehicles: FZ1');
    out.push('', 'Vehicles:', 'FZ1   Train Type: ' + m.trainType + '   Numbers: 11-' + (10 + fleet) + '   Depots: ' + m.depot.code);
    out.push('', 'Depots:', m.depot.code + '   Capacity: ' + m.depot.capacity);
    listing('Timetable', out.join('\n'));
  }

  /* -------- List > Vehicle Schedules -------- */
  function vehicleSchedules() {
    if (!needSched()) return;
    var r = R(), m = r.model;
    var out = ['Number of Vehicles: ' + r.sched.vehicles.length, '', 'Ids of Vehicles:', r.sched.vehicles.map(function (v) { return v.name; }).join(' '), '', 'Vehicle Schedules:', ''];
    var TYPE = { SERVICE: 'Regular Trip', PULL_OUT: 'Pull-Out Trip', PULL_IN: 'Pull-In Trip' };
    r.sched.vehicles.forEach(function (v) {
      out.push('---------------- Train ' + v.name + ' (' + v.sheet + ') ----------------');
      out.push(pad('Train ID', 10) + pad('Trip Type', 18) + pad('First Station', 15) + pad('Last Station', 14) + pad('Departure Time', 16) + pad('Arrival Time', 14) + pad('Destination Time', 18) + 'Time Buffer');
      v.runs.forEach(function (run, i) {
        var next = v.runs[i + 1];
        out.push(pad(run.trainId, 10) + pad(TYPE[run.type], 18) + pad(run.origin, 15) + pad(run.dest, 14) + pad(t(run.dep), 16) + pad(t(run.arr), 14) + pad(t(run.arr), 18));
        if (next && run.type === 'SERVICE' && next.type === 'SERVICE') {
          var turn = FALKO.core.scheduling.turnTime(m, run), buf = next.dep - run.arr - turn;
          out.push(pad('', 10) + pad('Connection Trip', 18) + pad(run.dest, 15) + pad(next.origin, 14) + pad(t(run.arr), 16) + pad(t(run.arr + turn), 14) + pad(t(next.dep), 18) + (buf > 0 ? G.dur(buf) : '0:00'));
        }
      });
      out.push('');
    });
    listing('Vehicle Schedules', out.join('\n'));
  }

  /* -------- List > Operative Timetable -------- */
  function operative() {
    if (!needSched()) return;
    var r = R(), st = app.getState(), filter = 'ALL';
    var stations = FALKO.data.stations, sim = st.simulated && r.sim;
    var body = h('tbody');
    function fill() {
      body.innerHTML = '';
      r.sched.allRuns.forEach(function (run) {
        if (filter === 'EB' && !(run.type === 'SERVICE' && run.dir === 'EB')) return;
        if (filter === 'WB' && !(run.type === 'SERVICE' && run.dir === 'WB')) return;
        if (filter === 'DEPOT' && run.type === 'SERVICE') return;
        var a = sim ? r.sim.actual[run.trainId] : null, map = {};
        run.stops.forEach(function (s, i) { map[s.st] = { p: s, a: a ? a.stops[i] : null }; });
        var cells = [h('td', { class: 'mono' }, [h('span', { class: 'swatch', style: 'background:' + D.vehicleStyle(run.vehicle).color }), run.trainId]), h('td', { text: 10 + run.vehicle }), h('td', { class: 'left', text: run.trip })];
        stations.forEach(function (s) {
          var x = map[s.code];
          ['arr', 'dep'].forEach(function (f) {
            if (!x || x.p.pass) { cells.push(h('td', { class: 'depot', text: x && x.p.pass && f === 'arr' ? 'ผ่าน' : '' })); return; }
            var pv = x.p[f], av = x.a ? x.a[f] : null, late = av != null && pv != null && av - pv > 1;
            cells.push(h('td', { class: late ? 'late' : run.type !== 'SERVICE' ? 'depot' : '', title: late ? 'ตามแผน ' + T.fmt(pv) : null, text: T.fmt(late ? av : pv) }));
          });
        });
        body.appendChild(h('tr', {}, cells));
      });
    }
    var h1 = [h('th', { rowspan: 2, text: 'Train ID' }), h('th', { rowspan: 2, text: 'Train' }), h('th', { rowspan: 2, class: 'left', text: 'Trip' })], h2 = [];
    stations.forEach(function (s) { h1.push(h('th', { colspan: 2, style: 'text-align:center', text: s.code })); h2.push(h('th', { text: 'Arrive' }), h('th', { text: 'Departure' })); });
    var content = h('div', { style: 'display:grid;gap:8px' }, [
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [
        D.segmented([{ value: 'ALL', label: 'ทั้งหมด' }, { value: 'EB', label: 'EB' }, { value: 'WB', label: 'WB' }, { value: 'DEPOT', label: 'Pull-Out/In' }], filter, function (v) { filter = v; fill(); }, 'กรอง'),
        h('span', { class: 'muted', style: 'font-size:12px', text: sim ? 'ตัวแดง = เวลาจำลอง (Simulated)' : 'เลขขบวน 10VVSS = EB, 31VVSS = WB, 25VVSS = depot' })]),
      h('div', { class: 'table-wrap' }, [h('table', { class: 'data' }, [h('thead', {}, [h('tr', {}, h1), h('tr', { class: 'sub' }, h2)]), body])])
    ]);
    fill();
    FALKO.ui.dialog.open({ title: 'Operative Timetable' + (sim ? ' (Simulated)' : ''), width: '96vw', body: content,
      buttons: [{ label: 'Export CSV', action: function () { FALKO.ui.dialogs.files.exportCsv(!!sim); return false; } }, { label: 'OK', primary: true }] });
  }

  /* -------- List > Headways -------- */
  function headways() {
    if (!needSched()) return;
    var hours = {};
    R().sched.allRuns.forEach(function (r) { if (r.type !== 'SERVICE') return; var k = Math.floor(r.dep / 3600); hours[k] = hours[k] || { EB: 0, WB: 0 }; hours[k][r.dir]++; });
    var keys = Object.keys(hours).map(Number).sort(function (a, b) { return a - b; });
    var max = Math.max.apply(null, keys.map(function (k) { return hours[k].EB; }));
    var rows = keys.map(function (k) {
      var e = hours[k].EB, w = hours[k].WB;
      return h('tr', {}, [h('td', { class: 'mono', text: T.pad(k % 24) + ':00-' + T.pad((k + 1) % 24) + ':00' }), h('td', { text: e }), h('td', { text: e ? T.fmtDur(3600 / e) : '-' }),
        h('td', { text: w }), h('td', { text: w ? T.fmtDur(3600 / w) : '-' }),
        h('td', { class: 'left', style: 'width:40%' }, [h('span', { style: 'display:inline-block;height:10px;border-radius:0 4px 4px 0;background:var(--s1);width:' + (e / max * 100) + '%', title: e + ' เที่ยว' })])]);
    });
    FALKO.ui.dialog.open({ title: 'Headways per hour', width: '760px', body: h('div', { class: 'table-wrap' }, [h('table', { class: 'data' }, [
      h('thead', {}, [h('tr', {}, [h('th', { text: 'ชั่วโมง' }), h('th', { text: 'EB เที่ยว' }), h('th', { text: 'EB ทุก' }), h('th', { text: 'WB เที่ยว' }), h('th', { text: 'WB ทุก' }), h('th', { class: 'left', text: 'EB ต่อชั่วโมง' })])]),
      h('tbody', {}, rows)])]), buttons: [{ label: 'OK', primary: true }] });
  }

  /* -------- List > Messages -------- */
  function messages() {
    var r = R(), ul = h('ul', { class: 'msgs' }), n = 0;
    (r.errors || []).forEach(function (e) { n++; ul.appendChild(D.msgItem('error', (e.line ? 'บรรทัด ' + e.line + ': ' : '') + e.msg, e.line ? { label: 'ไปที่โค้ด', fn: function () { app.gotoLine(e.line); } } : null)); });
    (r.warnings || []).forEach(function (e) { n++; ul.appendChild(D.msgItem('warning', (e.line ? 'บรรทัด ' + e.line + ': ' : '') + e.msg)); });
    ((r.ops && r.ops.conflicts) || []).forEach(function (c) { n++; ul.appendChild(D.msgItem(c.severity === 'error' ? 'error' : 'warning', c.msg)); });
    if (!n) ul.appendChild(D.msgItem('ok', 'ไม่พบปัญหา ตารางผ่านทุกขั้นตอน (Expand, Vehicle Scheduling, Operational Planning, Routing)'));
    FALKO.ui.dialog.open({ title: 'Messages', width: '760px', body: h('div', { style: 'max-height:60vh;overflow:auto' }, [ul]), buttons: [{ label: 'OK', primary: true }] });
  }

  /* -------- List > Simulation Results -------- */
  function simResults() {
    if (!needSched()) return;
    var r = R(), st = app.getState();
    if (!st.simulated) { FALKO.ui.dialog.message('info', 'Simulation', 'ยังไม่ได้จำลอง: Simulation > Start (F6)'); return; }
    var s = r.sim.summary;
    var rows = r.sched.allRuns.filter(function (x) { return x.type === 'SERVICE' && r.sim.actual[x.trainId].delayEnd > 1; }).map(function (x) {
      var a = r.sim.actual[x.trainId];
      return h('tr', {}, [h('td', { class: 'mono', text: x.trainId }), h('td', { text: 10 + x.vehicle }), h('td', { text: x.dir }), h('td', { text: T.fmt(x.arr) }), h('td', { text: T.fmt(a.stops[a.stops.length - 1].arr) }), h('td', { class: 'late', text: '+' + T.fmtDur(a.delayEnd) })]);
    });
    FALKO.ui.dialog.open({ title: 'Simulation Results', width: '720px', body: h('div', { style: 'display:grid;gap:10px' }, [
      D.msgItem(s.punctuality >= .95 ? 'ok' : 'warning', 'ขบวนล่าช้า ' + s.delayedRuns + ' เที่ยว, ล่าช้าสูงสุด ' + T.fmtDur(s.maxDelay) + (s.maxDelayTrain ? ' (' + s.maxDelayTrain + ')' : '') + ', ตรงเวลา (ไม่เกิน 3 นาที) ' + Math.round(s.punctuality * 1000) / 10 + '%'),
      rows.length ? h('div', { class: 'table-wrap' }, [h('table', { class: 'data' }, [h('thead', {}, [h('tr', {}, ['Train ID', 'Train', 'Dir', 'ถึงตามแผน', 'ถึงจริง', 'Delay'].map(function (x) { return h('th', { text: x }); }))]), h('tbody', {}, rows)])]) : h('div', { class: 'empty', text: 'ไม่มีขบวนล่าช้า' })
    ]), buttons: [{ label: 'OK', primary: true }] });
  }

  /* -------- List > Disturbances -------- */
  function disturbances() {
    var r = R(), ds = (r.model && r.model.delays) || [];
    var ul = h('ul', { class: 'msgs' });
    if (!ds.length) ul.appendChild(D.msgItem('ok', 'ยังไม่มี Initial Delay (Simulation > Insert Initial Delay)'));
    ds.forEach(function (d) { ul.appendChild(D.msgItem('warning', (d.trainId ? 'ขบวน ' + d.trainId : d.dir + ' ขบวนแรกหลัง ' + T.fmt(d.after, false)) + ' ค้างที่ ' + d.station + ' ' + T.fmtDur(d.sec) + ' นาที  (บรรทัด ' + d.srcLine + ')')); });
    var btns = [{ label: 'OK', primary: true }];
    if (ds.length) btns.unshift({ label: 'Remove All Disturbances', action: function () { app.applyCode(FALKO.core.codeEdit.removeCommand(app.getCode(), 'DELAY'), 'ลบ Initial Delay ทั้งหมด'); } });
    FALKO.ui.dialog.open({ title: 'Disturbances: Initial Delays', width: '640px', body: ul, buttons: btns });
  }

  return { init: init, timetable: timetable, vehicleSchedules: vehicleSchedules, operative: operative, headways: headways, messages: messages, simResults: simResults, disturbances: disturbances };
})();
