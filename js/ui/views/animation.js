/*
 * ui/views/animation.js  Window > Animation  (ภาพ animation.gif ในคู่มือ FALKO)
 * ------------------------------------------------------------
 * ขบวนรถ (รูปลูกศร หัวชี้ทิศที่วิ่ง) เคลื่อนบน "แผนผังรางจริง" (ARL_Mainline.geo)
 * ผ่านชานชาลา ประแจ และทางเข้า depot ตามเส้นทางจริงของแต่ละเที่ยว
 * ปุ่มควบคุมบน toolbar เหมือน FALKO:  |<<  <  ||/>  >>  X   Time: 7:46:34
 *   |<< ย้อน 15 นาที, < ย้อน 1 นาที, ||/> หยุด/เล่น, >> เปลี่ยนความเร็ว, X กลับขบวนแรก
 * ก่อน Simulation > Start ใช้เวลาตามตาราง (Operative), หลังเริ่มใช้เวลาจำลอง (Simulated)
 * ล้อเมาส์ = ซูม, ลาก = เลื่อน (เหมือน View > Zoom Window)
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.animation = (function () {
  var D = FALKO.ui.dom, T = FALKO.core.time, TP = FALKO.core.topology, h = D.h;
  var host, sc, slider, listEl, clockEl, speedEl, playBtn, app, R = null, st = null;
  var a = { t: 7 * 3600, playing: false, speed: 60, last: 0, lastList: 0 };
  var SPEEDS = [10, 60, 300, 900];

  function mount(el, appApi) {
    app = appApi;
    host = h('div', { class: 'topo-host' });
    slider = h('input', { type: 'range', min: 4 * 3600, max: 25.5 * 3600, step: 10, value: a.t, 'aria-label': 'เวลาของภาพเคลื่อนไหว', style: 'width:100%' });
    slider.addEventListener('input', function () { a.t = +slider.value; draw(); });
    listEl = h('div', { style: 'padding:0 16px 16px' });
    el.appendChild(host);
    el.appendChild(h('div', { style: 'padding:8px 16px' }, [slider]));
    el.appendChild(listEl);

    var slot = FALKO.ui.toolbar.getAnimSlot();
    function tb(icon, tip, fn) { var b = h('button', { class: 'tool', type: 'button', 'aria-label': tip, title: tip }, [D.icon(icon)]); b.addEventListener('click', fn); return b; }
    playBtn = tb('play', 'Play / Pause', toggle);
    clockEl = h('span', { class: 'clock', 'aria-live': 'off' }, ['Time: 7:00:00']);
    speedEl = h('span', { class: 'speed', text: 'x60' });
    slot.appendChild(h('div', { class: 'grp', role: 'group', 'aria-label': 'ควบคุม Animation' }, [
      tb('rew', 'ย้อน 15 นาที', function () { setTime(a.t - 900); }),
      tb('back', 'ย้อน 1 นาที', function () { setTime(a.t - 60); }),
      playBtn,
      tb('fwd', 'เปลี่ยนความเร็ว', function () { a.speed = SPEEDS[(SPEEDS.indexOf(a.speed) + 1) % SPEEDS.length]; speedEl.textContent = 'x' + a.speed; }),
      tb('stop', 'หยุดและกลับไปขบวนแรก', function () { pause(); setTime(firstTime()); })
    ]));
    slot.appendChild(clockEl); slot.appendChild(speedEl);
  }

  function ensureScene() { if (!sc) { sc = FALKO.ui.topoDraw.create(host, { height: 330, label: 'ตำแหน่งขบวนรถบนแผนผังรางจริง ณ เวลาที่แสดง รายชื่อรถอยู่ในตารางด้านล่าง' }); sc.onZoom = function () { bgRoutes(); draw(); }; } return sc; }
  /* เส้นทางของทุก Line (จางๆ ใต้ขบวนรถ) ตามที่กำหนด/ลากไว้ สีเดียวกับหน้า Track Topology + Timetable */
  function bgRoutes() {
    if (!sc) return;
    var L = sc.layers.routes; while (L.firstChild) L.removeChild(L.firstChild);
    if (!R || !R.model) return;
    var kE = 0, kW = 0;
    R.model.trips.forEach(function (t, i) {
      if (t.active === false) return;
      var col = D.lineColor(R.model, t.line) || D.vehicleStyle(i + 1).color;
      ['EB', 'WB'].forEach(function (dir) {
        if (t.dir !== 'BOTH' && t.dir !== dir) return;
        var r = TP.lineRoute(t.line, dir, R.model); if (!r) return;
        var off = dir === 'EB' ? -(7 + (kE++) * 4) : (7 + (kW++) * 4);
        var pl = sc.s('polyline', { points: FALKO.ui.topoDraw.points(sc, r.nodes, off), fill: 'none', stroke: col, 'stroke-width': 2.2, opacity: .5, 'stroke-linejoin': 'round' }, L);
        sc.s('title', {}, pl, 'Line ' + t.line + ' ' + dir + ' (Trip ' + t.name + ')');
      });
    });
  }
  function firstTime() { return R && R.sched && R.sched.allRuns.length ? Math.floor(R.sched.allRuns[0].dep / 60) * 60 : 4 * 3600; }
  function setPlayIcon() { playBtn.innerHTML = ''; playBtn.appendChild(D.icon(a.playing ? 'pause' : 'play')); }
  function toggle() { if (a.playing) pause(); else play(); }
  function play() { if (a.playing) return; a.playing = true; setPlayIcon(); a.last = performance.now(); requestAnimationFrame(tick); }
  function pause() { a.playing = false; setPlayIcon(); }
  function tick(now) {
    if (!a.playing) return;
    a.t += (now - a.last) / 1000 * a.speed; a.last = now;
    if (a.t > +slider.max) a.t = +slider.min;
    slider.value = a.t;
    if (!D.$('view-anim').hidden) draw(); else clockEl.textContent = 'Time: ' + T.fmt(a.t).replace(/^0/, '');
    requestAnimationFrame(tick);
  }
  function setTime(t) { a.t = Math.max(+slider.min, Math.min(+slider.max, t)); slider.value = a.t; draw(); }

  /* ชานชาลาของจุดจอด (สถานีหรือ depot) ตามทิศและชนิดราง */
  /* lineId (ถ้ามี) = ใช้ชานชาลาจากเส้นทางที่ลากเอง (LINEDEF VIA) */
  function platOf(code, dir, nodeType, lineId) {
    if (code === 'DP1') return 'DP1_' + dir;
    if (lineId) return TP.stationPlatform(R.model, lineId, dir, code, nodeType === 'main');
    return TP.platformName(code, dir, nodeType);
  }
  function stopsFor(run) { return st && st.simulated && R.sim && R.sim.actual[run.trainId] ? R.sim.actual[run.trainId].stops : run.stops; }

  /* ตำแหน่งบนแผนผัง (พิกัด SVG) ของเที่ยว ณ เวลา t : {x,y,ang,at,next} | null */
  function locate(run, t) {
    var stops = stopsFor(run);
    if (t < stops[0].dep || t > stops[stops.length - 1].arr) return null;
    var svc = run.type === 'SERVICE', nt = svc ? FALKO.core.expand.lineDef(run.line, R.model).nodeType : 'city', ln = svc ? run.line : null;
    // เที่ยว depot: สถานีต้น/ปลายทางใช้ชานชาลาเดียวกับเที่ยว Service ที่ต่อกัน (ไม่กระโดดไปอีกราง)
    var adj = svc ? null : adjService.get(run);
    function pf(s0, typ) {
      if (s0.plat) return s0.plat;   // ชานชาลาที่กำหนดในเที่ยว depot (กลับหัวที่ PTH)
      if (adj && s0.st === adj.code) return TP.stationPlatform(R.model, adj.line, adj.dir, s0.st, false);
      return platOf(s0.st, run.dir, typ, ln);
    }
    for (var i = 0; i < stops.length; i++) {
      var s = stops[i], n = stops[i + 1];
      if (s.arr != null && s.dep != null && t >= s.arr && t <= s.dep) return s.node != null ? atNode(s.node, s, n) : atPlatform(pf(s, nt), run.dir, s.st);
      if (n && s.dep != null && t >= s.dep && t <= n.arr) {
        var pa = pf(s, s.pass ? 'main' : nt), pb = pf(n, n.pass ? 'main' : nt);
        // Service ของ Line ที่ลากเอง -> วิ่งตามเส้นที่ลากจริง (ผ่านประแจ/ทางข้ามตามที่ลาก)
        // stop ที่เป็น node (จุดกลับหัวหน้า depot = 318) -> เส้นทางสั้นสุดถึง/จาก node นั้น (กลับหัวที่ node ได้)
        var leg = s.node != null || n.node != null ? nodeLeg(s.node != null ? s.node : midOf(pa), n.node != null ? n.node : midOf(pb))
          : ln && s.st !== 'DP1' && n.st !== 'DP1' ? TP.lineLeg(R.model, ln, run.dir, s.st, n.st, s.pass, n.pass)
          : (pa && pb ? TP.routeThrough([pa, pb]) : null);
        var f = (t - s.dep) / Math.max(1, n.arr - s.dep);
        if (!leg) return atPlatform(pa || pb, run.dir, s.st);
        var p = TP.pointAlong(leg.nodes, f), q = TP.pointAlong(leg.nodes, Math.min(1, f + 0.01));
        var x = sc.X(p.x), y = sc.Y(p.y), x2 = sc.X(q.x), y2 = sc.Y(q.y);
        var ang = Math.hypot(x2 - x, y2 - y) > 0.01 ? Math.atan2(y2 - y, x2 - x) : (run.dir === 'EB' ? 0 : Math.PI);
        return { x: x, y: y, ang: ang, next: n.rev ? 'จุดกลับหัวหน้า depot (node 318)' : n.st, depotLeg: !!(s.depot || n.depot) };
      }
    }
    var l = stops[stops.length - 1];
    return atPlatform(pf(l, nt), run.dir, l.st);
  }
  function midOf(pn) { var p = pn && sc.graph.plats[pn]; return p ? p.mid : null; }
  var nodeLegCache = {};
  function nodeLeg(a, b) {
    if (a == null || b == null) return null;
    var k = a + '>' + b;
    if (nodeLegCache[k] === undefined) nodeLegCache[k] = TP.shortest(a, b) || null;
    return nodeLegCache[k];
  }
  /* จอดที่ node (กลับหัว) : หันหน้าไปทาง stop ถัดไป */
  function atNode(nd, s, n) {
    var c = sc.P(nd), nx = n && n.node == null ? midOf(platOf(n.st, 'EB', 'city')) : null, ang = 0;
    if (nx != null) { var q = sc.P(nx); ang = q[0] >= c[0] ? 0 : Math.PI; }
    return { x: c[0], y: c[1], ang: ang, at: 'กลับหัวหน้า depot' };
  }
  /* เที่ยว depot -> Service ที่ต่อกัน { line, dir, code } (คำนวณใหม่ทุกครั้งที่ render) */
  var adjService = new Map();
  function buildAdj() {
    adjService = new Map();
    if (!R || !R.sched) return;
    R.sched.vehicles.forEach(function (v) {
      v.runs.forEach(function (r, i) {
        if (r.type === 'PULL_OUT') { var nx = v.runs.slice(i + 1).find(function (x) { return x.type === 'SERVICE'; }); if (nx) adjService.set(r, { line: nx.line, dir: nx.dir, code: nx.stops[0].st }); }
        if (r.type === 'PULL_IN') { var pv = v.runs.slice(0, i).reverse().find(function (x) { return x.type === 'SERVICE'; }); if (pv) adjService.set(r, { line: pv.line, dir: pv.dir, code: pv.stops[pv.stops.length - 1].st }); }
      });
    });
  }
  function atPlatform(pn, dir, code) {
    var p = pn && sc.graph.plats[pn]; if (!p) return null;
    var c = sc.P(p.mid);
    return { x: c[0], y: c[1], ang: dir === 'EB' ? 0 : Math.PI, at: code };
  }

  function render(result, state) { R = result; st = state; buildAdj(); if (!D.$('view-anim').hidden) { ensureScene().redraw(); bgRoutes(); draw(); } }

  function draw() {
    if (!host) return;
    ensureScene();
    clockEl.textContent = 'Time: ' + T.fmt(a.t).replace(/^0/, '');
    var L = sc.layers.trains; while (L.firstChild) L.removeChild(L.firstChild);
    if (!R || !R.sched) { listEl.innerHTML = ''; return; }
    var running = [], inDepot = 0, waitCount = {};
    R.sched.vehicles.forEach(function (v) {
      var found = null;
      for (var i = 0; i < v.runs.length; i++) {
        var run = v.runs[i], loc = locate(run, a.t);
        if (loc) { found = { run: run, loc: loc }; break; }
        var next = v.runs[i + 1], stp = stopsFor(run);
        if (next && a.t > stp[stp.length - 1].arr && a.t < stopsFor(next)[0].dep) {
          if (run.type === 'PULL_IN' && stp[stp.length - 1].depot) found = { depot: true };
          else {
            // รอที่ปลายทาง: ใช้ชานชาลาของเที่ยวถัดไป (ที่จะออก) ให้ตรงกับเส้นทางที่กำหนด
            var ns = stopsFor(next)[0], wp;
            if (ns.plat) wp = ns.plat;
            else if (next.type === 'SERVICE') wp = platOf(ns.st, next.dir, FALKO.core.expand.lineDef(next.line, R.model).nodeType, next.line);
            else if (run.type === 'SERVICE') wp = platOf(run.dest, run.dir, FALKO.core.expand.lineDef(run.line, R.model).nodeType, run.line);
            else wp = platOf(run.dest, run.dir, 'city');
            var wl = atPlatform(wp, next.dir, run.dest);
            found = { wait: run.dest, run: run, next: next, loc: wl };
          }
          break;
        }
      }
      if (!found || found.depot || !found.loc) { inDepot++; return; }
      running.push({ v: v, run: found.run, loc: found.loc, wait: found.wait, next: found.next });
    });
    var cCanvas = D.cssVar('--c-canvas'), cText = D.cssVar('--c-text');
    running.forEach(function (r) {
      var key = Math.round(r.loc.x) + ':' + Math.round(r.loc.y), k = waitCount[key] = (waitCount[key] || 0) + 1;
      var x = r.loc.x, y = r.loc.y + (k - 1) * 14;
      var late = r.run && st && st.simulated && R.sim && R.sim.actual[r.run.trainId] && R.sim.actual[r.run.trainId].delayEnd > 30;
      var g = sc.s('g', { transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + (r.loc.ang * 180 / Math.PI).toFixed(1) + ')' }, L);
      sc.s('title', {}, g, 'Train ' + r.v.name + ' ' + r.run.trainId);
      sc.s('path', { d: 'M-15 -5H8L15 0L8 5H-15Z', fill: (r.run && r.run.type === 'SERVICE' && D.lineColor(R.model, r.run.line)) || D.vehicleStyle(r.v.idx).color, stroke: late ? D.cssVar('--c-crit') : cCanvas, 'stroke-width': late ? 2.5 : 1.2 }, g);
      sc.s('text', { x: x, y: y - 9, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: cText }, L, r.v.name);
    });
    var dp = sc.graph.plats.DP1_EB;
    if (dp) { var c = sc.P(dp.mid); sc.s('text', { x: c[0], y: c[1] + 20, 'text-anchor': 'middle', 'font-size': 11, fill: cText }, L, 'ใน depot ' + inDepot); }
    // ตารางด้านล่างไม่ต้องวาดใหม่ทุกเฟรม
    var now = performance.now();
    if (!a.playing || now - a.lastList > 400) { a.lastList = now; renderList(running, inDepot); }
  }

  function renderList(running, inDepot) {
    var rows = running.map(function (r) {
      var where = r.wait ? 'กลับหัวที่ ' + r.wait + ' (ออก ' + T.fmt(stopsFor(r.next)[0].dep) + ' เป็น ' + r.next.trainId + ')'
        : (r.loc.at ? 'จอดที่ ' + r.loc.at : 'วิ่งไป ' + r.loc.next) + (r.run.type !== 'SERVICE' ? ' (' + (r.run.type === 'PULL_OUT' ? 'Pull-Out' : 'Pull-In') + ')' : '');
      var ac = R.sim && R.sim.actual[r.run.trainId], delay = st.simulated && ac && ac.delayEnd > 1 ? '+' + T.fmtDur(ac.delayEnd) : '';
      return h('tr', {}, [h('td', {}, [h('span', { class: 'swatch', style: 'background:' + D.vehicleStyle(r.v.idx).color }), 'Train ' + r.v.name]),
        h('td', { class: 'mono', text: r.run.trainId }), h('td', { class: 'left', text: where }), h('td', { class: delay ? 'late' : '', text: delay || '-' })]);
    });
    listEl.innerHTML = '';
    listEl.appendChild(h('p', { class: 'muted', style: 'font-size:12px;margin:0 0 6px', text: 'บนสายทาง ' + running.length + ' ขบวน, อยู่ใน depot ' + inDepot + ' ขบวน  (' + (st.simulated ? 'Simulated' : 'Operative timetable') + ')  ล้อเมาส์ = ซูม, ลาก = เลื่อน' }));
    if (!rows.length) return;
    listEl.appendChild(h('div', { class: 'table-wrap', style: 'max-height:260px' }, [h('table', { class: 'data' }, [
      h('thead', {}, [h('tr', {}, [h('th', { text: 'Train' }), h('th', { text: 'Train ID' }), h('th', { class: 'left', text: 'ตำแหน่ง' }), h('th', { text: 'Delay' })])]),
      h('tbody', {}, rows)])]));
  }

  function head(R, state) {
    return '<b>View:</b> Animation &nbsp; <b>Type of Timetable:</b> ' + (state.simulated ? 'Simulated' : 'Operative') +
      ' &nbsp; <b>Project:</b> SARL &nbsp; <b>Scenario:</b> ' + D.esc(R && R.model ? R.model.plan : '<undefined>') + ' &nbsp; <b>Topology:</b> ARL_Mainline.geo';
  }

  return { ids: ['anim'], mount: mount, render: render, show: function () { ensureScene().redraw(); bgRoutes(); draw(); }, head: head, play: play, pause: pause, setTime: setTime,
           isPlaying: function () { return a.playing; }, zoom: function (f) { ensureScene(); if (f) sc.zoom(f); else sc.full(); } };
})();
