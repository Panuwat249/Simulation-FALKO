/*
 * ui/topoDraw.js  วาดแผนผังรางจริง (ARL_Mainline.geo) แบบละเอียดลงใน SVG
 * ------------------------------------------------------------
 * ใช้ร่วมกันโดย views/topology.js (Track Topology, Track Topology + Timetable) และ views/animation.js
 *
 *   var sc = FALKO.ui.topoDraw.create(hostEl, { height: 330 });
 *   sc.P(nodeId) -> [px, py] ; sc.layers.routes / marks / trains / ui สำหรับวาดเพิ่ม
 *   sc.tsrs = model.tsrs ; sc.redraw()      ให้กรอบ TSR ตรงกับแผน
 *   sc.zoom(f) / sc.full()                  เมนู View > Zoom Window / Show Full Window
 *   FALKO.ui.topoDraw.opts                  สิ่งที่แสดง (เมนู View): signals, names, blocks, speed, tsr, points
 * ล้อเมาส์ = ซูม, ลาก = เลื่อน (ลากไม่ถึง 4px = คลิก)
 *
 * สิ่งที่วาด (ข้อมูลจาก ARL_Mainline.geo + Visio Overall System Layout + Speed Profile.pdf):
 *   - ไม้บรรทัด chainage ด้านบน (CH. 0+000 จุดเริ่ม ... 28+810.823 จุดสิ้นสุด) และ CH ของแต่ละสถานี
 *   - ราง ประแจ (ชื่อ T80xx) ทางข้าม ชานชาลา (แถบน้ำเงิน) depot
 *   - สัญญาณแยกสีตามทิศที่ควบคุม: EB (ไป SVB) สีน้ำเงิน หัวลูกศรชี้ขวา / WB (ไป PTH) สีส้ม ชี้ซ้าย
 *     ไฟทึบ = ทิศปกติของราง, ไฟกลวง = ทิศสวน (วิ่งผิดทาง) ; ชื่อจากแบบ Visio (H60xx / F9xxx) เมื่อซูม
 *   - ป้าย "EB ▶" / "◀ WB" บนรางหลัก, ป้าย block LZB F9xxx (เมื่อซูม)
 *   - แถบความเร็วจำกัด (Speed Profile VG < 160 km/h) และกรอบ TSR สีแดงพร้อมความเร็ว
 */
