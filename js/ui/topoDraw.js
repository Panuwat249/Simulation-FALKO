/*
 * ui/topoDraw.js  วาดแผนผังรางจริง (จาก data/topology.js = ARL_Mainline.geo) ลงใน SVG
 * ------------------------------------------------------------
 * ใช้ร่วมกันโดย views/topology.js (Track Topology, Track Topology + Timetable) และ views/animation.js
 *
 *   var sc = FALKO.ui.topoDraw.create(hostEl, { height: 340 });
 *   sc.P(nodeId)            -> [px, py]  พิกัดบน SVG
 *   sc.layers.base / routes / marks / trains   กลุ่ม <g> สำหรับวาดเพิ่ม
 *   sc.toModel(px, py)      -> [x, y]   แปลงกลับเป็นพิกัด FALKO (ใช้หา node ที่คลิก)
 *   sc.clientToSvg(ev)      -> [px, py]
 *   sc.zoom(f, px, py) / sc.full()       ซูม (เมนู View > Zoom Window / Show Full Window)
 * ล้อเมาส์ = ซูม, ลาก = เลื่อน (ถ้าลากไม่ถึง 4px ถือเป็นคลิก)
 *
 * สิ่งที่วาด (ตรงกับไฟล์ .geo):
 *   ราง (gleis) เส้นเทา, ประแจ (weiche) เส้นเดียวกัน + จุดที่ปลายแหลม, สัญญาณ (signal) จุดแดง,
 *   ทางข้าม (kreuzung), ชานชาลา (bhfgl) แถบน้ำเงินใต้ราง + ป้ายชื่อสถานี
 */
