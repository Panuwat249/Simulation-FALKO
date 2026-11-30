/*
 * ui/views/topology.js
 * ------------------------------------------------------------
 * หน้าต่าง FALKO (เมนู Window):
 *   'topo'    = Track Topology            แผนผังรางจริงจาก ARL_Mainline.geo (ราง ประแจ ทางข้าม สัญญาณ ชานชาลา)
 *   'topofpl' = Track Topology + Timetable แผนผังรางจริง + เส้นทาง (Line) ของทุก Trip ที่วิ่งตามรางจริง
 *               + กราฟตารางเชิงสัญลักษณ์ Connections | Lines | Sets | Trips | Circulations | Vehicles | Depots
 *
 * โต้ตอบ (เหมือน FALKO):
 *   - คลิกเส้นทาง (Line) บนราง = เลือก, ดับเบิลคลิก = Input: Line
 *   - ดับเบิลคลิกวัตถุในกราฟ = หน้าต่าง Input ของวัตถุนั้น
 *   - Timetable > Insert Line: คลิกซ้ายบนรางทีละจุด ระบบหาเส้นทางตามรางจริงให้ (ผ่านประแจได้ถูกทาง)
 *     คลิกจุดล่าสุดซ้ำ = ย้อนจุด, คลิกขวา / ปุ่ม Finish = จบ, Esc = ยกเลิก
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.topology = (function () {
  var D = FALKO.ui.dom, h = D.h, TP = FALKO.core.topology, TD = FALKO.ui.topoDraw;
  var NS = 'http://www.w3.org/2000/svg';
  var app, lastR, scenes = {}, symSvg, banners = {};
  var ins = null;   // สถานะ Insert Line

  function s(tag, a, p, txt) { var e = document.createElementNS(NS, tag); for (var k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; if (p) p.appendChild(e); return e; }
  function tripColor(i) { return D.vehicleStyle(i + 1).color; }

  /* ชื่อวัตถุตามรูปแบบ FALKO: Trip i -> Set M{i}, Line EB L{2i}, Line WB L{2i+1} */
  function linesOf(model) {
    var out = [], nm = FALKO.core.expand.lineNames(model);
    model.trips.forEach(function (t, i) {
      if (nm[i].EB) out.push({ name: nm[i].EB, trip: t, tripIdx: i, dir: 'EB', set: nm[i].set, order: 1 });
      if (nm[i].WB) out.push({ name: nm[i].WB, trip: t, tripIdx: i, dir: 'WB', set: nm[i].set, order: 2 });
    });
    return out;
  }
  /* LINEDEF ที่ยังไม่มี Trip ใช้ */
  function unusedDefs(model) {
    return Object.keys(model.lineDefs || {}).filter(function (k) { return !model.trips.some(function (t) { return t.line === k; }); });
  }

  /* เส้นทางบนรางจริงของ Line (ผ่านชานชาลาของทุกสถานีในช่วงนั้น) */
  /* ถ้า LINEDEF มี VIA/VIAWB (ลากเอง) ใช้เส้นที่ลากตรง ๆ ไม่งั้นผ่านชานชาลาตามชนิดสาย */
  function routeOf(model, lineId, dir) {
    var path = FALKO.core.expand.path(lineId, dir, model);
    var plats = TP.linePlatforms(lineId, dir, model);
    var r = TP.lineRoute(lineId, dir, model);
    return r ? { nodes: r.nodes, drawn: r.drawn, stops: plats.filter(function (p, i) { return p && !path[i].pass; }) } : null;
  }

  function mount(el, appApi) {
    app = appApi;
    ['topo', 'topofpl'].forEach(function (id) {
      var wrap = D.$('view-' + id);
      var banner = h('div', { class: 'ins-banner', hidden: true });
      // ปุ่มซูมไปที่สถานี (ดูรายละเอียดราง ประแจ สัญญาณ)
      var zbar = h('div', { class: 'axis-bar' }, [h('span', { text: 'ซูมไปที่:' })]);
      Object.keys(FALKO.data.speedProfile.stations).forEach(function (code) {
        zbar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { scenes[id].zoomTo(FALKO.data.speedProfile.stations[code], code === 'MAS' || code === 'HUM' || code === 'SVB' ? 8 : 10); } }, [code]));
      });
      zbar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { scenes[id].zoomTo(FALKO.data.speedProfile.depotJunction, 7); } }, ['Depot']));
      zbar.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { scenes[id].full(); } }, ['ทั้งเส้น']));
      wrap.appendChild(zbar);
      var host = h('div', { class: 'topo-host' });
      wrap.appendChild(banner); wrap.appendChild(host);
      banners[id] = banner;
      var sc = TD.create(host, { height: 330 });
      scenes[id] = sc;
      sc.onZoom = function () { if (id === 'topofpl') { drawRoutes(sc, lastR); drawIns(); } };
      sc.svg.addEventListener('click', function (ev) { if (sc.wasDrag) { sc.wasDrag = false; return; } if (ins) insClick(id, ev); });
      sc.svg.addEventListener('contextmenu', function (ev) { if (ins) { ev.preventDefault(); finishInsert(); } });
      sc.svg.addEventListener('mousemove', function (ev) { if (ins) insHover(id, ev); });
      if (id === 'topofpl') {
        symSvg = document.createElementNS(NS, 'svg');
        symSvg.setAttribute('class', 'diagram'); symSvg.setAttribute('role', 'img');
        symSvg.setAttribute('aria-label', 'กราฟตารางเชิงสัญลักษณ์ ดับเบิลคลิกวัตถุเพื่อแก้ไข');
        wrap.appendChild(symSvg);
      }
      // คำอธิบายสัญลักษณ์ (สัญญาณแยกตามทิศ EB / WB)
      var eb = 'var(--c-sig-eb)', wb = 'var(--c-sig-wb)';
      wrap.appendChild(h('div', { class: 'fk-legend sig-legend' }, [
        h('span', {}, [h('b', { style: 'color:' + eb, text: '● ▶' }), ' สัญญาณทิศ EB (PTH → SVB) อยู่เหนือราง EB']),
        h('span', {}, [h('b', { style: 'color:' + wb, text: '◀ ●' }), ' สัญญาณทิศ WB (SVB → PTH) อยู่ใต้ราง WB']),
        h('span', {}, [h('b', { text: '○' }), ' ไฟกลวง = สัญญาณทิศสวน (วิ่งผิดทาง)']),
        h('span', {}, [h('i', { style: 'border-color:var(--c-crit);border-top-width:6px;opacity:.4' }), ' ความเร็วจำกัด Speed Profile']),
        h('span', {}, [h('i', { style: 'border-color:var(--c-crit);border-top-style:solid' }), ' กรอบแดง = TSR']),
        h('span', { text: 'ชี้ที่สัญญาณ/ประแจเพื่อดูชื่อ ทิศ และ chainage' })]));
      wrap.appendChild(h('div', { class: 'fk-hint', text: id === 'topo'
        ? 'แผนผังรางจริงจาก ARL_Mainline.geo: ราง ประแจ ทางข้าม สัญญาณ (จุดแดง) ชานชาลา (แถบน้ำเงิน)  |  ล้อเมาส์ = ซูม, ลาก = เลื่อน  |  Timetable > Insert Line = ลากเส้นทางใหม่บนราง'
        : 'คลิกเส้นทางบนราง = เลือก Line, ดับเบิลคลิก = แก้ Line  |  ดับเบิลคลิกวัตถุในกราฟ = หน้าต่าง Input  |  Timetable > Insert Line = คลิกบนรางเพื่อสร้างเส้นทางใหม่' }));
    });
  }

  /* ---------------- เส้นทางของ Line บนราง ---------------- */
  function drawRoutes(sc, R) {
    var L = sc.layers.routes; while (L.firstChild) L.removeChild(L.firstChild);
    if (!R || !R.model) return;
    var model = R.model, sel = app.getSelection();
    var items = linesOf(model).map(function (l) {
      var def = FALKO.core.expand.lineDef(l.trip.line, model);
      return { id: l.name, kind: 'line', lineId: l.trip.line, dir: l.dir, label: l.name + ' <' + l.set + '>' + (def.custom ? ' ' + l.trip.line : ''),
               color: l.trip.active === false ? D.cssVar('--c-node-off') : (def.custom && def.color ? def.color : tripColor(l.tripIdx)), off: l.trip.active === false };
    });
    unusedDefs(model).forEach(function (k) {
      var def = model.lineDefs[k];
      items.push({ id: k, kind: 'linedef', lineId: k, dir: 'EB', label: k + ' (ยังไม่มี Trip)', color: def.color || D.cssVar('--c-text-2'), off: true });
    });
    var kE = 0, kW = 0, u = sc.u;
    items.forEach(function (it) {
      var r = routeOf(model, it.lineId, it.dir); if (!r) return;
      var off = it.dir === 'EB' ? -(7 + (kE++) * 5) : (7 + (kW++) * 5);
      var isSel = sel && sel.id === it.id && (sel.kind === it.kind);
      var grp = s('g', { class: 'route' + (isSel ? ' sel' : ''), tabindex: 0, role: 'button', 'aria-label': 'เส้นทาง ' + it.label }, L);
      s('title', {}, grp, it.label + ' : ' + r.stops.join(' > ') + '  (คลิก = เลือก, ดับเบิลคลิก = แก้)');
      var pts = TD.points(sc, r.nodes, off);
      s('polyline', { points: pts, fill: 'none', stroke: 'transparent', 'stroke-width': 14 * u, 'pointer-events': 'stroke' }, grp);
      s('polyline', { points: pts, fill: 'none', stroke: it.color, 'stroke-width': (isSel ? 4.5 : 2.6) * u, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': it.off ? (7 * u) + ' ' + (4 * u) : null, opacity: isSel || !sel ? 1 : .55 }, grp);
      // หัวลูกศรที่ปลายทาง
      var n = r.nodes, last = sc.P(n[n.length - 1]), k = n.length - 2, prev = sc.P(n[k]);
      while (k > 0 && Math.hypot(prev[0] - last[0], prev[1] - last[1]) < 3 * u) prev = sc.P(n[--k]);
      var ang = Math.atan2(last[1] - prev[1], last[0] - prev[0]);
      var ax = last[0], ay = last[1] + off * u, A = 11 * u;
      s('path', { d: 'M' + ax + ' ' + ay + 'L' + (ax - A * Math.cos(ang - .45)) + ' ' + (ay - A * Math.sin(ang - .45)) + 'L' + (ax - A * Math.cos(ang + .45)) + ' ' + (ay - A * Math.sin(ang + .45)) + 'z', fill: it.color }, grp);
      r.stops.forEach(function (pn) { var p = sc.graph.plats[pn]; if (!p) return; var c = sc.P(p.mid); s('circle', { cx: c[0], cy: c[1] + off * u, r: 3.4 * u, fill: it.color, stroke: D.cssVar('--c-canvas'), 'stroke-width': u }, grp); });
      var st = sc.P(n[0]);
      s('text', { x: st[0] + (it.dir === 'EB' ? 4 : -4) * u, y: st[1] + (off + (it.dir === 'EB' ? -5 : 13)) * u, 'text-anchor': it.dir === 'EB' ? 'start' : 'end', 'font-size': 11 * u, 'font-weight': 700, fill: it.color }, grp, it.label);
      grp.addEventListener('click', function (ev) { if (ins || sc.wasDrag) return; ev.stopPropagation(); app.select({ kind: it.kind, id: it.id }); });
      grp.addEventListener('dblclick', function (ev) { if (ins) return; ev.stopPropagation(); app.openObject(it.kind, it.id); });
      grp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') app.openObject(it.kind, it.id); if (ev.key === ' ') { ev.preventDefault(); app.select({ kind: it.kind, id: it.id }); } });
    });
  }

  /* ---------------- กราฟตารางเชิงสัญลักษณ์ ---------------- */
  var COLS = ['Connections', 'Lines', 'Sets', 'Trips', 'Circulations', 'Vehicles', 'Depots'];
  function colX(i) { return 72 + i * 143; }
  function drawSymbolic(R) {
    while (symSvg.firstChild) symSvg.removeChild(symSvg.firstChild);
    var model = R && R.model; if (!model) return;
    var g = s('g', {}, symSvg);
    var cText = D.cssVar('--c-text'), cGrid = D.cssVar('--c-axis'), cMuted = D.cssVar('--c-text-muted');
    var lines = linesOf(model);
    var nodes = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    lines.forEach(function (l) {
      var def = FALKO.core.expand.lineDef(l.trip.line, model);
      nodes[1].push({ kind: 'line', id: l.name, label: l.name, color: l.trip.active === false ? D.cssVar('--c-node-off') : (def.custom && def.color ? def.color : tripColor(l.tripIdx)) });
    });
    unusedDefs(model).forEach(function (k) { nodes[1].push({ kind: 'linedef', id: k, label: k, color: model.lineDefs[k].color || D.cssVar('--c-text-2'), off: true }); });
    model.trips.forEach(function (t, i) {
      nodes[2].push({ kind: 'set', id: 'M' + i, label: 'M' + i, color: D.cssVar('--c-node-set') });
      nodes[3].push({ kind: 'trip', id: t.name, label: t.name, color: t.active === false ? D.cssVar('--c-node-off') : D.cssVar('--c-node-trip'), off: t.active === false });
    });
    nodes[4].push({ kind: 'circ', id: 'U1', label: 'U1', color: D.cssVar('--c-node-trip') });
    nodes[5].push({ kind: 'veh', id: 'FZ1', label: 'FZ1', color: D.cssVar('--c-node-trip') });
    nodes[6].push({ kind: 'depot', id: model.depot.code, label: model.depot.code, color: D.cssVar('--c-node-trip') });
    var maxN = Math.max.apply(null, Object.keys(nodes).map(function (k) { return nodes[k].length; }));
    var H = Math.max(190, maxN * 46 + 40), top = 16, bottom = top + H;
    s('rect', { x: 8, y: top - 6, width: 984, height: H + 40, rx: 12, fill: 'none', stroke: cGrid }, g);
    for (var c = 1; c < COLS.length; c++) { var xs = (colX(c - 1) + colX(c)) / 2; s('line', { x1: xs, y1: top, x2: xs, y2: bottom, stroke: cGrid, 'stroke-dasharray': '3 4' }, g); }
    COLS.forEach(function (name, i) { s('text', { x: colX(i), y: bottom + 22, 'text-anchor': 'middle', 'font-size': 12, fill: cMuted }, g, name); });
    var pos = {};
    Object.keys(nodes).forEach(function (k) {
      nodes[k].forEach(function (nd, j) { nd.x = colX(+k); nd.y = top + (H / (nodes[k].length + 1)) * (j + 1); nd.w = Math.min(132, Math.max(54, nd.label.length * 7.4 + 18)); pos[nd.kind + ':' + nd.id] = nd; });
    });
    var edges = [];
    lines.forEach(function (l) { edges.push([pos['set:' + l.set], pos['line:' + l.name], String(l.order)]); });
    model.trips.forEach(function (t, i) { edges.push([pos['trip:' + t.name], pos['set:M' + i]]); edges.push([pos['circ:U1'], pos['trip:' + t.name]]); });
    edges.push([pos['circ:U1'], pos['veh:FZ1']]); edges.push([pos['veh:FZ1'], pos['depot:' + model.depot.code]]);
    var cEdge = D.cssVar('--c-text-2');
    edges.forEach(function (e) {
      var a = e[0], b = e[1]; if (!a || !b) return;
      var dirS = b.x < a.x ? -1 : 1, x1 = a.x + dirS * a.w / 2, x2 = b.x - dirS * (b.w / 2 + 2), ang = Math.atan2(b.y - a.y, x2 - x1);
      s('line', { x1: x1, y1: a.y, x2: x2, y2: b.y, stroke: cEdge, 'stroke-width': 1.2 }, g);
      s('path', { d: 'M' + x2 + ' ' + b.y + 'L' + (x2 - 8 * Math.cos(ang - .4)) + ' ' + (b.y - 8 * Math.sin(ang - .4)) + 'L' + (x2 - 8 * Math.cos(ang + .4)) + ' ' + (b.y - 8 * Math.sin(ang + .4)) + 'z', fill: cEdge }, g);
      if (e[2]) s('text', { x: (x1 + x2) / 2 + 2, y: (a.y + b.y) / 2 - 5, 'font-size': 11, fill: cEdge }, g, e[2]);
    });
    var sel = app.getSelection();
    Object.keys(pos).forEach(function (key) {
      var nd = pos[key];
      var grp = s('g', { class: 'sym-node' + (sel && sel.kind === nd.kind && sel.id === nd.id ? ' sel' : ''), tabindex: 0, role: 'button', 'aria-label': nd.kind + ' ' + nd.id + ' ดับเบิลคลิกเพื่อแก้ไข' }, g);
      s('rect', { x: nd.x - nd.w / 2, y: nd.y - 14, width: nd.w, height: 28, rx: 7, fill: D.cssVar('--c-canvas'), stroke: nd.color, 'stroke-width': 2, 'stroke-dasharray': nd.off ? '5 3' : null }, grp);
      s('text', { x: nd.x, y: nd.y + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: cText }, grp, nd.label.length > 17 ? nd.label.slice(0, 16) + '…' : nd.label);
      s('title', {}, grp, nd.label + (nd.off ? ' (ไม่ active)' : ''));
      grp.addEventListener('click', function () { app.select({ kind: nd.kind, id: nd.id }); });
      grp.addEventListener('dblclick', function () { app.openObject(nd.kind, nd.id); });
      grp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); app.openObject(nd.kind, nd.id); } if (ev.key === ' ') { ev.preventDefault(); app.select({ kind: nd.kind, id: nd.id }); } });
    });
    symSvg.setAttribute('viewBox', '0 0 1000 ' + (bottom + 34));
  }

  /* ================= Timetable > Insert Line / แก้เส้นทางบนราง =================
   * startInsert()                                  = ลากเส้นทางใหม่
   * startInsert({ lineId, dir, tripName })        = แก้เส้นทางของ Line เดิม (โหลดจุดเดิมมาให้แก้)
   *   คลิกบนราง = เพิ่มจุดต่อท้าย, Shift+คลิก = แทรกจุดในตำแหน่งที่เหมาะที่สุด,
   *   คลิกที่จุดเดิม = ลบจุดนั้น, Undo = ลบจุดล่าสุด, Clear = เริ่มใหม่ */
  function startInsert(opts) {
    if (!lastR || !lastR.model) return;
    if (ins) cancelInsert();
    app.setView('topofpl');
    ins = { view: 'topofpl', pts: [], segs: [], hover: null, preview: null, edit: opts && opts.lineId ? opts : null };
    if (ins.edit && !rebuild(TP.defaultWaypoints(ins.edit.lineId, ins.edit.dir, lastR.model))) { ins.pts = []; ins.segs = []; }
    app.select(null);
    var b = banners.topofpl; b.hidden = false; b.innerHTML = '';
    b.appendChild(D.icon('info'));
    b.appendChild(h('span', { class: 'grow', text: (ins.edit ? 'แก้เส้นทาง ' + ins.edit.lineId + ' ทิศ ' + ins.edit.dir + ': ' : 'Insert Line: ') +
      'คลิกบนราง = เพิ่มจุดต่อท้าย  |  Shift+คลิก = แทรกจุดกลางเส้น (ใช้เปลี่ยนราง)  |  คลิกที่จุดเดิม = ลบจุด  |  คลิกขวา หรือ Finish = จบ  |  Esc = ยกเลิก' }));
    b.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: undoPoint }, ['Undo']));
    b.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { ins.pts = []; ins.segs = []; ins.preview = null; drawIns(); app.status('เริ่มลากใหม่: คลิกจุดแรกบนราง'); } }, ['Clear']));
    b.appendChild(h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: finishInsert }, ['Finish']));
    b.appendChild(h('button', { class: 'btn btn-sm', type: 'button', onclick: cancelInsert }, ['Cancel']));
    scenes.topofpl.svg.classList.add('inserting');
    app.status(ins.edit ? 'แก้เส้นทาง: ' + ins.pts.length + ' จุด  (คลิกที่จุดเพื่อลบ, Shift+คลิกบนรางเพื่อแทรก)' : 'Insert Line: คลิกจุดแรกบนราง');
    drawIns();
  }
  /* คำนวณเส้นทางใหม่ทั้งหมดจากรายการจุด ; false = ต่อเส้นทางไม่ได้ (ไม่เปลี่ยนของเดิม) */
  function rebuild(pts) {
    var segs = [], le = null;
    for (var i = 1; i < pts.length; i++) {
      var p = TP.shortest(pts[i - 1], pts[i], { startEdge: le }) || TP.shortest(pts[i - 1], pts[i]);
      if (!p) return false;
      segs.push(p); le = p.lastEdge;
    }
    ins.pts = pts; ins.segs = segs; ins.preview = null;
    return true;
  }
  function segLen() { return ins.segs.reduce(function (a, s0) { return a + s0.len; }, 0); }
  function undoPoint() { if (!ins || !ins.pts.length) return; ins.pts.pop(); ins.segs.pop(); ins.preview = null; drawIns(); app.status('ย้อนจุดล่าสุด (' + ins.pts.length + ' จุด)'); }
  function cancelInsert() {
    if (!ins) return;
    ins = null; banners.topofpl.hidden = true; scenes.topofpl.svg.classList.remove('inserting');
    var m = scenes.topofpl.layers.ui; while (m.firstChild) m.removeChild(m.firstChild);
    app.status('Ready');
  }
  function snap(id, ev) {
    var sc = scenes[id], p = sc.clientToSvg(ev), m = sc.toModel(p[0], p[1]);
    var ms = sc.modelScale(), sx = ms.sx, sy = ms.sy;
    var r = TP.nearestNode(m[0], m[1], sx, sy);
    return r.dist * sc.pxScale() <= 28 ? r.node : null;   // ต้องคลิกใกล้รางไม่เกิน ~28px บนจอ
  }
  function lastEdge() { return ins.segs.length ? ins.segs[ins.segs.length - 1].lastEdge : null; }
  function insClick(id, ev) {
    // คลิกโดนจุดเดิม (ภายใน 10px) = ลบจุดนั้น แล้วต่อเส้นทางใหม่ (คลิกจุดล่าสุดซ้ำ = ย้อน เหมือน FALKO)
    var sc = scenes[id], cp = sc.clientToSvg(ev), hit = -1, hd = 10 * sc.u;
    ins.pts.forEach(function (pn, i) { var q = sc.P(pn), d = Math.hypot(q[0] - cp[0], q[1] - cp[1]); if (d <= hd) { hd = d; hit = i; } });
    if (hit >= 0) {
      var np = ins.pts.slice(); np.splice(hit, 1);
      if (!rebuild(np)) { app.status('ลบจุดที่ ' + (hit + 1) + ' แล้วต่อเส้นทางตามรางไม่ได้'); return; }
      drawIns(); app.status('ลบจุดที่ ' + (hit + 1) + ' (เหลือ ' + ins.pts.length + ' จุด)'); return;
    }
    var n = snap(id, ev);
    if (n == null) { app.status('Insert Line: คลิกให้ใกล้รางมากขึ้น'); return; }
    if (ev.shiftKey && ins.pts.length >= 2) {        // แทรกจุด: เลือกตำแหน่งที่ทำให้เส้นทางรวมสั้นที่สุด
      var old = { pts: ins.pts, segs: ins.segs }, best = null;
      for (var k = 1; k < old.pts.length; k++) {
        var cand = old.pts.slice(0, k).concat([n], old.pts.slice(k));
        if (rebuild(cand)) { var L0 = segLen(); if (!best || L0 < best.len) best = { pts: cand, len: L0 }; }
      }
      ins.pts = old.pts; ins.segs = old.segs;
      if (!best) { app.status('แทรกจุดนี้แล้วต่อเส้นทางตามรางไม่ได้'); return; }
      rebuild(best.pts); drawIns(); app.status('แทรกจุดแล้ว (' + ins.pts.length + ' จุด)'); return;
    }
    if (!ins.pts.length) { ins.pts.push(n); drawIns(); app.status('Insert Line: เลือกจุดถัดไป'); return; }
    var from = ins.pts[ins.pts.length - 1];
    var p = TP.shortest(from, n, { startEdge: lastEdge() }) || TP.shortest(from, n);
    if (!p) { app.status('Insert Line: ไปถึงจุดนี้ตามรางไม่ได้'); return; }
    ins.pts.push(n); ins.segs.push(p); ins.preview = null; drawIns();
    app.status('Insert Line: ผ่าน ' + drawnStations().map(function (x) { return x.code; }).join(' > ') + '  (คลิกขวา = จบ)');
  }
  /* สถานีที่เส้นที่ลากอยู่ผ่าน (ไม่รวม depot) พร้อมชานชาลาจริง */
  function drawnStations() {
    if (ins.pts.length < 2) return [];
    return (TP.viaStations(ins.pts) || []).filter(function (x) { return x.code !== 'DP1' && FALKO.data.stationByCode(x.code); })
      .map(function (x) { return { code: x.code, plat: x.plat, express: /EXPRESS/.test(x.plat) }; });
  }
  var hoverRaf = null;
  function insHover(id, ev) {
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(function () {
      hoverRaf = null; if (!ins) return;
      var n = snap(id, ev);
      ins.hover = n;
      ins.preview = n != null && ins.pts.length && n !== ins.pts[ins.pts.length - 1] ? TP.shortest(ins.pts[ins.pts.length - 1], n, { startEdge: lastEdge() }) : null;
      drawIns();
    });
  }
  function allEdges() { var e = []; ins.segs.forEach(function (s0) { e = e.concat(s0.edges); }); return e; }
  function drawIns() {
    var sc = scenes.topofpl, L = sc.layers.ui; while (L.firstChild) L.removeChild(L.firstChild);
    if (!ins) return;
    var acc = D.cssVar('--c-accent'), u = sc.u;
    ins.segs.forEach(function (sg) { s('polyline', { points: TD.points(sc, sg.nodes, 0), fill: 'none', stroke: acc, 'stroke-width': 6 * u, opacity: .75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, L); });
    if (ins.preview) s('polyline', { points: TD.points(sc, ins.preview.nodes, 0), fill: 'none', stroke: acc, 'stroke-width': 3 * u, 'stroke-dasharray': (6 * u) + ' ' + (4 * u), opacity: .8 }, L);
    ins.pts.forEach(function (n, i) { var p = sc.P(n); s('circle', { cx: p[0], cy: p[1], r: 6 * u, fill: acc, stroke: '#fff', 'stroke-width': 2 * u }, L); s('text', { x: p[0], y: p[1] - 10 * u, 'text-anchor': 'middle', 'font-size': 11 * u, 'font-weight': 700, fill: acc }, L, String(i + 1)); });
    if (ins.hover != null) { var q = sc.P(ins.hover); s('circle', { cx: q[0], cy: q[1], r: 8 * u, fill: 'none', stroke: acc, 'stroke-width': 2 * u }, L); }
  }
  function finishInsert() {
    if (!ins) return;
    var sts = drawnStations();
    if (sts.length < 2) { FALKO.ui.dialog.message('warning', ins.edit ? 'แก้เส้นทาง' : 'Insert Line', 'เส้นทางต้องผ่านชานชาลาอย่างน้อย 2 สถานี (ตอนนี้ผ่าน ' + sts.length + ') คลิกต่อบนรางให้ถึงสถานีปลายทาง'); return; }
    var idx = sts.map(function (x) { return FALKO.data.stationIndex(x.code); });
    var dir = idx[idx.length - 1] > idx[0] ? 'EB' : 'WB';
    // ที่ HUM รางหลักคือชานชาลา HUM_EXPRESS (รถทุกขบวนที่ไม่เข้าลูป city ผ่านตรงนี้) จึงดูเฉพาะ MAS / SVB
    var express = sts.some(function (x) { return x.express && x.code !== 'HUM'; });
    var stations = sts.slice();
    if (dir === 'WB') stations.reverse();
    var pts = ins.pts.slice(), edit = ins.edit;
    if (edit && dir !== edit.dir) { FALKO.ui.dialog.message('warning', 'แก้เส้นทาง', 'กำลังแก้ทิศ ' + edit.dir + ' แต่เส้นที่ลากวิ่งทิศ ' + dir + ' ให้ลากจากต้นทางไปปลายทางของทิศ ' + edit.dir); return; }
    cancelInsert();
    if (edit) saveEdit(edit, stations, dir, pts);
    else insertLineDialog(stations, dir, express, pts);
  }

  /* บันทึกเส้นทางที่แก้ : LINEDEF เดิม -> อัปเดต VIA ทิศนั้น ; สายมาตรฐาน (CITY ฯลฯ) -> สร้าง LINEDEF ใหม่ให้ Trip นั้น */
  function saveEdit(edit, stations, dir, pts) {
    var M = lastR.model, E = FALKO.core.codeEdit, G = FALKO.core.codeGen;
    var def = FALKO.core.expand.lineDef(edit.lineId, M), codes = stations.map(function (x) { return x.code; });
    var oldStops = def.stops, stops = codes.filter(function (c, i) { return i === 0 || i === codes.length - 1 || oldStops.indexOf(c) >= 0; });
    var via = { EB: def.via ? def.via.EB : null, WB: def.via ? def.via.WB : null }, other = dir === 'EB' ? 'WB' : 'EB', note = '';
    via[dir] = pts;
    // อีกทิศที่ลากไว้แต่ต้น/ปลายทางไม่ตรงกับช่วงใหม่ -> ทิ้ง (กลับไปใช้ชานชาลาตามชนิดสาย)
    if (via[other]) {
      var os = (TP.viaStations(via[other]) || []).filter(function (x) { return x.code !== 'DP1'; }).map(function (x) { return x.code; });
      if (dir === 'EB') os.reverse(); else os = os.slice();
      var rng = dir === 'EB' ? [codes[0], codes[codes.length - 1]] : [codes[0], codes[codes.length - 1]];
      var oRng = other === 'EB' ? [os[0], os[os.length - 1]] : [os[os.length - 1], os[0]];
      if (os.length < 2 || oRng[0] !== rng[0] || oRng[1] !== rng[1]) { via[other] = null; note = ' (ทิศ ' + other + ' กลับไปใช้ชานชาลาตามชนิดสายเพราะช่วงสถานีเปลี่ยน)'; }
    }
    var code = app.getCode(), nm = edit.lineId;
    if (def.custom) {
      code = E.upsertLineDef(code, nm, G.lineDefLine(nm, def.nodeType, stops, def.color, via));
    } else {
      var k = 1; while (M.lineDefs['R' + k] || FALKO.data.lines['R' + k]) k++;
      nm = 'R' + k;
      var color = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'].map(D.cssVar)[(k + 2) % 8];
      code = E.upsertLineDef(code, nm, G.lineDefLine(nm, def.nodeType, stops, color, via));
      var t = M.trips.find(function (x) { return x.name === edit.tripName; });
      if (t) { var nt = JSON.parse(JSON.stringify(t)); nt.line = nm; code = E.replaceTrip(code, t.name, G.tripBlock(nt)); }
    }
    app.applyCode(code, 'แก้เส้นทาง ' + nm + ' ' + dir);
    app.status('บันทึกเส้นทาง ' + nm + ' ทิศ ' + dir + ': ' + stations.map(function (x) { return x.code + ' (' + x.plat + ')'; }).join(' > ') + note);
    app.select(edit.tripName && !def.custom ? { kind: 'trip', id: edit.tripName } : { kind: 'linedef', id: nm });
  }

  function insertLineDialog(stations, dir, express, pts) {
    var M = lastR.model, k = 1;
    while (M.lineDefs[('R' + k)] || FALKO.data.lines['R' + k]) k++;
    var nameI = h('input', { class: 'input', value: 'R' + k, 'aria-label': 'Name' });
    var color = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'].map(D.cssVar)[(k + 2) % 8];
    var colSeg = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'].forEach(function (v) {
      var c = D.cssVar(v), b = h('button', { type: 'button', class: 'swatch-btn', 'aria-label': 'สี ' + c, 'aria-pressed': c === color ? 'true' : 'false', style: 'background:' + c });
      b.addEventListener('click', function () { color = c; Array.prototype.forEach.call(colSeg.children, function (x) { x.setAttribute('aria-pressed', 'false'); }); b.setAttribute('aria-pressed', 'true'); });
      colSeg.appendChild(b);
    });
    var typ = express ? 'EXPRESS' : 'CITY';
    var typSeg = D.segmented([{ value: 'CITY', label: 'CITY (ราง city)' }, { value: 'EXPRESS', label: 'EXPRESS (ราง express)' }], typ, function (v) { typ = v; }, 'ชนิดราง');
    var checks = stations.map(function (st, i) {
      var c = h('input', { type: 'checkbox' }); c.checked = true; if (i === 0 || i === stations.length - 1) c.disabled = true;
      return { st: st, c: c };
    });
    var tbl = h('table', { class: 'data' }, [h('thead', {}, [h('tr', {}, ['Stop', 'สถานี', 'ชานชาลา (bhfgl)'].map(function (x, i) { return h('th', { class: i ? 'left' : '', text: x }); }))]),
      h('tbody', {}, checks.map(function (x) { var st = FALKO.data.stationByCode(x.st.code); return h('tr', {}, [h('td', {}, [x.c]), h('td', { class: 'left', text: x.st.code + ' ' + st.nameTh }), h('td', { class: 'left mono', text: x.st.plat })]); }))]);
    var mkTrip = h('input', { type: 'checkbox' }); mkTrip.checked = true;
    var slotI = h('input', { class: 'input', value: '6-22 900', 'aria-label': 'Slot ของ Trip ใหม่' });
    var tdir = 'BOTH';
    var dirSeg = D.segmented([{ value: 'BOTH', label: 'ไป-กลับ' }, { value: dir, label: dir + ' เท่านั้น (ทิศที่ลาก)' }], tdir, function (v) { tdir = v; }, 'ทิศของ Trip');
    var err = h('div');
    function row(l, c, help) { return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: l }), h('div', { class: 'field' }, [c, help ? h('div', { class: 'help', text: help }) : null])]); }
    var body = h('div', { style: 'display:grid;gap:12px' }, [
      row('Name', nameI), row('Color', colSeg),
      row('เส้นทางที่ลาก', h('div', { text: stations.map(function (x) { return x.code; }).join(' > ') + '  (ทิศ ' + dir + ')' })),
      row('ชนิดราง', typSeg, 'ตรวจจากชานชาลาที่ผ่าน ; EXPRESS = ใช้เวลาวิ่งราง express ที่ MAS/HUM/SVB'),
      h('fieldset', {}, [h('legend', { text: 'Stops / activate: ติ๊กออก = วิ่งผ่านไม่จอด (ต้น/ปลายทางต้องจอด)' }), h('div', { class: 'table-wrap', style: 'max-height:34vh' }, [tbl])]),
      h('fieldset', {}, [h('legend', { text: 'สร้าง Trip ให้ Line นี้ (Timetable > Insert Trip)' }),
        h('label', { class: 'check' }, [mkTrip, 'สร้าง Trip ใหม่ด้วย']), row('Slot', slotI, 'แบบ FALKO: 6-22 900 = 06:00-22:00 ทุก 900 วินาที'), row('ทิศ', dirSeg)]),
      err
    ]);
    FALKO.ui.dialog.open({ title: 'Input: Line (Insert Line)', width: '780px', body: body, buttons: [{ label: 'OK', primary: true, action: function () {
      err.innerHTML = '';
      var nm = nameI.value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      if (!/^[A-Z]/.test(nm)) { err.appendChild(D.msgItem('error', 'ชื่อต้องขึ้นต้นด้วยตัวอักษรอังกฤษ')); return false; }
      if (FALKO.data.lines[nm] || (M.lineDefs[nm])) { err.appendChild(D.msgItem('error', 'ชื่อ ' + nm + ' ถูกใช้แล้ว')); return false; }
      var stops = checks.filter(function (x) { return x.c.checked; }).map(function (x) { return x.st.code; });
      var via = { EB: null, WB: null }; via[dir] = pts;   // เก็บจุดที่ลาก -> วิ่งบนรางที่ลากจริง (เช่น รางกลางที่ SVB)
      var code = FALKO.core.codeEdit.upsertLineDef(app.getCode(), nm, FALKO.core.codeGen.lineDefLine(nm, typ, stops, color, via));
      if (mkTrip.checked) {
        var p = FALKO.core.codeGen.parseFalkoSlot(slotI.value);
        if (!p.slot && !p.departs) { err.appendChild(D.msgItem('error', 'Slot: ' + (p.error || 'ว่าง'))); return false; }
        var tn = 'F_' + nm, j = 2; while (M.trips.some(function (t) { return t.name === tn; })) tn = 'F_' + nm + '_' + (j++);
        var first = stops[0], last = stops[stops.length - 1];
        var dw = { EB: {}, WB: {}, ANY: { ALL: 30 } }; dw.ANY[first] = 180; dw.ANY[last] = 180;
        var trip = { name: tn, line: nm, dir: tdir, active: true, gap: 0, slots: p.slot ? [p.slot] : [], departs: p.departs || [], offset: null, dwell: dw };
        code = FALKO.core.codeEdit.replaceTrip(code, null, FALKO.core.codeGen.tripBlock(trip));
      }
      app.applyCode(code, 'Insert Line ' + nm);
      app.select(mkTrip.checked ? { kind: 'trip', id: tn } : { kind: 'linedef', id: nm });
    } }, { label: 'Cancel' }] });
  }

  /* LINEDEF: แก้สถานีจอด / แก้เส้นทางบนราง / ลบ */
  function editLineDef(name) {
    var M = lastR.model, def = M.lineDefs[name]; if (!def) return;
    var all = FALKO.core.expand.path(name, 'EB', M).map(function (p) { return p.st; });
    var checks = all.map(function (code, i) { var c = h('input', { type: 'checkbox' }); c.checked = def.stops.indexOf(code) >= 0; if (i === 0 || i === all.length - 1) c.disabled = true; return { code: code, c: c }; });
    var used = M.trips.some(function (t) { return t.line === name; });
    function platsTxt(dir) { return TP.linePlatforms(name, dir, M).filter(Boolean).join(' > ') + (def.via && def.via[dir] ? '  (ลากเอง)' : '  (ตามชนิดสาย)'); }
    var dlg = FALKO.ui.dialog.open({ title: "Input: Line '" + name + "'", width: '700px', body: h('div', { style: 'display:grid;gap:10px' }, [
      h('div', { text: def.name + ' ราง ' + def.nodeType }),
      h('div', { style: 'display:grid;gap:6px' }, checks.map(function (x) { return h('label', { class: 'check' }, [x.c, x.code + ' ' + FALKO.data.stationByCode(x.code).nameTh]); })),
      h('fieldset', {}, [h('legend', { text: 'เส้นทางบนราง (ชานชาลาที่ใช้)' }),
        h('div', { class: 'mono', style: 'font-size:12px', text: 'EB: ' + platsTxt('EB') }),
        h('div', { class: 'mono', style: 'font-size:12px', text: 'WB: ' + platsTxt('WB') }),
        h('div', { style: 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap' }, ['EB', 'WB'].map(function (dir) {
          return h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { dlg.close(); startInsert({ lineId: name, dir: dir }); } }, ['แก้เส้นทางบนราง ' + dir]);
        }))]),
      used ? null : h('p', { class: 'muted', style: 'font-size:12px;margin:0', text: 'Line นี้ยังไม่มี Trip: Timetable > Insert Trip แล้วเลือก Line/Set = ' + name })
    ]), buttons: [
      { label: 'OK', primary: true, action: function () {
        var stops = checks.filter(function (x) { return x.c.checked; }).map(function (x) { return x.code; });
        app.applyCode(FALKO.core.codeEdit.upsertLineDef(app.getCode(), name, FALKO.core.codeGen.lineDefLine(name, def.nodeType, stops, def.color, def.via)), 'แก้ Line ' + name);
      } },
      { label: 'Remove Object', action: function () {
        var txt = app.getCode().split(/\r?\n/).filter(function (l) { var tk = FALKO.core.parser.tokenize(l); return !(tk[0] && tk[0].toUpperCase() === 'LINEDEF' && String(tk[1]).toUpperCase() === name); }).join('\n');
        app.applyCode(txt, 'ลบ Line ' + name); app.select(null);
      } },
      { label: 'Cancel' }] });
  }

  function draw(id) {
    var sc = scenes[id]; if (!sc) return;
    sc.redraw();
    if (id === 'topofpl') { drawRoutes(sc, lastR); drawSymbolic(lastR); drawIns(); }
    else { var L = sc.layers.routes; while (L.firstChild) L.removeChild(L.firstChild); }
  }
  function render(R) { lastR = R; draw('topo'); draw('topofpl'); }

  function head(R, st, id) {
    return '<b>View:</b> ' + (id === 'topo' ? 'Track Topology' : 'Track Topology + Timetable') + ' &nbsp; <b>Type of Timetable:</b> Symbolic &nbsp; <b>Project:</b> SARL &nbsp; <b>Scenario:</b> ' +
      D.esc(R && R.model ? R.model.plan : '<undefined>') + '<br><b>Topology:</b> ARL_Mainline.geo &nbsp; ' + Object.keys(FALKO.data.topology.nodes).length + ' nodes, ' + FALKO.data.topology.edges.length + ' edges, ' + FALKO.data.topology.switches.length + ' switches';
  }

  return { ids: ['topo', 'topofpl'], mount: mount, render: render, show: function (id) { draw(id); }, head: head, linesOf: linesOf,
           startInsert: startInsert, cancelInsert: cancelInsert, isInserting: function () { return !!ins; }, editLineDef: editLineDef,
           zoom: function (id, f) { if (scenes[id]) { if (f) scenes[id].zoom(f); else scenes[id].full(); } }, routeOf: routeOf };
})();
