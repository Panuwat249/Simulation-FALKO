/*
 * ui/views/tdd.js  Time Distance Diagram (Window > Time Distance Diagram)
 * ------------------------------------------------------------
 * ค่าเริ่มต้นวางแกนแบบ FALKO (ภาพ wegzeit.gif): ซ้าย = เวลา [h:m] ไหลลง, บน = สถานี, ล่าง = ระยะทาง [km]
 * สลับแกนได้ (View > สลับแกน หรือปุ่มบน toolbar / ในหน้าต่าง): เวลาแนวนอน, สถานีแนวตั้ง
 * ตั้งช่วงเวลาและช่วงสถานีได้ (View > ตั้งค่าแกน... หรือปุ่ม "ตั้งค่าแกน")
 *
 * เส้นสี = รถแต่ละคัน, เส้นประเทา = Pull-Out / Pull-In
 * หลัง Simulation > Start (F6): ขบวนที่ล่าช้าแสดงเวลาจริงเป็นเส้นแดง
 * ล้อเมาส์ = ซูมแกนเวลา, ลาก = เลื่อนเวลา, Page Up/Down = เลื่อนทีละหน้าจอ, ชี้ = รายละเอียด
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.tdd = (function () {
  var D = FALKO.ui.dom, T = FALKO.core.time, h = D.h;
  var wrap, canvas, tip, legend, bar, app, R = null, st = null;
  var view = { t0: 6 * 3600, t1: 9 * 3600, orient: 'v', s0: 0, s1: FALKO.data.stations.length - 1, depot: true, labels: true };
  var history = [], segs = [], labelHits = [];
  var ORIENT_KEY = 'falko-sim.tdd.orient', SPLIT_KEY = 'falko-sim.tdd.split';
  // แยกชานชาลา: สถานีที่กางออก (code -> true) ; แต่ละชานชาลาได้แถว/คอลัมน์ของตัวเอง เส้นรถวาดตามชานชาลาที่ใช้จริง
  var split = {}, LAY = { list: [], rows: {}, extra: 0, row: 16 }, platCache = { R: null, map: {} };

  function mount(el, appApi) {
    app = appApi;
    try { var o = localStorage.getItem(ORIENT_KEY); if (o === 'h' || o === 'v') view.orient = o; } catch (e) { /* ข้าม */ }
    try { var sp = JSON.parse(localStorage.getItem(SPLIT_KEY) || '{}'); if (sp && typeof sp === 'object') split = sp; } catch (e) { /* ข้าม */ }
    bar = h('div', { class: 'axis-bar' });
    canvas = h('canvas', { role: 'img', 'aria-label': 'Time Distance Diagram ของทุกขบวน ดูตัวเลขได้ที่เมนู List > Operative Timetable' });
    tip = h('div', { class: 'fk-tip', hidden: true });
    wrap = h('div', { style: 'position:relative' }, [canvas, tip]);
    legend = h('div', { class: 'fk-legend' });
    el.appendChild(bar); el.appendChild(wrap); el.appendChild(legend);
    el.appendChild(h('div', { class: 'fk-hint', text: 'คลิกที่เส้น = เมนูแก้ไขเส้น (เลื่อนเวลา, เวลาจอด, ตัด/เชื่อมรถ, เข้า/ออก depot, คัดลอก/เพิ่ม/ลบเส้น) ; ล้อเมาส์ = ซูมแกนเวลา, ลาก = เลื่อนเวลา, Page Up/Down = เลื่อนทีละหน้า' }));
    renderBar();

    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var t = tAt(ev.offsetX, ev.offsetY), f = ev.deltaY > 0 ? 1.2 : 1 / 1.2;
      var span = clampSpan((view.t1 - view.t0) * f), ratio = (t - view.t0) / (view.t1 - view.t0);
      view.t0 = t - span * ratio; view.t1 = view.t0 + span; draw();
    }, { passive: false });
    var drag = null;
    canvas.addEventListener('pointerdown', function (ev) { if (ev.button !== 0) return; drag = { x: ev.clientX, y: ev.clientY, t0: view.t0, t1: view.t1, moved: false }; canvas.setPointerCapture(ev.pointerId); });
    // คลิก (ไม่ได้ลาก) ที่เส้น = เมนูแก้ไขเส้น ; คลิกขวาก็ได้
    function pick(ev) {
      var best = null, bd = 8;
      segs.forEach(function (s) { if (!s.run) return; var d = distSeg(ev.offsetX, ev.offsetY, s); if (d < bd) { bd = d; best = s; } });
      if (best && FALKO.ui.lineEdit) { tip.hidden = true; FALKO.ui.lineEdit.click(best.run, ev.clientX + 4, ev.clientY + 4); return true; }
      return false;
    }
    canvas.addEventListener('pointerup', function (ev) {
      if (drag && Math.abs(ev.clientX - drag.x) < 4 && Math.abs(ev.clientY - drag.y) < 4) {
        drag = null;
        var lh = labelAt(ev.offsetX, ev.offsetY);
        if (lh) { toggleSplit(lh.code); return; }   // คลิกชื่อสถานีที่ขอบ = กาง/หุบชานชาลา
        pick(ev);
      }
    });
    canvas.addEventListener('contextmenu', function (ev) { if (pick(ev)) ev.preventDefault(); });
    canvas.addEventListener('pointermove', function (ev) {
      if (drag) {
        var px = view.orient === 'v' ? ev.clientY - drag.y : ev.clientX - drag.x;
        var dt = px / timeLen() * (drag.t1 - drag.t0); view.t0 = drag.t0 - dt; view.t1 = drag.t1 - dt; draw(); return;
      }
      var onLab = labelAt(ev.offsetX, ev.offsetY);
      canvas.style.cursor = onLab ? 'pointer' : '';
      if (onLab) { tip.innerHTML = (split[onLab.code] ? 'หุบ' : 'แยก') + 'ชานชาลาของ <b>' + onLab.code + '</b> (' + platformsOf(onLab.code).join(', ') + ')'; placeTip(ev.offsetX, ev.offsetY); return; }
      hover(ev.offsetX, ev.offsetY);
    });
    canvas.addEventListener('pointerup', function () { drag = null; });
    canvas.addEventListener('pointerleave', function () { tip.hidden = true; });
    window.addEventListener('resize', function () { if (!D.$('view-tdd').hidden) draw(); });
  }

  function renderBar() {
    bar.innerHTML = '';
    var sts = FALKO.data.stations;
    bar.appendChild(h('span', { text: 'แกน:' }));
    bar.appendChild(D.segmented([{ value: 'v', label: 'เวลาแนวตั้ง (FALKO)' }, { value: 'h', label: 'เวลาแนวนอน' }], view.orient, function (v) { setOrient(v); }, 'การวางแกน'));
    bar.appendChild(h('span', { text: 'ช่วง ' + T.fmt(view.t0, false) + '-' + T.fmt(view.t1, false) + ' | ' + sts[view.s0].code + '-' + sts[view.s1].code }));
    bar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: axisDialog }, ['ตั้งค่าแกน...']));
    var nSplit = Object.keys(split).filter(function (c) { return split[c]; }).length;
    bar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', 'aria-haspopup': 'menu', onclick: function (ev) { splitMenu(ev.currentTarget); } },
      ['แยกชานชาลา' + (nSplit ? ' (' + nSplit + ')' : '') + ' ▾']));
  }

  /* ---------- แยกชานชาลา ---------- */
  // ชานชาลาของสถานี = ชานชาลาหลัก EB/WB + ชานชาลาที่เที่ยวรถในแผนนี้ใช้จริง ; เรียงตามตำแหน่งบนแผนผัง (ฝั่ง EB ก่อน)
  function platformsOf(code) {
    var TP = FALKO.core.topology; if (!TP || !FALKO.data.topology) return [];
    if (platCache.R !== R) { platCache = { R: R, map: {} }; }
    if (platCache.map[code]) return platCache.map[code];
    var g = TP.build(), set = {};
    [TP.platformName(code, 'EB', 'main'), TP.platformName(code, 'WB', 'main')].forEach(function (p) { if (p) set[p] = 1; });
    if (R && R.sched) R.sched.allRuns.forEach(function (run) {
      run.stops.forEach(function (s, i) { if (s.st === code) { var p = stopPlat(run, s, i); if (p) set[p] = 1; } });
    });
    var list = Object.keys(set).filter(function (p) { return g.plats[p]; });
    list.sort(function (a, b) { return g.plats[a].y - g.plats[b].y; });
    platCache.map[code] = list;
    return list;
  }
  // ชานชาลาที่เที่ยวนี้ใช้ที่ป้ายนี้: กำหนดเอง (EDIT/กลยุทธ์) > ชานชาลากลับหัวที่จัดให้ > ตาม Line
  function stopPlat(run, s, i) {
    var TP = FALKO.core.topology; if (!TP || !FALKO.data.stationByCode(s.st)) return null;
    if (s.plat) return s.plat;
    if (run.platAt && run.platAt[s.st]) return run.platAt[s.st];
    var tu = (R && R.ops && R.ops.turnarounds) || [], last = i === run.stops.length - 1;
    if (i === 0 || last) {
      var t = tu.find(function (x) { return x.code === s.st && (last ? x.prevId === run.trainId : x.nextId === run.trainId); });
      if (t) return t.plat;
    }
    try { return TP.stationPlatform(R.model, run.type === 'SERVICE' ? run.line : null, run.dir || 'EB', s.st, s.pass); } catch (e) { return null; }
  }
  // วางสถานีบนแกน: ระยะตาม km แต่สถานีที่กางได้แถบกว้าง (จำนวนชานชาลา-1) x row และห่างสถานีข้างเคียงอย่างน้อย 1 row
  // (PTH-RPR ห่างกันไม่กี่ px ถ้าไม่ดันออก ป้ายชานชาลาจะซ้อนกัน)
  function buildLayout() {
    var sts = FALKO.data.stations, row = view.orient === 'v' ? 24 : 16, tot = kmLen(), list = [], rows = {};
    for (var i = view.s0; i <= view.s1; i++) {
      var c = sts[i].code, pl = split[c] ? platformsOf(c) : [];
      var e = { code: c, km: sts[i].km, plats: pl.length > 1 ? pl : null, n: pl.length > 1 ? pl.length : 1 };
      list.push(e); if (e.plats) rows[c] = e;
    }
    var any = Object.keys(rows).length;
    function place(r, L) {
      var acc = 0, prevEnd = null, prev = null;
      list.forEach(function (e) {
        var start = fk(e.km) * L + acc, gap = view.orient === 'v' ? Math.max(r, 44 * r / row0) : r;   // แนวตั้ง: เผื่อที่ชื่อสถานีบรรทัดบน
        if (prev && any && start - prevEnd < gap && (e.plats || prev.plats || view.orient === 'v')) { acc += gap - (start - prevEnd); start = prevEnd + gap; }
        e.start = start; e.end = start + (e.n - 1) * r; acc += (e.n - 1) * r; prevEnd = e.end; prev = e;
      });
      return acc;
    }
    var L = tot, acc = 0, row0 = row;
    for (var k = 0; k < 8 && any; k++) { acc = place(row, L); L = tot - acc; if (L < tot * .3) { row = Math.max(8, row * .8); L = tot; } }
    if (!any) place(row, tot); else { L = Math.max(tot * .1, L); place(row, L); }
    LAY = { list: list, rows: rows, row: row, L: Math.max(1, L), any: any };
  }
  // ตำแหน่งบนแกนสถานี (px จากขอบ) ; plat = ชานชาลาที่ใช้ (ถ้าสถานีนั้นกางอยู่)
  function axOff(km, plat) {
    var Ls = LAY.list; if (!LAY.any || !Ls.length) return fk(km) * kmLen();
    if (km < Ls[0].km - 1e-6) return fk(km) * LAY.L;
    var last = Ls[Ls.length - 1];
    if (km > last.km + 1e-6) return last.end + (fk(km) - 1) * LAY.L;
    for (var i = 0; i < Ls.length; i++) {
      var e = Ls[i];
      if (Math.abs(e.km - km) < 1e-6) { var k = plat && e.plats ? e.plats.indexOf(plat) : -1; return e.start + (k >= 0 ? k : (e.n - 1) / 2) * LAY.row; }
      var nx = Ls[i + 1];
      if (nx && km > e.km && km < nx.km) return e.end + (km - e.km) / (nx.km - e.km) * (nx.start - e.end);
    }
    return fk(km) * kmLen();
  }
  function labelAt(x, y) { return labelHits.find(function (b) { return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }) || null; }
  function saveSplit() { try { localStorage.setItem(SPLIT_KEY, JSON.stringify(split)); } catch (e) { /* ข้าม */ } }
  function toggleSplit(code) { if (split[code]) delete split[code]; else split[code] = true; saveSplit(); draw(); }
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('pointerdown', outside, true); } }
  function outside(ev) { if (menuEl && !menuEl.contains(ev.target)) closeMenu(); }
  function splitMenu(btn) {
    if (menuEl) { closeMenu(); return; }
    menuEl = h('div', { class: 'menu-pop', role: 'menu', 'aria-label': 'แยกชานชาลา' });
    function fill() {
      menuEl.innerHTML = '';
      menuEl.appendChild(h('div', { class: 'grp', style: 'font-weight:600;color:var(--c-text)', text: 'แยกชานชาลา (เลือกได้หลายสถานี)' }));
      var sts = FALKO.data.stations.filter(function (s, i) { return i >= view.s0 && i <= view.s1 && platformsOf(s.code).length > 1; });
      function item(label, sub, checked, fn) {
        var b = h('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': checked == null ? null : String(!!checked) },
          [h('span', { class: 'tick', text: checked ? '✓' : '' }), h('span', { text: label }), sub ? h('span', { class: 'sc', text: sub }) : null]);
        b.addEventListener('click', function () { fn(); saveSplit(); draw(); fill(); });
        menuEl.appendChild(b);
      }
      item('แยกทุกสถานี', null, null, function () { sts.forEach(function (s) { split[s.code] = true; }); });
      item('ไม่แยก (รวมทุกชานชาลา)', null, null, function () { split = {}; });
      menuEl.appendChild(h('hr'));
      sts.forEach(function (s) {
        var pl = platformsOf(s.code);
        item(s.code, pl.map(function (p) { return p.replace(new RegExp('^' + s.code + '_'), ''); }).join(' / '), !!split[s.code], function () { if (split[s.code]) delete split[s.code]; else split[s.code] = true; });
      });
      menuEl.appendChild(h('div', { class: 'grp', text: 'หรือคลิกชื่อสถานีที่ขอบกราฟ' }));
    }
    fill();
    document.body.appendChild(menuEl);
    var r = btn.getBoundingClientRect();
    menuEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menuEl.offsetWidth - 8)) + 'px';
    menuEl.style.top = Math.min(r.bottom + 4, window.innerHeight - menuEl.offsetHeight - 8) + 'px';
    setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
    var f = menuEl.querySelector('button'); if (f) f.focus();
    menuEl.addEventListener('keydown', function (ev) {
      var bs = [].slice.call(menuEl.querySelectorAll('button')), k = bs.indexOf(document.activeElement);
      if (ev.key === 'Escape') { closeMenu(); btn.focus(); }
      if (ev.key === 'ArrowDown') { ev.preventDefault(); bs[(k + 1) % bs.length].focus(); }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); bs[(k - 1 + bs.length) % bs.length].focus(); }
    });
  }

  /* ---------- การแปลงพิกัด (รองรับทั้ง 2 แบบ) ---------- */
  function M() { return view.orient === 'v' ? { l: 58, r: 26, t: 44, b: 32 } : { l: 132, r: 56, t: 30, b: 16 }; }   // v: บรรทัดบนเผื่อชื่อชานชาลา
  function clampSpan(s) { return Math.min(22 * 3600, Math.max(900, s)); }
  function height() { var g = D.$('graphic'); return Math.max(view.orient === 'v' ? 440 : 380, (g ? g.clientHeight : 600) - 190); }
  function plotW() { var m = M(); return wrap.clientWidth - m.l - m.r; }
  function plotH() { var m = M(); return height() - m.t - m.b; }
  function timeLen() { return view.orient === 'v' ? plotH() : plotW(); }
  function kmLen() { return view.orient === 'v' ? plotW() : plotH(); }
  function k0() { return FALKO.data.stations[view.s0].km; }
  function k1() { return FALKO.data.stations[view.s1].km; }
  function fk(km) { return (km - k0()) / Math.max(0.01, k1() - k0()); }
  function ft(t) { return (t - view.t0) / (view.t1 - view.t0); }
  function pos(km, t, plat) {
    var m = M(), a = axOff(km, plat);
    return view.orient === 'v' ? [m.l + a, m.t + ft(t) * plotH()] : [m.l + ft(t) * plotW(), m.t + a];
  }
  function tAt(x, y) { var m = M(); return view.t0 + (view.orient === 'v' ? (y - m.t) / plotH() : (x - m.l) / plotW()) * (view.t1 - view.t0); }
  function kmOf(code) { var s = FALKO.data.stationByCode(code); return s ? s.km : FALKO.data.depots[code].km; }

  // [km, เวลา, ชานชาลา] ; ชานชาลาใช้เฉพาะสถานีที่กางแยกชานชาลาอยู่
  function rawPoints(stops, run) {
    var pts = [];
    stops.forEach(function (s, i) {
      var km = s.km != null ? s.km : kmOf(s.st);   // s.km = จุดกลับหัวหน้า depot (node 318) ของเที่ยวเข้า/ออก depot ฝั่ง SVB
      var pl = run && s.km == null && LAY.rows[s.st] ? stopPlat(run, s, i) : null;
      if (s.arr != null) pts.push([km, s.arr, pl]);
      if (s.dep != null && s.dep !== s.arr) pts.push([km, s.dep, pl]);
    });
    return pts;
  }

  function render(result, state) { R = result; st = state; if (!D.$('view-tdd').hidden) draw(); }

  function draw() {
    if (!wrap || !wrap.clientWidth) return;
    renderBar();
    var Wd = wrap.clientWidth, H = height(), dpr = window.devicePixelRatio || 1, m = M();
    canvas.width = Wd * dpr; canvas.height = H * dpr; canvas.style.height = H + 'px';
    var g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, H);
    segs = []; labelHits = [];
    buildLayout();
    var cGrid = D.cssVar('--c-axis'), cText = D.cssVar('--c-text-2'), cMuted = D.cssVar('--c-text-muted'), font = D.cssVar('--font-ui');
    var vert = view.orient === 'v';

    g.strokeStyle = cText; g.lineWidth = 1; g.strokeRect(m.l + .5, m.t + .5, plotW(), plotH());
    g.setLineDash([3, 3]); g.strokeStyle = cGrid; g.font = '12px ' + font;
    // เส้นสถานี (สถานีที่มีการกลับหัว: แสดงชานชาลาหลักที่ใช้ เช่น "SVB · SVB_CITY_WB")
    var mainPlat = {}, lastLabY = null;
    (R && R.ops && R.ops.turnarounds || []).forEach(function (x) { if (!x.alt) mainPlat[x.code] = x.plat; });
    var cAcc = D.cssVar('--c-accent');
    function shortPlat(code, p, tight) { var s = p.replace(new RegExp('^' + code + '_'), ''); return tight ? s.replace(/^CITY_/, '').replace(/^EXPRESS_/, 'X') : s; }
    FALKO.data.stations.forEach(function (s, i) {
      if (i < view.s0 || i > view.s1) return;
      var p = pos(s.km, view.t0), ex = LAY.rows[s.code], canSplit = platformsOf(s.code).length > 1;
      var chev = canSplit ? (ex ? '▾ ' : '▸ ') : '';
      g.fillStyle = cText; g.beginPath();
      if (ex) {   // สถานีที่กางแยกชานชาลา: เส้นต่อชานชาลา + ป้ายชื่อชานชาลา
        var a0 = pos(s.km, view.t0, ex.plats[0]), a1 = pos(s.km, view.t0, ex.plats[ex.n - 1]);
        g.save(); g.setLineDash([]); g.fillStyle = cAcc; g.globalAlpha = .06;
        if (vert) g.fillRect(a0[0] - LAY.row / 2, m.t, a1[0] - a0[0] + LAY.row, plotH()); else g.fillRect(m.l, a0[1] - LAY.row / 2, plotW(), a1[1] - a0[1] + LAY.row);
        g.restore();
        ex.plats.forEach(function (pl) {
          var q = pos(s.km, view.t0, pl); g.beginPath(); g.strokeStyle = cGrid;
          g.fillStyle = mainPlat[s.code] === pl ? cText : cMuted; g.font = '10px ' + font;
          if (vert) { var xq = Math.round(q[0]) + .5; g.moveTo(xq, m.t); g.lineTo(xq, m.t + plotH()); g.stroke(); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(shortPlat(s.code, pl, true), xq, m.t - 4); }
          else { var yq = Math.round(q[1]) + .5; g.moveTo(m.l, yq); g.lineTo(m.l + plotW(), yq); g.stroke(); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(shortPlat(s.code, pl), m.l - 6, yq); }
        });
        g.font = '12px ' + font; g.fillStyle = cText;
        if (vert) {
          var xc = (a0[0] + a1[0]) / 2; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(chev + s.code, xc, m.t - 20);
          labelHits.push({ code: s.code, x0: a0[0] - LAY.row / 2, x1: a1[0] + LAY.row / 2, y0: 0, y1: m.t - 2 });
        } else {
          g.font = '10px ' + font; var pw2 = Math.max.apply(null, ex.plats.map(function (pl) { return g.measureText(shortPlat(s.code, pl)).width; })) + 12; g.font = '12px ' + font;
          var yc = (a0[1] + a1[1]) / 2; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(chev + s.code, m.l - 6 - pw2, yc);
          labelHits.push({ code: s.code, x0: 0, x1: m.l - 2, y0: a0[1] - LAY.row / 2, y1: a1[1] + LAY.row / 2 });
          lastLabY = a1[1];
        }
        return;
      }
      if (vert && LAY.any) {   // มีสถานีที่กางอยู่: ชื่อสถานีอยู่บรรทัดบนเหมือนกัน บรรทัดล่างเป็นชานชาลา
        var xv = Math.round(p[0]) + .5; g.moveTo(xv, m.t); g.lineTo(xv, m.t + plotH()); g.stroke(); g.textBaseline = 'bottom';
        var al = i === view.s0 ? 'left' : i === view.s1 ? 'right' : 'center', ox = i === view.s0 ? -4 : i === view.s1 ? 4 : 0;
        g.textAlign = al; g.fillText(chev + s.code, xv + ox, m.t - 20);
        if (canSplit) labelHits.push({ code: s.code, x0: xv - 22, x1: xv + 22, y0: 0, y1: m.t - 2 });
        if (mainPlat[s.code]) { g.fillStyle = cMuted; g.font = '10px ' + font; g.fillText(shortPlat(s.code, mainPlat[s.code], true), xv + ox, m.t - 4); g.font = '12px ' + font; }
      }
      else if (vert) {
        var x = Math.round(p[0]) + .5; g.moveTo(x, m.t); g.lineTo(x, m.t + plotH()); g.stroke(); g.textBaseline = 'bottom';
        g.textAlign = 'center'; g.fillText(chev + s.code, x, m.t - 6);
        if (canSplit) labelHits.push({ code: s.code, x0: x - 22, x1: x + 22, y0: m.t - 20, y1: m.t - 2 });
        if (mainPlat[s.code]) {   // ชานชาลาหลักที่ใช้กลับหัว: บรรทัดบน (สถานีปลายชิดขอบจัดชิดด้านใน)
          g.fillStyle = cMuted; g.font = '10px ' + font; g.textAlign = i === view.s0 ? 'left' : i === view.s1 ? 'right' : 'center';
          g.fillText('ชานชาลา ' + mainPlat[s.code], i === view.s0 ? x - 4 : i === view.s1 ? x + 4 : x, m.t - 20); g.font = '12px ' + font;
        }
      }
      else {
        var y = Math.round(p[1]) + .5, term = i === view.s0 || i === view.s1;
        g.moveTo(m.l, y); g.lineTo(m.l + plotW(), y); g.stroke(); g.textAlign = 'right'; g.textBaseline = 'middle';
        // ป้ายสถานีชิดกันเกิน (เช่น PTH/RPR ห่าง 4 px) ข้ามสถานีกลาง ; ปลายทางแสดงชานชาลาที่ใช้กลับหัวต่อท้าย
        if (term || lastLabY == null || Math.abs(y - lastLabY) >= 13) {
          if (!term && i + 1 === view.s1 && Math.abs(pos(FALKO.data.stations[view.s1].km, view.t0)[1] - y) < 13) return;
          var pw = 0;
          if (mainPlat[s.code]) { g.font = '10px ' + font; pw = g.measureText(mainPlat[s.code]).width + 6; g.font = '12px ' + font; }
          g.fillText(chev + s.code, m.l - 8 - pw, y);
          if (canSplit) labelHits.push({ code: s.code, x0: 0, x1: m.l - 2, y0: y - 7, y1: y + 7 });
          if (mainPlat[s.code]) { g.fillStyle = cMuted; g.font = '10px ' + font; g.fillText(mainPlat[s.code], m.l - 8, y); g.font = '12px ' + font; }
          lastLabY = y;
        }
      }
    });
    // แกนระยะทาง km
    g.fillStyle = cMuted;
    var kmStep = (k1() - k0()) > 12 ? 5 : (k1() - k0()) > 4 ? 2 : 1;
    for (var km = Math.ceil(k0() / kmStep) * kmStep; km <= k1() + 1e-6; km += kmStep) {
      var q = pos(km, view.t1);
      if (vert) { g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(km + ' km', q[0], m.t + plotH() + 6); }
      else { g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(km + ' km', m.l + plotW() + 6, q[1]); }
    }
    // แกนเวลา
    var span = view.t1 - view.t0, pxPerSec = timeLen() / span;
    var step = [300, 600, 900, 1800, 3600, 7200].find(function (x) { return x * pxPerSec >= (vert ? 26 : 52); }) || 7200;
    g.fillStyle = cText;
    for (var t = Math.ceil(view.t0 / step) * step; t <= view.t1; t += step) {
      var r = pos(k0(), t), lab = T.fmt(t, false).replace(/^0/, '');
      g.beginPath();
      if (vert) { var yy = Math.round(r[1]) + .5; g.moveTo(m.l, yy); g.lineTo(m.l + plotW(), yy); g.stroke(); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(lab, m.l - 6, yy); }
      else { var xx = Math.round(r[0]) + .5; g.moveTo(xx, m.t); g.lineTo(xx, m.t + plotH()); g.stroke(); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(lab, xx, m.t - 6); }
    }
    g.setLineDash([]);

    if (!R || !R.sched) { g.textAlign = 'center'; g.fillStyle = cMuted; g.fillText('ยังไม่มีตาราง: Construction > Generate operative Timetable (F5)', Wd / 2, H / 2); legend.innerHTML = ''; return; }

    g.save(); g.beginPath(); g.rect(m.l, m.t, plotW(), plotH()); g.clip();
    var simOn = st && st.simulated && R.sim;
    R.sched.allRuns.forEach(function (run) {
      if (run.arr < view.t0 - 900 || run.dep > view.t1 + 900) return;
      var depot = run.type !== 'SERVICE';
      if (depot && !view.depot) return;
      var a = simOn ? R.sim.actual[run.trainId] : null, delayed = a && (a.delayEnd > 1 || a.delayStart > 1);
      var vs = D.runStyle(run, R.model);   // Line ที่กำหนดสี (LINEDEF COLOR) ใช้สีของ Line
      var pts = rawPoints(run.stops, run).map(function (p) { return pos(p[0], p[1], p[2]); });
      var sel = run.ref && FALKO.ui.lineEdit && FALKO.ui.lineEdit.highlight() === run.ref;
      if (sel) {   // เส้นที่เลือก/กำลังเชื่อม: ขอบหนาเน้น
        var sp = rawPoints(run.stops, run).map(function (p) { return pos(p[0], p[1], p[2]); });
        g.save(); g.strokeStyle = D.cssVar('--c-accent'); g.globalAlpha = .35; g.lineWidth = 9; g.setLineDash([]); g.lineCap = 'round';
        g.beginPath(); sp.forEach(function (p, i) { if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); }); g.stroke(); g.restore();
      }
      g.lineWidth = depot ? 1 : delayed ? 1 : 1.8;
      g.strokeStyle = depot ? D.cssVar('--c-depot-run') : vs.color;
      g.globalAlpha = delayed ? .45 : 1; g.setLineDash(depot ? [4, 3] : vs.dash);
      g.beginPath();
      pts.forEach(function (p, i) { if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); if (i > 0) segs.push({ x1: pts[i - 1][0], y1: pts[i - 1][1], x2: p[0], y2: p[1], run: run }); });
      g.stroke(); g.globalAlpha = 1;
      if (delayed) {
        g.strokeStyle = D.cssVar('--c-actual'); g.lineWidth = 2; g.setLineDash([]);
        var ap = rawPoints(a.stops, run).map(function (p) { return pos(p[0], p[1], p[2]); });
        g.beginPath(); ap.forEach(function (p, i) { if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); }); g.stroke();
      }
      if (view.labels && !depot && span <= 2.5 * 3600 && run.stops[0].dep >= view.t0) {
        g.setLineDash([]); g.fillStyle = cText; g.font = '10px ' + D.cssVar('--font-mono');
        g.textAlign = 'left'; g.textBaseline = 'bottom';
        g.fillText(run.trainId, pts[0][0] + 3, pts[0][1] - 2);
      }
    });
    g.setLineDash([]);
    // การกลับหัว/รอที่ปลายทาง: ต่อเส้นขาไปกับขากลับของรถคันเดียวกัน + บอกชานชาลา (operational.turnarounds)
    var cWarn = D.cssVar('--c-warn') || '#b45309';
    (R.ops && R.ops.turnarounds || []).forEach(function (x) {
      if (x.to < view.t0 || x.from > view.t1 || !FALKO.data.stationByCode(x.code)) return;
      var km = kmOf(x.code), p1 = pos(km, x.from, x.plat), p2 = pos(km, x.to, x.plat), vs = D.vehicleStyle(x.veh - 10);
      g.strokeStyle = vs.color; g.lineWidth = 3; g.setLineDash([]); g.globalAlpha = .9;
      g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); g.globalAlpha = 1;
      segs.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], turn: x });
      var len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      // ป้ายบนกราฟเฉพาะชานชาลาสำรอง (ชานชาลาหลักแสดงที่หัวสถานี) ; ชี้ที่เส้นดูชานชาลาได้ทุกเส้น
      if (view.labels && x.alt && len >= 10 && span <= 4 * 3600) {
        g.font = '10px ' + D.cssVar('--font-mono'); g.fillStyle = x.alt ? cWarn : cText;
        var lab = x.plat.replace(/^(PTH|SVB|MAS)_/, '$1 ');
        if (vert) { g.textAlign = km > (k0() + k1()) / 2 ? 'right' : 'left'; g.textBaseline = 'middle'; g.fillText(lab, p1[0] + (g.textAlign === 'right' ? -5 : 5), (p1[1] + p2[1]) / 2); }
        else { g.textAlign = 'center'; g.textBaseline = km > (k0() + k1()) / 2 ? 'bottom' : 'top'; g.fillText(lab, (p1[0] + p2[0]) / 2, p1[1] + (g.textBaseline === 'bottom' ? -4 : 4)); }
      }
    });
    (R.ops ? R.ops.conflicts : []).forEach(function (c) {
      if (c.time < view.t0 || c.time > view.t1 || !FALKO.data.stationByCode(c.station)) return;
      var p = pos(kmOf(c.station), c.time);
      g.strokeStyle = D.cssVar('--c-crit'); g.lineWidth = 2; g.beginPath(); g.arc(p[0], p[1], 8, 0, Math.PI * 2); g.stroke();
    });
    g.restore();
    drawLegend(simOn);
  }

  function drawLegend(simOn) {
    legend.innerHTML = '';
    R.sched.vehicles.forEach(function (v) { var s = D.vehicleStyle(v.idx); legend.appendChild(h('span', {}, [h('i', { class: s.dash.length ? 'dash' : '', style: 'border-color:' + s.color }), 'Train ' + v.name])); });
    // Line ที่กำหนดสีเอง
    var usedL = {};
    R.model.trips.forEach(function (t) { var c = D.lineColor(R.model, t.line); if (c && !usedL[t.line]) { usedL[t.line] = 1; legend.appendChild(h('span', {}, [h('i', { style: 'border-color:' + c }), 'Line ' + t.line])); } });
    legend.appendChild(h('span', {}, [h('i', { style: 'border-color:' + D.cssVar('--c-text-2') + ';border-top-width:3px' }), 'กลับหัว/รอที่ปลายทาง (ป้าย = ชานชาลา, สีส้ม = ชานชาลาสำรอง)']));
    if (view.depot) legend.appendChild(h('span', {}, [h('i', { class: 'dash', style: 'border-color:' + D.cssVar('--c-depot-run') }), 'Pull-Out / Pull-In']));
    if (simOn) legend.appendChild(h('span', {}, [h('i', { style: 'border-color:' + D.cssVar('--c-actual') }), 'Simulated (ล่าช้า)']));
  }

  function distSeg(px, py, s) {
    var dx = s.x2 - s.x1, dy = s.y2 - s.y1, L = dx * dx + dy * dy;
    var t = L ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / L)) : 0;
    return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
  }
  function hover(x, y) {
    var best = null, bd = 10;
    segs.forEach(function (s) { var d = distSeg(x, y, s); if (d < bd) { bd = d; best = s; } });
    if (!best) { tip.hidden = true; return; }
    if (best.turn) {
      var x0 = best.turn;
      tip.innerHTML = '<b>Train ' + x0.veh + '</b> กลับหัว/รอที่ ' + x0.code + '<br>ชานชาลา <b class="mono">' + x0.plat + '</b>' + (x0.alt ? ' (ชานชาลาสำรอง: ชานชาลาหลักมีรถจอดอยู่)' : '') +
        '<br>ถึง ' + T.fmt(x0.from) + ' (' + x0.prevId + ') &rarr; ออก ' + T.fmt(x0.to) + ' (' + x0.nextId + ')<br>รอ ' + T.fmtDur(x0.to - x0.from);
      placeTip(x, y); return;
    }
    var r = best.run, a = R.sim && R.sim.actual[r.trainId];
    var type = { SERVICE: 'Regular Trip', PULL_OUT: 'Pull-Out Trip', PULL_IN: 'Pull-In Trip' }[r.type];
    tip.innerHTML = '<b class="mono">' + r.trainId + '</b> &nbsp;Train ' + (10 + r.vehicle) + '<br>' + type + ' · ' + D.esc(r.trip) + ' · ' + r.dir +
      '<br>' + r.origin + ' ' + T.fmt(r.dep) + ' &rarr; ' + r.dest + ' ' + T.fmt(r.arr) + platLine(r) +
      (st && st.simulated && a && a.delayEnd > 1 ? '<br>Simulated: ล่าช้า ' + T.fmtDur(a.delayEnd) : '') +
      (r.edits && r.edits.length ? '<br>แก้ไขแล้ว: <span class="mono">' + r.edits.map(D.esc).join(' ; ') + '</span>' : '') +
      (r.strategy && r.strategy.length ? '<br>กลยุทธ์: <span class="mono">' + r.strategy.map(D.esc).join(' ; ') + '</span>' : '') +
      '<br>เวลาที่ชี้ ' + T.fmt(tAt(x, y)) + (r.type === 'SERVICE' ? '<br><span class="muted">คลิกที่เส้น = เมนูแก้ไขเส้น</span>' : '');
    placeTip(x, y);
  }
  /* ชานชาลาต้น/ปลายทางของเที่ยว (Service ตาม Line รวม LINEDEF VIA ; ปลายทางใช้ชานชาลาที่จัดให้กลับหัว) */
  function platLine(r) {
    var TP = FALKO.core.topology; if (!TP || !FALKO.data.topology) return '';
    var tu = (R.ops && R.ops.turnarounds) || [];
    function plat(code, end) {
      if (code === R.model.depot.code) return 'depot';
      var t = tu.find(function (x) { return end ? x.prevId === r.trainId : x.nextId === r.trainId; });
      if (t) return t.plat;
      return r.type === 'SERVICE' ? TP.stationPlatform(R.model, r.line, r.dir, code, false) : TP.platformName(code, r.dir, 'city');
    }
    return '<br>ชานชาลา: <span class="mono">' + plat(r.origin, false) + '</span> &rarr; <span class="mono">' + plat(r.dest, true) + '</span>';
  }
  function placeTip(x, y) {
    tip.hidden = false;
    var tx = x + 14, ty = y + 14;
    if (tx + 230 > wrap.clientWidth) tx = x - 240;
    if (ty + 120 > height()) ty = y - 130;
    tip.style.left = tx + 'px'; tip.style.top = ty + 'px';
  }

  /* ---- คำสั่งจากเมนู View / คีย์ลัด ---- */
  function pushHist() { history.push({ t0: view.t0, t1: view.t1 }); if (history.length > 10) history.shift(); }
  function zoomIn() { pushHist(); var c = (view.t0 + view.t1) / 2, s = clampSpan((view.t1 - view.t0) / 2); view.t0 = c - s / 2; view.t1 = c + s / 2; draw(); }
  function unzoom() { var p = history.pop(); if (p) { view.t0 = p.t0; view.t1 = p.t1; } else { var c = (view.t0 + view.t1) / 2, s = clampSpan((view.t1 - view.t0) * 2); view.t0 = c - s / 2; view.t1 = c + s / 2; } draw(); }
  function full() {
    pushHist(); view.s0 = 0; view.s1 = FALKO.data.stations.length - 1;
    if (R && R.sched && R.sched.allRuns.length) {
      view.t0 = Math.floor(Math.min.apply(null, R.sched.allRuns.map(function (r) { return r.dep; })) / 1800) * 1800;
      view.t1 = Math.ceil(Math.max.apply(null, R.sched.allRuns.map(function (r) { return r.arr; })) / 1800) * 1800;
    } else { view.t0 = 4 * 3600; view.t1 = 25 * 3600; }
    draw();
  }
  function page(dir) { var s = view.t1 - view.t0; view.t0 += dir * s * .9; view.t1 += dir * s * .9; draw(); }
  function setRange(t0, t1) { pushHist(); view.t0 = t0; view.t1 = t1; draw(); }
  function setOrient(o) { view.orient = o; try { localStorage.setItem(ORIENT_KEY, o); } catch (e) { /* ข้าม */ } draw(); if (app) app.refresh(); }
  function swapAxes() { setOrient(view.orient === 'v' ? 'h' : 'v'); }

  function axisDialog() {
    var sts = FALKO.data.stations, o = view.orient, s0 = view.s0, s1 = view.s1;
    var t0I = h('input', { class: 'input', value: T.fmt(view.t0, false) }), t1I = h('input', { class: 'input', value: T.fmt(view.t1, false) });
    var depC = h('input', { type: 'checkbox' }); depC.checked = view.depot;
    var labC = h('input', { type: 'checkbox' }); labC.checked = view.labels;
    var opts = sts.map(function (s, i) { return { value: i, label: s.code }; });
    function row(l, c, help) { return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: l }), h('div', { class: 'field' }, [c, help ? h('div', { class: 'help', text: help }) : null])]); }
    var err = h('div');
    FALKO.ui.dialog.open({ title: 'Input: Parameter for Time Distance Diagram', width: '720px', body: h('div', { style: 'display:grid;gap:12px' }, [
      row('การวางแกน', D.segmented([{ value: 'v', label: 'เวลาแนวตั้ง / สถานีแนวนอน (FALKO)' }, { value: 'h', label: 'เวลาแนวนอน / สถานีแนวตั้ง' }], o, function (v) { o = v; }, 'แกน')),
      row('เวลาเริ่ม [h:m]', t0I), row('เวลาสิ้นสุด [h:m]', t1I, 'เกิน 24:00 ได้ เช่น 25:00'),
      row('สถานีเริ่ม (Path)', D.segmented(opts, s0, function (v) { s0 = v; }, 'สถานีเริ่ม')),
      row('สถานีสุดท้าย (Path)', D.segmented(opts, s1, function (v) { s1 = v; }, 'สถานีสุดท้าย')),
      row('แสดง', h('div', { style: 'display:grid;gap:6px' }, [h('label', { class: 'check' }, [depC, 'เที่ยว Pull-Out / Pull-In']), h('label', { class: 'check' }, [labC, 'เลขขบวน (ตอนซูมไม่เกิน 2.5 ชม.)'])])),
      err
    ]), buttons: [{ label: 'OK', primary: true, action: function () {
      var a = T.parseClock(t0I.value), b = T.parseClock(t1I.value);
      err.innerHTML = '';
      if (isNaN(a) || isNaN(b) || b - a < 900) { err.appendChild(D.msgItem('error', 'เวลาไม่ถูกต้อง หรือช่วงสั้นกว่า 15 นาที')); return false; }
      if (s1 <= s0) { err.appendChild(D.msgItem('error', 'สถานีสุดท้ายต้องอยู่หลังสถานีเริ่ม')); return false; }
      pushHist(); view.t0 = a; view.t1 = b; view.s0 = s0; view.s1 = s1; view.depot = depC.checked; view.labels = labC.checked;
      setOrient(o);
    } }, { label: 'Cancel' }] });
  }

  function head(R, state) {
    var sts = FALKO.data.stations;
    return '<b>View:</b> Time Distance Diagram &nbsp; <b>Paths:</b> ' + sts[view.s0].code + '-' + sts[view.s1].code + ' &nbsp; <b>Type of Timetable:</b> ' + (state.simulated ? 'Simulated' : 'Operative') +
      ' &nbsp; <b>Project:</b> SARL &nbsp; <b>Scenario:</b> ' + D.esc(R && R.model ? R.model.plan : '<undefined>') +
      '<br><b>Units:</b> ' + (view.orient === 'v' ? 'left [h:m] &nbsp; top [Station] &nbsp; bottom [Distances km]' : 'top [h:m] &nbsp; left [Station] &nbsp; right [Distances km]');
  }

  return { ids: ['tdd'], mount: mount, render: render, show: draw, head: head, zoomIn: zoomIn, unzoom: unzoom, full: full, page: page, setRange: setRange,
           swapAxes: swapAxes, axisDialog: axisDialog, getOrient: function () { return view.orient; } };
})();