FALKO.ui.topoDraw = (function () {
  var D = FALKO.ui.dom, NS = 'http://www.w3.org/2000/svg';
  var W = 1600, PADX = 40, PADT = 46;

  function s(tag, a, p, txt) { var e = document.createElementNS(NS, tag); for (var k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; if (p) p.appendChild(e); return e; }

  function create(host, opt) {
    opt = opt || {};
    var g = FALKO.core.topology.build(), b = g.bounds;
    var HT = opt.height || 330, H = HT + PADT + 24;
    var sx = (W - 2 * PADX) / (b.x1 - b.x0), sy = HT / (b.y1 - b.y0);
    function X(x) { return PADX + (x - b.x0) * sx; }
    function Y(y) { return PADT + (y - b.y0) * sy; }
    function P(n) { var c = g.nodes[n]; return [X(c[0]), Y(c[1])]; }

    var svg = s('svg', { class: 'diagram topo-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opt.label || 'แผนผังรางจริงของ ARL จากไฟล์ ARL_Mainline.geo', preserveAspectRatio: 'xMidYMid meet' }, host);
    var layers = { plat: s('g', {}, svg), base: s('g', {}, svg), labels: s('g', {}, svg), routes: s('g', {}, svg), marks: s('g', {}, svg), trains: s('g', {}, svg), ui: s('g', {}, svg) };
    var vb = [0, 0, W, H];

    function drawBase() {
      var u = 1 / scene.k;   // ขนาดเส้น/จุด/ตัวอักษรคงที่บนจอไม่ว่าจะซูมเท่าไร
      ['plat', 'base', 'labels'].forEach(function (k) { while (layers[k].firstChild) layers[k].removeChild(layers[k].firstChild); });
      var cT = D.cssVar('--c-track'), cSt = D.cssVar('--c-station'), cSig = D.cssVar('--c-signal'), cTx = D.cssVar('--c-text');
      // ชานชาลา: แถบน้ำเงินจาง
      Object.keys(g.plats).forEach(function (name) {
        var p = g.plats[name];
        p.edges.forEach(function (i) {
          var e = g.edges[i], a = P(e.a), c = P(e.b);
          s('line', { x1: a[0], y1: a[1], x2: c[0], y2: c[1], stroke: cSt, 'stroke-width': 9 * u, 'stroke-linecap': 'round', opacity: .28 }, layers.plat);
        });
      });
      // ราง / ประแจ / ทางข้าม / สัญญาณ
      var path = '';
      g.edges.forEach(function (e) {
        var a = P(e.a), c = P(e.b);
        path += 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + c[0].toFixed(1) + ' ' + c[1].toFixed(1);
      });
      s('path', { d: path, stroke: cT, 'stroke-width': 1.6 * u, fill: 'none', 'stroke-linecap': 'round' }, layers.base);
      g.switches.forEach(function (w) { var p = P(w[1]); s('circle', { cx: p[0], cy: p[1], r: 2.2 * u, fill: cT }, layers.base); });
      g.edges.forEach(function (e) {
        if (e.t !== 's') return;
        var a = P(e.a), c = P(e.b), mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2, up = my < Y((b.y0 + b.y1) / 2) ? -1 : 1;
        s('line', { x1: mx, y1: my, x2: mx, y2: my + up * 6 * u, stroke: cT, 'stroke-width': u }, layers.base);
        s('circle', { cx: mx, cy: my + up * 7.5 * u, r: 2.4 * u, fill: cSig }, layers.base);
      });
      // ป้ายสถานี (รวมชานชาลาของสถานีเดียวกัน)
      var byStation = {};
      Object.keys(g.plats).forEach(function (name) { var p = g.plats[name], k = p.station || name; (byStation[k] = byStation[k] || []).push(p); });
      Object.keys(byStation).forEach(function (code) {
        var ps = byStation[code], x0 = Math.min.apply(null, ps.map(function (p) { return X(p.x0); })), x1 = Math.max.apply(null, ps.map(function (p) { return X(p.x1); }));
        var cx = (x0 + x1) / 2, isDepot = code === 'DP1';
        var y = isDepot ? Y(b.y0) - 6 : PADT - 22;
        var w = (code.length * 9 + 16) * u;
        var grp = s('g', {}, layers.labels);
        var st = FALKO.data.stationByCode(code);
        s('title', {}, grp, st ? st.code + ' ' + st.nameTh + ' (' + st.name + ')  กม. ' + st.km + '  ชานชาลา: ' + ps.map(function (p) { return p.name; }).join(', ') : code + ' depot');
        if (scene.k > 1) y = Math.max(y, vb[1] + 16 * u);
        s('rect', { x: cx - w / 2, y: y - 13 * u, width: w, height: 20 * u, rx: 6 * u, fill: D.cssVar('--c-canvas'), stroke: cSt, 'stroke-width': 1.6 * u }, grp);
        s('text', { x: cx, y: y + 2 * u, 'text-anchor': 'middle', 'font-size': 12 * u, 'font-weight': 700, fill: cTx }, grp, code);
        if (!isDepot && y + 7 * u < Y(b.y0)) s('line', { x1: cx, y1: y + 7 * u, x2: cx, y2: Y(b.y0) - 2 * u, stroke: cSt, 'stroke-width': u, 'stroke-dasharray': (2 * u) + ' ' + (3 * u), opacity: .6 }, grp);
      });
    }

    function setVB() { svg.setAttribute('viewBox', vb.map(function (v) { return v.toFixed(1); }).join(' ')); }
    function zoom(f, cx, cy) {
      // ซูมจากเมนู: ยึดกึ่งกลางระหว่างรางหลักสองเส้น (y 150000 / 200000) เพื่อให้เห็นทั้งสองทิศ
      if (cx == null) { cx = vb[0] + vb[2] / 2; cy = (Y(150000) + Y(200000)) / 2; }
      var nw = Math.max(W / 40, Math.min(W, vb[2] / f)), nh = nw * H / W;
      vb = [cx - (cx - vb[0]) * nw / vb[2], cy - (cy - vb[1]) * nh / vb[3], nw, nh];
      clamp(); setVB(); rescale();
    }
    var rsTimer;
    function rescale() {
      clearTimeout(rsTimer);
      rsTimer = setTimeout(function () { var nk = W / vb[2]; if (Math.abs(nk - scene.k) > 1e-6) { scene.k = nk; drawBase(); if (scene.onZoom) scene.onZoom(); } else drawBase(); }, 70);
    }
    function clamp() { vb[0] = Math.max(0, Math.min(W - vb[2], vb[0])); vb[1] = Math.max(0, Math.min(H - vb[3], vb[1])); }
    function full() { vb = [0, 0, W, H]; setVB(); rescale(); }
    function clientToSvg(ev) {
      var r = svg.getBoundingClientRect();
      // preserveAspectRatio meet: คำนวณ scale จริง
      var sc = Math.min(r.width / vb[2], r.height / vb[3]), ox = (r.width - vb[2] * sc) / 2, oy = (r.height - vb[3] * sc) / 2;
      return [vb[0] + (ev.clientX - r.left - ox) / sc, vb[1] + (ev.clientY - r.top - oy) / sc];
    }
    function toModel(px, py) { return [b.x0 + (px - PADX) / sx, b.y0 + (py - PADT) / sy]; }
    function pxScale() { var r = svg.getBoundingClientRect(); return Math.min(r.width / vb[2], r.height / vb[3]) || 1; }

    // ล้อเมาส์ + ลาก
    svg.addEventListener('wheel', function (ev) { ev.preventDefault(); var p = clientToSvg(ev); zoom(ev.deltaY < 0 ? 1.25 : 0.8, p[0], p[1]); }, { passive: false });
    var drag = null;
    svg.addEventListener('pointerdown', function (ev) { if (ev.button !== 0) return; drag = { x: ev.clientX, y: ev.clientY, vb: vb.slice(), moved: false }; });
    svg.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true; svg.style.cursor = 'grabbing';
      var sc = pxScale(); vb[0] = drag.vb[0] - dx / sc; vb[1] = drag.vb[1] - dy / sc; clamp(); setVB();
    });
    window.addEventListener('pointerup', function () { if (drag) { scene.wasDrag = drag.moved; drag = null; svg.style.cursor = ''; } });

    var scene = { svg: svg, layers: layers, P: P, X: X, Y: Y, W: W, H: H, graph: g, zoom: zoom, full: full, clientToSvg: clientToSvg,
                  toModel: toModel, pxScale: pxScale, redraw: drawBase, wasDrag: false, s: s, k: 1, onZoom: null };
    drawBase();
    return scene;
  }

  /* polyline ของ node -> สตริง points ที่เลื่อนแนวตั้ง off px */
  function points(sc, nodes, off) {
    var out = [], last = null; off = (off || 0) / sc.k;
    nodes.forEach(function (n) { var p = sc.P(n), k = p[0].toFixed(1) + ',' + (p[1] + off).toFixed(1); if (k !== last) out.push(k); last = k; });
    return out.join(' ');
  }

  return { create: create, points: points };
})();