FALKO.ui.topoDraw = (function () {
  var D = FALKO.ui.dom, NS = 'http://www.w3.org/2000/svg';
  var PADX = 46, PADT = 92;
  var scenes = [];
  var opts = { signals: true, names: true, blocks: true, speed: true, tsr: true, points: true };
  try { var saved = JSON.parse(localStorage.getItem('falko-sim.topo.opts') || 'null'); if (saved) Object.keys(saved).forEach(function (k) { opts[k] = saved[k]; }); } catch (e) { /* ข้าม */ }

  function s(tag, a, p, txt) { var e = document.createElementNS(NS, tag); for (var k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; if (p) p.appendChild(e); return e; }
  function clear(g) { while (g.firstChild) g.removeChild(g.firstChild); }

  function create(host, opt) {
    opt = opt || {};
    var g = FALKO.core.topology.build(), b = g.bounds, SPc = FALKO.core.speedProfile, SPd = FALKO.data.speedProfile;
    var HT = opt.height || 330, H = HT + PADT + 30;
    // วาดตามความกว้างจริงของจอ (1 หน่วย SVG = 1 px) ตัวหนังสือจึงไม่ถูกย่อ
    var W = Math.max(640, host.clientWidth || 1200);
    // ซูม/เลื่อนเฉพาะแนวยาวของเส้นทาง (แกน x) แบบ FALKO ; แกนตั้งคงที่ รางทั้งสองทิศจึงอยู่ในจอเสมอ
    var zx0 = b.x0, zx1 = b.x1, sy = HT / (b.y1 - b.y0);
    function sx() { return (W - 2 * PADX) / (zx1 - zx0); }
    function X(x) { return PADX + (x - zx0) * sx(); }
    function Y(y) { return PADT + (y - b.y0) * sy; }
    function P(n) { var c = g.nodes[n]; return [X(c[0]), Y(c[1])]; }
    function CX(ch) { return X(SPc ? SPc.chainageToX(ch) : ch / 28810 * 1e6); }
    var yEB = Y(150000), yWB = Y(200000);

    var svg = s('svg', { class: 'diagram topo-svg', width: '100%', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opt.label || 'แผนผังรางจริงของ ARL', preserveAspectRatio: 'xMidYMid meet' }, host);
    var layers = { ruler: s('g', {}, svg), speed: s('g', {}, svg), plat: s('g', {}, svg), base: s('g', {}, svg), sig: s('g', {}, svg), labels: s('g', {}, svg),
                   tsr: s('g', {}, svg), routes: s('g', {}, svg), marks: s('g', {}, svg), trains: s('g', {}, svg), ui: s('g', {}, svg) };
    var vb = [0, 0, W, H];   // viewBox คงที่ (ไม่ใช้ซูมแบบ viewBox)
    var cEB = function () { return D.cssVar('--c-sig-eb'); }, cWB = function () { return D.cssVar('--c-sig-wb'); };

    function inView(x0, x1) { return x1 >= -20 && x0 <= W + 20; }

    function drawBase() {
      var nw = Math.max(640, host.clientWidth || W);
      if (Math.abs(nw - W) > 1) { W = nw; vb = [0, 0, W, H]; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); scene.W = W; }
      var u = 1, k = scene.k;
      ['ruler', 'speed', 'plat', 'base', 'sig', 'labels', 'tsr'].forEach(function (n) { clear(layers[n]); });
      var cT = D.cssVar('--c-track'), cSt = D.cssVar('--c-station'), cTx = D.cssVar('--c-text'), cMu = D.cssVar('--c-text-muted'), cCv = D.cssVar('--c-canvas');
      var font = D.cssVar('--font-ui'), mono = D.cssVar('--font-mono');

      /* ---------- ไม้บรรทัด chainage ---------- */
      var ry = PADT - 74;
      var top = ry;
      s('line', { x1: CX(0), y1: top, x2: CX(SPd.end), y2: top, stroke: cMu, 'stroke-width': u }, layers.ruler);
      // ระยะห่างขีด/ป้ายตามความละเอียดจริงบนจอ (ป้ายห่างกันอย่างน้อย ~60 px)
      var pxPerM = Math.abs(CX(1000) - CX(0)) / 1000;
      var steps = [50, 100, 200, 500, 1000, 2000, 5000];
      var tick = steps.find(function (x) { return x * pxPerM >= 12; }) || 5000, lab = steps.find(function (x) { return x * pxPerM >= 62 && x >= tick; }) || 5000;
      for (var m = 0; m <= SPd.end; m += tick) {
        var tx = CX(m); if (!inView(tx, tx)) continue;
        var isLab = m % lab === 0;
        s('line', { x1: tx, y1: top, x2: tx, y2: top + (isLab ? 7 : 4) * u, stroke: cMu, 'stroke-width': u }, layers.ruler);
        if (isLab) s('text', { x: tx, y: top + 17 * u, 'text-anchor': 'middle', 'font-size': 9 * u, fill: cMu, 'font-family': mono }, layers.ruler, SPc.fmtCh(m).replace(/\.000$/, ''));
      }
      [[0, 'Starting point CH. 0+000'], [SPd.end, 'Ending point CH. ' + SPc.fmtCh(SPd.end)]].forEach(function (e, i) {
        var x = CX(e[0]); if (!inView(x, x)) return;
        s('text', { x: x + (i ? -2 : 2) * u, y: top - 5 * u, 'text-anchor': i ? 'end' : 'start', 'font-size': 9 * u, fill: cMu }, layers.ruler, e[1]);
      });

      /* ---------- ความเร็วจำกัด (Speed Profile) ---------- */
      if (opts.speed && SPd) {
        [['EB', yEB, -1], ['WB', yWB, 1]].forEach(function (tr) {
          SPd.main[tr[0]].forEach(function (row) {
            if (row[3] >= 160) return;
            var x0 = CX(row[0]), x1 = CX(row[1]); if (!inView(x0, x1)) return;
            var col = row[3] <= 60 ? D.cssVar('--c-crit') : row[3] <= 105 ? D.cssVar('--c-warn') : D.cssVar('--c-accent');
            var grp = s('g', {}, layers.speed);
            s('title', {}, grp, 'Speed Profile ' + tr[0] + ': VG ' + row[3] + ' km/h  CH ' + SPc.fmtCh(row[0]) + ' - ' + SPc.fmtCh(row[1]) + '  (gradient ' + row[2] + ' ‰)');
            s('rect', { x: x0, y: tr[1] - 4 * u, width: Math.max(x1 - x0, 1.5 * u), height: 8 * u, fill: col, opacity: .3, rx: 2 * u }, grp);
            if (k >= 2.2) s('text', { x: (x0 + x1) / 2, y: tr[1] + tr[2] * 13 * u + (tr[2] > 0 ? 3 * u : 0), 'text-anchor': 'middle', 'font-size': 9 * u, 'font-weight': 700, fill: col }, grp, row[3]);
          });
        });
      }

      /* ---------- ชานชาลา + ราง ---------- */
      Object.keys(g.plats).forEach(function (name) {
        g.plats[name].edges.forEach(function (i) { var e = g.edges[i], a = P(e.a), c = P(e.b); s('line', { x1: a[0], y1: a[1], x2: c[0], y2: c[1], stroke: cSt, 'stroke-width': 9 * u, 'stroke-linecap': 'round', opacity: .25 }, layers.plat); });
      });
      var path = '';
      g.edges.forEach(function (e) { var a = P(e.a), c = P(e.b); path += 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + c[0].toFixed(1) + ' ' + c[1].toFixed(1); });
      s('path', { d: path, stroke: cT, 'stroke-width': 1.7 * u, fill: 'none', 'stroke-linecap': 'round' }, layers.base);

      /* ---------- ประแจ ---------- */
      if (opts.points) {
        FALKO.core.topology.points().forEach(function (pt) {
          var p = P(pt.node), grp = s('g', {}, layers.base);
          s('title', {}, grp, 'ประแจ ' + pt.name + '  CH ' + SPc.fmtCh(pt.ch) + '  (ผ่านทางเลี้ยว ' + (SPd ? SPd.pointBranch : 50) + ' km/h)');
          s('circle', { cx: p[0], cy: p[1], r: 2.6 * u, fill: cCv, stroke: cT, 'stroke-width': 1.2 * u }, grp);
          if (opts.names && k >= 2.4) s('text', { x: p[0], y: p[1] + (pt.side === 'EB' || pt.side === 'N' ? -6 : 13) * u, 'text-anchor': 'middle', 'font-size': 8.5 * u, fill: cMu, 'font-family': mono }, grp, pt.name);
        });
      }

      /* ---------- ป้าย block LZB F9xxx (จาก Visio) ---------- */
      if (opts.blocks && k >= 2.4 && FALKO.data.layoutRef) {
        FALKO.data.layoutRef.signals.forEach(function (r) {
          if (!/^F/.test(r[0]) || (r[2] !== 'EB' && r[2] !== 'WB')) return;
          var x = CX(r[1]); if (!inView(x, x)) return;
          var eb = r[2] === 'EB', y = eb ? yEB : yWB, d = eb ? 1 : -1, col = eb ? cEB() : cWB();
          var grp = s('g', {}, layers.sig);
          s('title', {}, grp, 'ป้าย block LZB ' + r[0] + '  ราง ' + r[2] + '  CH ' + SPc.fmtCh(r[1]) + ' (จาก Visio)');
          s('path', { d: 'M' + x + ' ' + (y - 3 * u) + 'l' + (d * 4 * u) + ' ' + (3 * u) + 'l' + (-d * 4 * u) + ' ' + (3 * u) + 'z', fill: col, opacity: .7 }, grp);
          if (opts.names && k >= 6) s('text', { x: x, y: y + (eb ? -6 : 12) * u, 'text-anchor': 'middle', 'font-size': 7.5 * u, fill: col, 'font-family': mono }, grp, r[0]);
        });
      }

      /* ---------- สัญญาณ (จาก .geo) แยกทิศ EB / WB ---------- */
      if (opts.signals) {
        FALKO.core.topology.signals().forEach(function (sg) {
          var p = P(sg.node), eb = sg.dir === 'EB', col = eb ? cEB() : cWB();
          // ตำแหน่ง: ทิศ EB เหนือราง, ทิศ WB ใต้ราง (เมื่อเป็นทิศปกติของรางหลัก) ; ทิศสวนอยู่ฝั่งตรงข้าม
          var off = sg.side === 'EB' ? (sg.normal ? -1 : 1) : sg.side === 'WB' ? (sg.normal ? 1 : -1) : sg.side === 'N' ? -1 : sg.side === 'S' ? 1 : (eb ? -1 : 1);
          var d = eb ? 1 : -1, mast = 10 * u, ly = p[1] + off * mast;
          var grp = s('g', { class: 'sig' }, layers.sig);
          s('title', {}, grp, 'สัญญาณ ' + (sg.name || 'S' + sg.id) + '  ควบคุมทิศ ' + sg.dir + (eb ? ' (ไป SVB)' : ' (ไป PTH)') + (sg.flag === 0 ? '  ราง siding' : sg.flag === 2 ? '  สัญญาณปลายทาง (สองทิศ)' : sg.normal ? '  ทิศปกติของราง' : '  ทิศสวน (วิ่งผิดทาง)') +
            '  ราง ' + sg.side + '  CH ' + SPc.fmtCh(sg.ch) + '  (FALKO s_' + sg.id + ')');
          s('line', { x1: p[0], y1: p[1], x2: p[0], y2: ly, stroke: col, 'stroke-width': 1.2 * u }, grp);
          s('line', { x1: p[0], y1: ly, x2: p[0] + d * 4 * u, y2: ly, stroke: col, 'stroke-width': 1.2 * u }, grp);
          s('circle', { cx: p[0] + d * 7 * u, cy: ly, r: 3.2 * u, fill: sg.normal ? col : cCv, stroke: col, 'stroke-width': 1.3 * u }, grp);
          s('path', { d: 'M' + (p[0] + d * 11 * u) + ' ' + (ly - 3 * u) + 'l' + (d * 4 * u) + ' ' + (3 * u) + 'l' + (-d * 4 * u) + ' ' + (3 * u) + 'z', fill: col }, grp);
          if (opts.names && k >= 1.8) s('text', { x: p[0] + d * 17 * u, y: ly + 3 * u, 'text-anchor': eb ? 'start' : 'end', 'font-size': 8.5 * u, 'font-weight': 600, fill: col, 'font-family': mono }, grp, sg.name || 'S' + sg.id);
        });
      }

      /* ---------- ป้ายทิศบนรางหลัก ---------- */
      var marks = [CX(SPd ? 60 : 0), CX(SPd.stations.RKH + 2000), CX(SPd.stations.BTC + 3000), CX(SPd.end - 260)];
      marks.forEach(function (mx, i) {
        if (!inView(mx, mx)) return;
        s('text', { x: mx, y: yEB + 15 * u, 'text-anchor': 'middle', 'font-size': 10 * u, 'font-weight': 700, fill: cEB() }, layers.labels, 'EB ▶');
        s('text', { x: mx, y: yWB - 7 * u, 'text-anchor': 'middle', 'font-size': 10 * u, 'font-weight': 700, fill: cWB() }, layers.labels, '◀ WB');
      });

      /* ---------- ป้ายสถานี + CH ---------- */
      var byStation = {};
      Object.keys(g.plats).forEach(function (name) { var p = g.plats[name], kk = p.station || name; (byStation[kk] = byStation[kk] || []).push(p); });
      var lastLab = -1e9, stagger = 0;
      Object.keys(byStation).sort(function (a, c) { return ((SPd.stations[a] != null ? SPd.stations[a] : 5280) - (SPd.stations[c] != null ? SPd.stations[c] : 5280)); }).forEach(function (code) {
        var ps = byStation[code], x0 = Math.min.apply(null, ps.map(function (p) { return X(p.x0); })), x1 = Math.max.apply(null, ps.map(function (p) { return X(p.x1); }));
        var isDepot = code === 'DP1', ch = SPd && SPd.stations[code];
        var cx = ch != null ? CX(ch) : (x0 + x1) / 2;
        // สถานีที่อยู่ใกล้กันมากบนจอ (เช่น PTH/RPR ตอนดูทั้งเส้น) วางป้ายสลับระดับไม่ให้ทับกัน
        if (!isDepot) { stagger = cx - lastLab < 96 ? (stagger ? 0 : 1) : 0; lastLab = cx; }
        var y = isDepot ? Y(b.y0) - 8 * u : PADT - 26 + stagger * 22;
        var w = (code.length * 9 + 16) * u, grp = s('g', {}, layers.labels), st = FALKO.data.stationByCode(code);
        s('title', {}, grp, st ? st.code + ' ' + st.nameTh + ' (' + st.name + ')  CH. ' + (ch != null ? SPc.fmtCh(ch) : '') + '  ชานชาลา: ' + ps.map(function (p) { return p.name; }).join(', ') : 'Depot DP1');
        s('rect', { x: cx - w / 2, y: y - 13 * u, width: w, height: 20 * u, rx: 6 * u, fill: cCv, stroke: cSt, 'stroke-width': 1.6 * u }, grp);
        s('text', { x: cx, y: y + 2 * u, 'text-anchor': 'middle', 'font-size': 12 * u, 'font-weight': 700, fill: cTx }, grp, isDepot ? 'Depot' : code);
        if (ch != null && (k >= 1.6 || true)) s('text', { x: cx, y: y - 17 * u, 'text-anchor': 'middle', 'font-size': 8.5 * u, fill: cMu, 'font-family': mono }, grp, 'CH. ' + SPc.fmtCh(ch));
        if (!isDepot) s('line', { x1: cx, y1: y + 7 * u, x2: cx, y2: Math.min(yEB, Y(b.y0)) - 2 * u, stroke: cSt, 'stroke-width': u, 'stroke-dasharray': (2 * u) + ' ' + (3 * u), opacity: .5 }, grp);
      });

      /* ---------- TSR ---------- */
      if (opts.tsr) (scene.tsrs || []).forEach(function (t) {
        var x0 = CX(t.from), x1 = CX(t.to); if (!inView(x0, x1)) return;
        var col = D.cssVar('--c-crit'), grp = s('g', {}, layers.tsr);
        s('title', {}, grp, 'TSR ' + t.speed + ' km/h  ทิศ ' + t.dir + '  CH ' + SPc.fmtCh(t.from) + ' - ' + SPc.fmtCh(t.to) + (t.note ? '  ' + t.note : ''));
        var ys = t.dir === 'EB' ? [yEB, yEB] : t.dir === 'WB' ? [yWB, yWB] : [yEB, yWB];
        var y0 = ys[0] - 10 * u, y1 = ys[1] + 10 * u, wx = Math.max(x1 - x0, 6 * u);
        s('rect', { x: x0 - (wx === 6 * u ? 3 * u : 0), y: y0, width: wx, height: y1 - y0, fill: col, 'fill-opacity': .08, stroke: col, 'stroke-width': 1.8 * u, rx: 2 * u }, grp);
        s('text', { x: x0 + wx / 2, y: y0 - 4 * u, 'text-anchor': 'middle', 'font-size': 10 * u, 'font-weight': 700, fill: col }, grp, t.speed + 'km/h');
        if (t.note && k >= 1.5) s('text', { x: x0 + wx / 2, y: y0 - 15 * u, 'text-anchor': 'middle', 'font-size': 8.5 * u, fill: col }, grp, t.note);
      });
    }

    /* ซูมแกน x รอบตำแหน่ง px (พิกัด SVG) */
    function zoom(f, px) {
      if (px == null) px = W / 2;
      var mx = zx0 + (px - PADX) / sx(), span = Math.max((b.x1 - b.x0) / 80, Math.min(b.x1 - b.x0, (zx1 - zx0) / f));
      var ratio = (mx - zx0) / (zx1 - zx0);
      zx0 = mx - span * ratio; zx1 = zx0 + span; clamp(); rescale();
    }
    /* ซูมไปที่ chainage (ปุ่มสถานี) */
    function zoomTo(ch, f) {
      var mx = SPc ? SPc.chainageToX(ch) : 0, span = (b.x1 - b.x0) / (f || 8);
      zx0 = mx - span / 2; zx1 = mx + span / 2; clamp(); rescale(true);
    }
    function pan(dPx) { var d = dPx / sx(); zx0 -= d; zx1 -= d; clamp(); rescale(true); }
    var rsTimer;
    function rescale(now) {
      scene.k = (b.x1 - b.x0) / (zx1 - zx0);
      clearTimeout(rsTimer);
      var go = function () { drawBase(); if (scene.onZoom) scene.onZoom(); };
      if (now) go(); else rsTimer = setTimeout(go, 30);
    }
    function clamp() { var span = zx1 - zx0; if (zx0 < b.x0) { zx0 = b.x0; zx1 = zx0 + span; } if (zx1 > b.x1) { zx1 = b.x1; zx0 = zx1 - span; } }
    function full() { zx0 = b.x0; zx1 = b.x1; rescale(true); }
    function clientToSvg(ev) {
      var r = svg.getBoundingClientRect();
      var sc = Math.min(r.width / vb[2], r.height / vb[3]), ox = (r.width - vb[2] * sc) / 2, oy = (r.height - vb[3] * sc) / 2;
      return [vb[0] + (ev.clientX - r.left - ox) / sc, vb[1] + (ev.clientY - r.top - oy) / sc];
    }
    function toModel(px, py) { return [zx0 + (px - PADX) / sx(), b.y0 + (py - PADT) / sy]; }
    function pxScale() { var r = svg.getBoundingClientRect(); return Math.min(r.width / vb[2], r.height / vb[3]) || 1; }
    function modelScale() { return { sx: sx(), sy: sy }; }

    svg.addEventListener('wheel', function (ev) { ev.preventDefault(); var p = clientToSvg(ev); zoom(ev.deltaY < 0 ? 1.25 : 0.8, p[0]); }, { passive: false });
    var drag = null, panRaf = null;
    svg.addEventListener('pointerdown', function (ev) { if (ev.button !== 0) return; drag = { x: ev.clientX, y: ev.clientY, z0: zx0, z1: zx1, moved: false }; });
    svg.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true; svg.style.cursor = 'grabbing';
      var d = dx / pxScale() / sx(); zx0 = drag.z0 - d; zx1 = drag.z1 - d; clamp();
      if (!panRaf) panRaf = requestAnimationFrame(function () { panRaf = null; rescale(true); });
    });
    window.addEventListener('pointerup', function () { if (drag) { scene.wasDrag = drag.moved; drag = null; svg.style.cursor = ''; } });

    var scene = { svg: svg, layers: layers, P: P, X: X, Y: Y, CX: CX, W: W, H: H, graph: g, zoom: zoom, zoomTo: zoomTo, full: full, clientToSvg: clientToSvg,
                  toModel: toModel, pxScale: pxScale, modelScale: modelScale, pan: pan, redraw: drawBase, wasDrag: false, s: s, k: 1, u: 1, onZoom: null, tsrs: [] };
    scenes.push(scene);
    window.addEventListener('resize', function () { if (host.offsetParent) { drawBase(); if (scene.onZoom) scene.onZoom(); } });
    drawBase();
    return scene;
  }

  /* polyline ของ node -> สตริง points ที่เลื่อนแนวตั้ง off px */
  function points(sc, nodes, off) {
    var out = [], last = null; off = off || 0;
    nodes.forEach(function (n) { var p = sc.P(n), k = p[0].toFixed(1) + ',' + (p[1] + off).toFixed(1); if (k !== last) out.push(k); last = k; });
    return out.join(' ');
  }

  function setOpt(key, val) {
    opts[key] = val;
    try { localStorage.setItem('falko-sim.topo.opts', JSON.stringify(opts)); } catch (e) { /* ข้าม */ }
    scenes.forEach(function (sc) { sc.redraw(); if (sc.onZoom) sc.onZoom(); });
  }
  function setTsrs(list) { scenes.forEach(function (sc) { sc.tsrs = list || []; }); }

  return { create: create, points: points, opts: opts, setOpt: setOpt, setTsrs: setTsrs };
})();
