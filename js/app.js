/*
 * app.js  หน้าต่างหลักแบบโปรแกรม FALKO (index.html) — โหลดเป็นไฟล์สุดท้าย
 * ------------------------------------------------------------
 * หน้าที่:
 *   - เก็บสถานะ (ผลลัพธ์ล่าสุด, view ที่เปิด, โหมด Simulated, วัตถุที่เลือก, undo/redo)
 *   - สร้างเมนู 12 เมนู + toolbar + คีย์ลัด ตามคู่มือ FALKO (benutzerhandbuch/gui.htm)
 *   - เรียก FALKO.core.pipeline.generate() แล้วส่งผลให้ทุก view / status bar
 * ทุกโมดูลใน ui/ คุยกับที่นี่ผ่าน object "api" เท่านั้น (ไม่เรียกกันเอง)
 */
(function () {
  var D = FALKO.ui.dom, UI = FALKO.ui, V = FALKO.ui.views, DL = FALKO.ui.dialogs, T = FALKO.core.time;
  var S = { R: null, view: 'topofpl', simulated: false, selection: null, undo: [], redo: [], clipboard: null, lastCode: null };

  var VIEWS = {
    topo: { mod: V.topology, label: 'Track Topology', icon: 'topo' },
    topofpl: { mod: V.topology, label: 'Track Topology + Timetable', icon: 'topofpl' },
    tdd: { mod: V.tdd, label: 'Time Distance Diagram', icon: 'tdd' },
    anim: { mod: V.animation, label: 'Animation', icon: 'anim' },
    delay: { mod: V.delay, label: 'Delay Curve', icon: 'delay' },
    sdd: { mod: V.speedDist, label: 'Speed Distance Diagram', icon: 'sdd' },
    script: { mod: V.script, label: 'Timetable Script (โค้ดแผน)', icon: 'script' }
  };

  /* ================= api ที่ส่งให้ทุกโมดูล ================= */
  var api = {
    getResult: function () { return S.R || {}; },
    getState: function () { return S; },
    getCode: function () { return UI.editor.getValue(); },
    applyCode: applyCode,
    select: function (sel) { S.selection = sel; renderViews(); refreshChrome(); },
    getSelection: function () { return S.selection; },
    openObject: openObject,
    action: function (name) { if (ACTIONS[name]) ACTIONS[name](); },
    status: status,
    setView: setView,
    refresh: function () { refreshChrome(); },
    gotoLine: function (n) { setView('script'); setTimeout(function () { UI.editor.goToLine(n); }, 30); }
  };

  /* ================= สร้างตาราง (Construction) ================= */
  /* วัตถุที่เลือกยังมีอยู่ในแผนใหม่หรือไม่ */
  function selectionValid(sel, m) {
    if (!m) return false;
    if (sel.kind === 'trip') return m.trips.some(function (t) { return t.name === sel.id; });
    if (sel.kind === 'set') return !!m.trips[+String(sel.id).slice(1)];
    if (sel.kind === 'line') return V.topology.linesOf(m).some(function (l) { return l.name === sel.id; });
    if (sel.kind === 'linedef') return !!(m.lineDefs && m.lineDefs[sel.id]);
    return true;
  }
  function applyCode(text, label) {
    var cur = UI.editor.getValue();
    if (cur !== text) { S.undo.push(cur); if (S.undo.length > 50) S.undo.shift(); S.redo = []; }
    UI.editor.setValue(text);
    generate(label ? label : null);
  }

  var STEP_MSG = [
    'Expand timetable ...', 'Vehicle Scheduling ...', 'Operational Planning ...', 'Routing ...'
  ];
  var progTimer;
  function generate(label, focusStep) {
    var code = UI.editor.getValue();
    if (S.lastCode != null && code !== S.lastCode && S.undo[S.undo.length - 1] !== S.lastCode) S.undo.push(S.lastCode);
    S.lastCode = code;
    FALKO.ui.store.setCode(code);
    S.R = FALKO.core.pipeline.generate(code);
    S.simulated = false;
    if (S.selection && !selectionValid(S.selection, S.R.model)) S.selection = null;   // เช่น หลังลบ Trip ชื่อ Line/Set เลื่อน
    renderAll();
    // แถบความคืบหน้าแบบ FALKO (ตัวเลขคำนวณเสร็จแล้ว แค่แสดงขั้นตอนให้เห็น)
    var prog = D.$('statusProg'), bar = prog.firstChild, k = 0;
    clearInterval(progTimer); prog.hidden = false; bar.style.width = '0%';
    FALKO.ui.toolbar.setBusy('gen', true);
    progTimer = setInterval(function () {
      if (k < STEP_MSG.length) { status(STEP_MSG[k]); bar.style.width = ((k + 1) / STEP_MSG.length * 100) + '%'; k++; return; }
      clearInterval(progTimer); prog.hidden = true; FALKO.ui.toolbar.setBusy('gen', false);
      status(resultMessage(label, focusStep));
    }, 110);
  }

  function resultMessage(label, focusStep) {
    var R = S.R;
    if (R.empty) return 'แผนว่าง (ยังไม่มี Trip): Timetable > Insert Line เพื่อคลิกลากเส้นทางบนราง แล้วสร้าง Trip';
    if (!R.ok) return 'Error: ' + (R.errors[0] ? (R.errors[0].line ? 'บรรทัด ' + R.errors[0].line + ': ' : '') + R.errors[0].msg : 'สร้างตารางไม่สำเร็จ') + '  (List > Messages)';
    var s = R.ops.stats, conf = R.ops.conflicts.filter(function (c) { return c.severity === 'error'; }).length;
    var parts = {
      expand: 'Expand timetable: ' + R.runs.length + ' single trips',
      sched: 'Vehicle Scheduling: ' + s.vehicles + ' vehicles' + (s.fleet != null ? ' (มี ' + s.fleet + ')' : '') + ', ' + (R.sched.allRuns.length - s.services) + ' pull-out/pull-in trips',
      ops: 'Operational Planning: ' + conf + ' conflicts, headway EB ' + (s.hwEB.min != null ? T.fmtDur(s.hwEB.min) + '-' + T.fmtDur(s.hwEB.max) : '-'),
      routing: 'Routing: ' + s.services + ' trips, ' + s.trainKm + ' train-km'
    };
    if (focusStep) return parts[focusStep];
    return (label ? label + ' | ' : '') + 'Operative timetable: ' + s.services + ' trips, ' + s.vehicles + ' vehicles' + (R.errorCount ? ', ' + R.errorCount + ' errors' : '') + (conf ? ', ' + conf + ' conflicts' : '') + '  — Ready';
  }

  function simulate() {
    if (!S.R || !S.R.sched) { UI.dialog.message('warning', 'Simulation', 'ยังไม่มี operative timetable: กด F5 ก่อน'); return; }
    S.simulated = true;
    renderAll();
    var s = S.R.sim.summary;
    status('Simulation finished: ' + (s.hasDisturbance ? s.delayedRuns + ' delayed trips, max delay ' + T.fmtDur(s.maxDelay) + ', punctuality ' + Math.round(s.punctuality * 1000) / 10 + '%' : 'ไม่มี Initial Delay ทุกขบวนตรงเวลา'));
    if (['tdd', 'anim', 'delay'].indexOf(S.view) < 0) setView(s.hasDisturbance ? 'delay' : 'anim');
    if (s.hasDisturbance && S.R.sim.delays[0]) {
      var run = S.R.sched.allRuns.find(function (r) { return r.trainId === S.R.sim.delays[0].trainId; });
      if (run) V.animation.setTime(run.dep - 300);
    }
  }
  function stopSimulation() { S.simulated = false; V.animation.pause(); renderAll(); status('Simulation reset: แสดง Operative timetable'); }

  /* ================= การแสดงผล ================= */
  function renderViews() {
    FALKO.ui.topoDraw.setTsrs(S.R && S.R.model ? S.R.model.tsrs : []);
    Object.keys(VIEWS).forEach(function (id) {
      var mod = VIEWS[id].mod;
      if (mod === V.topology && id === 'topo') return;     // topology.render วาดทั้ง 2 view แล้ว
      mod.render(S.R, S);
    });
  }
  function renderAll() {
    var R = S.R, m = R && R.model;
    D.$('titleText').innerHTML = 'FALKO --- SARL : <span class="scn">' + D.esc(m ? m.plan : '<undefined>') + '</span>';
    document.title = 'FALKO --- SARL : ' + (m ? m.plan : '');
    UI.editor.setErrors(R.errors);
    renderViews();
    refreshChrome();
  }
  function refreshChrome() {
    var R = S.R || {};
    D.$('viewHead').innerHTML = VIEWS[S.view].mod.head(R, S, S.view);
    var chips = D.$('statusChips'); chips.innerHTML = '';
    function chip(t, cls) { chips.appendChild(D.h('span', { class: 'chip ' + (cls || ''), text: t })); }
    if (R.ok) {
      var s = R.ops.stats, conf = R.ops.conflicts.filter(function (c) { return c.severity === 'error'; }).length;
      chip(S.simulated ? 'Simulated' : 'Operative', S.simulated ? 'good' : '');
      chip('Vehicles ' + s.vehicles + (s.fleet != null ? '/' + s.fleet : ''), s.fleet != null && s.vehicles > s.fleet ? 'crit' : '');
      chip('Trips ' + s.services);
      chip('Conflicts ' + conf, conf ? 'crit' : 'good');
    } else if (R.errors) chip('Errors ' + R.errors.length, 'crit');
    if (S.selection) chip('Selected: ' + S.selection.kind + ' ' + S.selection.id);
    FALKO.ui.toolbar.refresh();
    D.$('animTools').classList.toggle('on', S.view === 'anim');
  }

  function setView(id) {
    if (!VIEWS[id]) return;
    S.view = id;
    Object.keys(VIEWS).forEach(function (k) { D.$('view-' + k).hidden = k !== id; });
    FALKO.ui.store.set('view', id);
    refreshChrome();
    VIEWS[id].mod.show(id);
    D.$('graphic').scrollTop = 0;
  }

  function status(msg) { D.$('statusMsg').textContent = msg; }

  /* ================= วัตถุในตารางเชิงสัญลักษณ์ ================= */
  function openObject(kind, id) {
    if (!S.R || !S.R.model) return;
    if (kind === 'trip') DL.inputs.trip(id);
    else if (kind === 'line') DL.inputs.line(id);
    else if (kind === 'set') DL.inputs.set(id);
    else if (kind === 'veh') DL.inputs.vehicles();
    else if (kind === 'depot') DL.inputs.depot();
    else if (kind === 'circ') DL.inputs.circulation();
    else if (kind === 'linedef') V.topology.editLineDef(id);
  }
  function selectedTrip() {
    if (!S.selection || !S.R || !S.R.model) return null;
    var sel = S.selection, m = S.R.model;
    if (sel.kind === 'trip') return m.trips.find(function (t) { return t.name === sel.id; }) || null;
    if (sel.kind === 'set') return m.trips[+sel.id.slice(1)] || null;
    if (sel.kind === 'line') { var l = V.topology.linesOf(m).find(function (x) { return x.name === sel.id; }); return l ? l.trip : null; }
    return null;
  }

  /* ================= คำสั่ง (ใช้ร่วมกันโดย เมนู / toolbar / คีย์ลัด) ================= */
  var ACTIONS = {
    generate: function () { generate(); },
    simulate: simulate,
    stopSim: stopSimulation,
    undo: function () {
      if (!S.undo.length) return;
      S.redo.push(UI.editor.getValue()); var prev = S.undo.pop();
      UI.editor.setValue(prev); S.lastCode = prev; generate('Undo');
    },
    redo: function () {
      if (!S.redo.length) return;
      S.undo.push(UI.editor.getValue()); var next = S.redo.pop();
      UI.editor.setValue(next); S.lastCode = next; generate('Redo');
    },
    copy: function () { var t = selectedTrip(); if (!t) return; S.clipboard = JSON.parse(JSON.stringify(t)); status('Copy: Trip ' + t.name + ' อยู่ใน clipboard'); refreshChrome(); },
    cut: function () { var t = selectedTrip(); if (!t) return; S.clipboard = JSON.parse(JSON.stringify(t)); DL.inputs.removeTrip(t.name); },
    paste: function () {
      if (!S.clipboard) return;
      var names = S.R.model.trips.map(function (t) { return t.name; }), base = S.clipboard.name.replace(/_\d+$/, ''), k = 2;
      while (names.indexOf(base + '_' + k) >= 0) k++;
      var nt = JSON.parse(JSON.stringify(S.clipboard)); nt.name = base + '_' + k;
      applyCode(FALKO.core.codeEdit.replaceTrip(UI.editor.getValue(), null, FALKO.core.codeGen.tripBlock(nt)), 'Paste Trip ' + nt.name);
      S.selection = { kind: 'trip', id: nt.name };
    },
    remove: function () {
      var sel = S.selection;
      if (sel && sel.kind === 'linedef') {   // Line ที่ลากไว้แต่ยังไม่มี Trip
        var txt = UI.editor.getValue().split(/\r?\n/).filter(function (l) { var tk = FALKO.core.parser.tokenize(l); return !(tk[0] && tk[0].toUpperCase() === 'LINEDEF' && String(tk[1]).toUpperCase() === sel.id); }).join('\n');
        S.selection = null; applyCode(txt, 'ลบ Line ' + sel.id); return;
      }
      var t = selectedTrip();
      if (t) DL.inputs.removeTrip(t.name);
      else if (sel) status('ลบ ' + sel.id + ' ไม่ได้: สร้างอัตโนมัติจาก Trip (ลบ Trip / Set / Line แทน)');
    },
    editSel: function () { if (S.selection) openObject(S.selection.kind, S.selection.id); },
    // View > Zoom: ใช้กับหน้าต่างที่เปิดอยู่ (Time Distance = ซูมเวลา, แผนผังราง/Animation = ซูมภาพ)
    full: function () { if (S.view === 'tdd') V.tdd.full(); else if (S.view === 'anim') V.animation.zoom(0); else V.topology.zoom(S.view, 0); },
    zin: function () { if (S.view === 'tdd') V.tdd.zoomIn(); else if (S.view === 'anim') V.animation.zoom(1.5); else V.topology.zoom(S.view, 1.5); },
    zout: function () { if (S.view === 'tdd') V.tdd.unzoom(); else if (S.view === 'anim') V.animation.zoom(1 / 1.5); else V.topology.zoom(S.view, 1 / 1.5); },
    insertLine: function () { V.topology.startInsert(); },
    swapAxes: function () { V.tdd.swapAxes(); refreshChrome(); },
    print: function () { window.print(); },
    reference: function () {
      var box = D.h('div', { class: 'ref', style: 'display:grid;gap:4px' });
      UI.reference.mount(box);
      UI.dialog.open({ title: 'Help: คู่มือโค้ดแผน', width: '860px', body: box, buttons: [{ label: 'OK', primary: true }] });
    },
    insertDelay: function () { DL.inputs.initialDelay(); },
    tsr: function () { DL.tsr.open(); },
    frequency: function () { FALKO.ui.store.setCode(UI.editor.getValue()); location.href = 'frequency.html'; }
  };

  /* ================= เมนู 12 เมนูแบบ FALKO ================= */
  function noTdd() { return S.view !== 'tdd'; }
  function noZoom() { return S.view === 'script' || S.view === 'delay' || S.view === 'sdd'; }
  function topoOpt(key, label) {
    return { label: label, checked: function () { return !!FALKO.ui.topoDraw.opts[key]; }, action: function () { FALKO.ui.topoDraw.setOpt(key, !FALKO.ui.topoDraw.opts[key]); } };
  }
  function noSel() { return !selectedTrip(); }
  function viewItem(id, sc) { return { label: VIEWS[id].label, shortcut: sc, checked: function () { return S.view === id; }, action: function () { setView(id); } }; }
  var MENUS = [
    { label: 'File', items: [
      { label: 'New Scenario', action: function () { DL.files.newScenario(); } },
      { label: 'Open Scenario...', action: function () { DL.files.openScenario(); } },
      { sep: true },
      { label: 'Open Script / Import FALKO .FPL...', shortcut: 'Ctrl+O', action: function () { DL.files.openFile(); } },
      { label: 'Save Script', shortcut: 'Ctrl+S', action: function () { DL.files.saveScript(); } },
      { sep: true },
      { label: 'Print', shortcut: 'Ctrl+P', action: ACTIONS.print },
      { sep: true },
      { label: 'ตัวช่วยปรับความถี่ (หน้าใหม่)', action: ACTIONS.frequency }
    ] },
    { label: 'Edit', items: [
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: function () { return !S.undo.length; }, action: ACTIONS.undo },
      { label: 'Redo', shortcut: 'Ctrl+Y', disabled: function () { return !S.redo.length; }, action: ACTIONS.redo },
      { sep: true },
      { label: 'Cut', shortcut: 'Ctrl+X', disabled: noSel, action: ACTIONS.cut },
      { label: 'Copy', shortcut: 'Ctrl+C', disabled: noSel, action: ACTIONS.copy },
      { label: 'Paste', shortcut: 'Ctrl+V', disabled: function () { return !S.clipboard; }, action: ACTIONS.paste },
      { label: 'Remove Object', shortcut: 'Del', disabled: function () { return noSel() && !(S.selection && S.selection.kind === 'linedef'); }, action: ACTIONS.remove },
      { sep: true },
      { label: 'Edit Selected Object...', shortcut: 'Enter', disabled: function () { return !S.selection; }, action: ACTIONS.editSel }
    ] },
    { label: 'View', items: [
      { label: 'Show Full Window', disabled: noZoom, action: ACTIONS.full },
      { label: 'Zoom Window', disabled: noZoom, action: ACTIONS.zin },
      { label: 'Unzoom Window', disabled: noZoom, action: ACTIONS.zout },
      { sep: true },
      { group: 'แผนผังราง (Track Topology / Animation)' },
      topoOpt('signals', 'สัญญาณ (สีน้ำเงิน = EB, สีส้ม = WB)'),
      topoOpt('names', 'ชื่อสัญญาณ / ประแจ (เมื่อซูม)'),
      topoOpt('blocks', 'ป้าย block LZB F9xxx (เมื่อซูม)'),
      topoOpt('points', 'ประแจ T80xx'),
      topoOpt('speed', 'ช่วงความเร็วจำกัด (Speed Profile)'),
      topoOpt('tsr', 'กรอบ TSR'),
      { sep: true },
      { group: 'Time Distance Diagram' },
      { label: 'สลับแกน (เวลาแนวตั้ง / แนวนอน)', disabled: noTdd, checked: function () { return V.tdd.getOrient() === 'h'; }, action: ACTIONS.swapAxes },
      { label: 'ตั้งค่าแกน...', disabled: noTdd, action: function () { V.tdd.axisDialog(); } },
      { label: 'เช้า 04:00-10:00', disabled: noTdd, action: function () { V.tdd.setRange(4 * 3600, 10 * 3600); } },
      { label: 'Peak 07:00-09:00', disabled: noTdd, action: function () { V.tdd.setRange(7 * 3600, 9 * 3600); } },
      { label: 'กลางวัน 09:00-17:00', disabled: noTdd, action: function () { V.tdd.setRange(9 * 3600, 17 * 3600); } },
      { label: 'เย็น 16:00-25:00', disabled: noTdd, action: function () { V.tdd.setRange(16 * 3600, 25 * 3600); } }
    ] },
    { label: 'Topology', items: [
      { label: 'Show Track Topology', action: function () { setView('topo'); } },
      { label: 'Search Station...', action: stationList },
      { label: 'Insert Path...', disabled: true, hint: 'ใช้เส้นทาง PTH-SVB คงที่' }
    ] },
    { label: 'Train Type', items: [
      { label: 'List of Train Types...', action: trainTypeList },
      { label: 'Insert Train Type...', action: function () { DL.trainTypes.edit(null); } },
      { label: 'Edit Current Train Type...', action: function () { var m = S.R && S.R.model; if (m && m.trainTypeDefs[m.trainType]) DL.trainTypes.edit(m.trainType); else DL.trainTypes.edit(null, m ? m.trainType : null); } },
      { label: 'Vehicles of Timetable (FZ1)...', action: function () { DL.inputs.vehicles(); } }
    ] },
    { label: 'Timetable', items: [
      { label: 'Insert Line (คลิกบนราง)', action: function () { V.topology.startInsert(); } },
      { label: 'Insert Trip...', action: function () { DL.inputs.trip(null); } },
      { label: 'Insert Circulation...', action: function () { DL.inputs.circulation(); } },
      { label: 'Insert Vehicles...', action: function () { DL.inputs.vehicles(); } },
      { label: 'Insert Depot...', action: function () { DL.inputs.depot(); } },
      { sep: true },
      { label: 'Edit Selected Object...', disabled: function () { return !S.selection; }, action: ACTIONS.editSel },
      { sep: true },
      { label: 'Export...', action: function () { DL.files.exportDialog(); } }
    ] },
    { label: 'Construction', items: [
      { label: 'Expand Timetable', action: function () { generate(null, 'expand'); } },
      { label: 'Vehicle Scheduling', shortcut: 'F3', action: function () { generate(null, 'sched'); } },
      { label: 'Operational Planning', action: function () { generate(null, 'ops'); } },
      { label: 'Routing', action: function () { generate(null, 'routing'); } },
      { sep: true },
      { label: 'Generate operative Timetable', shortcut: 'F5', action: ACTIONS.generate }
    ] },
    { label: 'Simulation', items: [
      { label: 'Start', shortcut: 'F6', action: simulate },
      { label: 'Reset (show operative)', disabled: function () { return !S.simulated; }, action: stopSimulation },
      { sep: true },
      { label: 'Insert Initial Delay...', action: ACTIONS.insertDelay },
      { label: 'Speed Restrictions (TSR)...', action: function () { DL.tsr.open(); } },
      { label: 'List of Disturbances...', action: function () { DL.lists.disturbances(); } }
    ] },
    { label: 'List', items: [
      { label: 'Timetable', action: function () { DL.lists.timetable(); } },
      { label: 'Vehicle Schedules', action: function () { DL.lists.vehicleSchedules(); } },
      { label: 'Operative Timetable', action: function () { DL.lists.operative(); } },
      { label: 'Headways per hour', action: function () { DL.lists.headways(); } },
      { sep: true },
      { label: 'Simulation Results', action: function () { DL.lists.simResults(); } },
      { label: 'Messages', action: function () { DL.lists.messages(); } }
    ] },
    { label: 'Settings', items: [
      { label: 'Scenario...', action: function () { DL.settings.scenario(); } },
      { label: 'Construction...', shortcut: 'F2', action: function () { DL.settings.construction(); } },
      { label: 'Vehicle Scheduling...', action: function () { DL.settings.vehicleScheduling(); } },
      { label: 'Operational Planning...', action: function () { DL.settings.operational(); } },
      { label: 'Simulation...', action: function () { DL.settings.simulation(); } },
      { sep: true },
      { label: 'สลับธีมสว่าง / มืด', action: toggleTheme }
    ] },
    { label: 'Window', items: [
      viewItem('topo'), viewItem('topofpl'), viewItem('tdd'), viewItem('sdd'), viewItem('anim'), viewItem('delay'), { sep: true }, viewItem('script')
    ] },
    { label: 'Help', items: [
      { label: 'คู่มือโค้ดแผน', shortcut: 'F1', action: ACTIONS.reference },
      { label: 'ตัวช่วยปรับความถี่', action: ACTIONS.frequency },
      { label: 'About FALKO Simulation', action: about }
    ] }
  ];

  var TOOLS = [
    ['topo', 'topofpl', 'tdd', 'sdd', 'anim', 'delay', 'script'].map(function (id) {
      return { id: 'v-' + id, icon: VIEWS[id].icon, tip: 'Show ' + VIEWS[id].label + ': Window/' + VIEWS[id].label, action: function () { setView(id); }, pressed: function () { return S.view === id; } };
    }),
    [{ id: 'gen', icon: 'gen', hot: true, tip: 'Generate operative Timetable (F5): Construction/Generate operative Timetable', action: ACTIONS.generate },
     { id: 'sim', icon: 'sim', hot: true, tip: 'Start Simulation (F6): Simulation/Start', action: simulate, pressed: function () { return S.simulated; } }],
    [{ id: 'undo', icon: 'undo', tip: 'Undo Change: Edit/Undo', action: ACTIONS.undo, disabled: function () { return !S.undo.length; } },
     { id: 'redo', icon: 'redo', tip: 'Redo Change: Edit/Redo', action: ACTIONS.redo, disabled: function () { return !S.redo.length; } }],
    [{ id: 'cut', icon: 'cut', tip: 'Cut: Edit/Cut', action: ACTIONS.cut, disabled: noSel },
     { id: 'copy', icon: 'copy', tip: 'Copy: Edit/Copy', action: ACTIONS.copy, disabled: noSel },
     { id: 'paste', icon: 'paste', tip: 'Paste: Edit/Paste', action: ACTIONS.paste, disabled: function () { return !S.clipboard; } }],
    [{ id: 'insline', icon: 'insline', tip: 'Insert Line: Timetable/Insert Line (คลิกบนรางเพื่อลากเส้นทาง)', action: ACTIONS.insertLine, pressed: function () { return V.topology.isInserting(); } }],
    [{ id: 'full', icon: 'full', tip: 'Show Full Window: View/Show Full Window', action: ACTIONS.full, disabled: noZoom },
     { id: 'zin', icon: 'zin', tip: 'Zoom Window: View/Zoom Window', action: ACTIONS.zin, disabled: noZoom },
     { id: 'zout', icon: 'zout', tip: 'Unzoom Window: View/Unzoom Window', action: ACTIONS.zout, disabled: noZoom },
     { id: 'swap', icon: 'swap', tip: 'สลับแกน Time Distance Diagram (เวลาแนวตั้ง / แนวนอน)', action: ACTIONS.swapAxes, disabled: noTdd, pressed: function () { return V.tdd.getOrient() === 'h'; } }],
    [{ id: 'print', icon: 'print', tip: 'Print: File/Print', action: ACTIONS.print }]
  ];

  /* ================= dialog เล็ก ๆ ================= */
  function stationList() {
    var rows = FALKO.data.stations.map(function (s) {
      return D.h('tr', {}, [D.h('td', { text: s.code }), D.h('td', { class: 'left', text: s.nameTh + ' (' + s.name + ')' }), D.h('td', { text: s.km.toFixed(1) }), D.h('td', { text: s.nodes.city + (s.nodes.express !== s.nodes.city ? ' / ' + s.nodes.express : '') }), D.h('td', { class: 'left', text: s.falko.EB + ', ' + s.falko.WB })]);
    });
    UI.dialog.open({ title: 'Search Station', width: '760px', body: D.h('div', { class: 'table-wrap' }, [D.h('table', { class: 'data' }, [
      D.h('thead', {}, [D.h('tr', {}, ['Station', 'ชื่อ', 'km (ประมาณ)', 'Node city / express', 'Station tracks'].map(function (x, i) { return D.h('th', { class: i === 1 || i === 4 ? 'left' : '', text: x }); }))]),
      D.h('tbody', {}, rows)])]), buttons: [{ label: 'OK', primary: true }] });
  }
  function trainTypeList() { DL.trainTypes.list(); }
  function about() {
    UI.dialog.message('info', 'About FALKO Simulation', 'เว็ปจำลองขั้นตอนของโปรแกรม FALKO (Siemens) สำหรับ Airport Rail Link: Timetable > Construction (Expand, Vehicle Scheduling, Operational Planning, Routing) > Simulation ใช้ข้อมูลเวลาวิ่งจาก vicos500_stt และแผนจริงในโฟลเดอร์ แผนปัจจุบัน ผลลัพธ์ใช้ประกอบการวางแผน ตารางจริงต้องสร้างใน FALKO ก่อน export เข้า VICOS OC 501');
  }
  function toggleTheme() { FALKO.ui.store.toggleTheme(); renderViews(); }

  /* ================= คีย์ลัดแบบ FALKO ================= */
  function typing(ev) { var t = ev.target; return t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT'); }
  document.addEventListener('keydown', function (ev) {
    if (UI.dialog.isOpen()) return;
    var k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
    if (k === 'F1') { ev.preventDefault(); ACTIONS.reference(); return; }
    if (k === 'F2') { ev.preventDefault(); ({ tdd: DL.settings.operational, anim: DL.settings.simulation, delay: DL.settings.simulation }[S.view] || DL.settings.construction)(); return; }
    if (k === 'F3') { ev.preventDefault(); generate(null, 'sched'); DL.lists.vehicleSchedules(); return; }
    if (k === 'F5') { ev.preventDefault(); generate(); return; }
    if (k === 'F6') { ev.preventDefault(); simulate(); return; }
    if (ctrl && k.toLowerCase() === 's') { ev.preventDefault(); DL.files.saveScript(); return; }
    if (ctrl && k.toLowerCase() === 'o') { ev.preventDefault(); DL.files.openFile(); return; }
    if (ctrl && k.toLowerCase() === 'p') { ev.preventDefault(); ACTIONS.print(); return; }
    if (typing(ev)) return;
    if (ctrl && k.toLowerCase() === 'z') { ev.preventDefault(); ACTIONS.undo(); }
    else if (ctrl && k.toLowerCase() === 'y') { ev.preventDefault(); ACTIONS.redo(); }
    else if (ctrl && k.toLowerCase() === 'c') ACTIONS.copy();
    else if (ctrl && k.toLowerCase() === 'x') ACTIONS.cut();
    else if (ctrl && k.toLowerCase() === 'v') ACTIONS.paste();
    else if (k === 'Delete') ACTIONS.remove();
    else if (k === 'Escape' && V.topology.isInserting()) { V.topology.cancelInsert(); refreshChrome(); }
    else if (k === 'Escape' && S.selection) api.select(null);
    else if (S.view === 'tdd' && (k === 'PageUp' || k === 'PageDown')) { ev.preventDefault(); V.tdd.page(k === 'PageUp' ? -1 : 1); }
  });

  /* ================= เริ่มต้น ================= */
  function init() {
    UI.menubar.build(D.$('menubar'), MENUS);
    UI.toolbar.build(D.$('toolbar'), TOOLS);
    Object.keys(VIEWS).forEach(function (id) {
      var mod = VIEWS[id].mod;
      if (mod === V.topology && id === 'topo') return;
      mod.mount(D.$('view-' + id), api);
    });
    ['inputs', 'settings', 'lists', 'files', 'trainTypes', 'tsr'].forEach(function (k) { DL[k].init(api); });
    // คลิกเส้นใน Time Distance Diagram -> เมนูแก้ไขเส้น (EDIT ...)
    if (UI.lineEdit) UI.lineEdit.init(api, function () { if (!D.$('view-tdd').hidden) V.tdd.show(); });
    D.$('themeBtn').addEventListener('click', toggleTheme);
    D.$('freqLink').addEventListener('click', function () { FALKO.ui.store.setCode(UI.editor.getValue()); });

    var code = FALKO.ui.store.getCode();
    UI.editor.setValue(code);
    S.lastCode = code;
    generate('เปิด Scenario');
    var v = FALKO.ui.store.get('view');
    setView(VIEWS[v] ? v : 'topofpl');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
