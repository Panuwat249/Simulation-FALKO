/*
 * core/topology.js  กราฟรางจริงจาก data/topology.js (ไม่แตะ DOM)
 * ------------------------------------------------------------
 * ใช้ทำ 3 อย่าง:
 *   1. หาเส้นทางสั้นที่สุดระหว่าง node บนราง (เหมือน FALKO Timetable > Insert Line ที่คลิกจุดผ่านแล้ว
 *      โปรแกรมคำนวณเส้นทางระหว่างจุดให้) โดยห้ามเลี้ยวผิดทางที่ประแจ (ขา1 <-> ขา2) และห้ามถอยกลับ
 *   2. หาว่าเส้นทางผ่านชานชาลาไหนบ้าง -> แปลงเป็นสถานีที่จอด (Line / LINEDEF)
 *   3. ให้ตำแหน่งบนแผนผังของเส้นทางระหว่างชานชาลา (ใช้วาด Line และ Animation บนรางจริง)
 */
FALKO.core.topology = (function () {
  var G = null;

  function build() {
    if (G) return G;
    var T = FALKO.data.topology;
    var edges = T.edges.map(function (e, i) { return { i: i, a: e[0], b: e[1], t: e[2], id: e[3], len: Math.max(e[4], 0.5), v: e[5] }; });
    var adj = {};
    edges.forEach(function (e) { (adj[e.a] = adj[e.a] || []).push(e); (adj[e.b] = adj[e.b] || []).push(e); });
    // ชานชาลา -> ขอบและ node
    var plats = {}, edgePlat = {};
    Object.keys(T.platforms).forEach(function (name) {
      var p = T.platforms[name], gs = {}, ss = {};
      p.g.forEach(function (x) { gs[x] = 1; }); p.s.forEach(function (x) { ss[x] = 1; });
      var es = edges.filter(function (e) { return (e.t === 'g' && gs[e.id]) || (e.t === 's' && ss[e.id]); });
      var ns = {}; es.forEach(function (e) { ns[e.a] = 1; ns[e.b] = 1; edgePlat[e.i] = name; });
      var nodes = Object.keys(ns).map(Number);
      var xs = nodes.map(function (n) { return T.nodes[n][0]; }), ys = nodes.map(function (n) { return T.nodes[n][1]; });
      var cx = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, cy = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length;
      var mid = nodes.slice().sort(function (m, n) { return Math.abs(T.nodes[m][0] - cx) - Math.abs(T.nodes[n][0] - cx); })[0];
      plats[name] = { name: name, edges: es.map(function (e) { return e.i; }), nodes: nodes, mid: mid,
        x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y: cy, station: stationOfPlatform(name), dir: /_WB$/.test(name) ? 'WB' : 'EB', express: /EXPRESS/.test(name) };
    });
    var xs = [], ys = [];
    Object.keys(adj).forEach(function (n) { xs.push(T.nodes[n][0]); ys.push(T.nodes[n][1]); });
    G = { edges: edges, adj: adj, plats: plats, edgePlat: edgePlat, nodes: T.nodes, switches: T.switches,
          bounds: { x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) } };
    return G;
  }

  /* ชื่อชานชาลา FALKO -> รหัสสถานีในเว็ปนี้ (DP1 = depot) */
  function stationOfPlatform(name) {
    var m = /^([A-Z0-9]+?)(?:_CITY|_EXPRESS)?_(EB|WB)$/.exec(name);
    return m ? m[1] : null;
  }
  /* รหัสสถานี + ทิศ + ชนิดราง -> ชื่อชานชาลา FALKO */
  /* nodeType: 'city' | 'express' | 'main' (main = ชานชาลาบนรางหลัก ใช้กับสถานีที่ "วิ่งผ่าน") */
  function platformName(code, dir, nodeType) {
    var g = build();
    if (nodeType === 'main') {
      var mainY = dir === 'EB' ? 150000 : 200000;
      var c2 = [code + '_' + dir, code + '_CITY_' + dir, code + '_EXPRESS_' + dir].filter(function (c) { return g.plats[c]; });
      c2.sort(function (a, b) { return Math.abs(g.plats[a].y - mainY) - Math.abs(g.plats[b].y - mainY); });
      return c2[0] || null;
    }
    // สถานีปลายทาง: ใช้ชานชาลาเดียวกันทั้งขาเข้า-ขาออก (กลับหัวบนชานชาลา) ตามไฟล์จริงของ FALKO (CHW12_120, CHW1510851215)
    //   City : SVB เข้า/ออก SVB_CITY_WB (รางกลาง), PTH เข้า/ออก PTH_EB ; Express : SVB_EXPRESS_EB, MAS_EXPRESS_EB
    var TERM = { 'SVB|city': 'SVB_CITY_WB', 'PTH|city': 'PTH_EB', 'SVB|express': 'SVB_EXPRESS_EB', 'MAS|express': 'MAS_EXPRESS_EB' };
    var tp = TERM[code + '|' + (nodeType === 'express' ? 'express' : 'city')];
    if (tp && g.plats[tp]) return tp;
    var cands = [code + '_' + (nodeType === 'express' ? 'EXPRESS' : 'CITY') + '_' + dir, code + '_' + dir, code + '_CITY_' + dir];
    return cands.find(function (c) { return g.plats[c]; }) || null;
  }

  /* ชานชาลาตามลำดับของ Line (สถานีจอดใช้รางตามชนิดสาย, สถานีที่วิ่งผ่านใช้รางหลัก) */
  function linePlatforms(lineId, dir, model) {
    var Ld = FALKO.core.expand.lineDef(lineId, model);
    var drawn = viaStationPlatforms(Ld, dir);
    return FALKO.core.expand.path(lineId, dir, model).map(function (p) {
      return (drawn && drawn[p.st]) || platformName(p.st, dir, p.pass ? 'main' : Ld.nodeType);
    });
  }

  /* ---------- เส้นทางที่ผู้ใช้ลากเอง (LINEDEF ... VIA / VIAWB) ---------- */
  /* เส้นทางผ่านจุด (node) ตามลำดับ ต่อกันโดยไม่ถอยกลับ -> { nodes, edges, len, segs:[...] } */
  var viaCache = {};
  function routeVia(points) {
    if (!points || points.length < 2) return null;
    var key = points.join(',');
    if (viaCache[key]) return viaCache[key];
    var nodes = [points[0]], edges = [], len = 0, segs = [], lastEdge = null;
    for (var i = 1; i < points.length; i++) {
      var p = shortest(points[i - 1], points[i], { startEdge: lastEdge }) || shortest(points[i - 1], points[i]);
      if (!p) return null;
      segs.push(p); nodes = nodes.concat(p.nodes.slice(1)); edges = edges.concat(p.edges); len += p.len; lastEdge = p.lastEdge;
    }
    return (viaCache[key] = { nodes: nodes, edges: edges, len: len, segs: segs });
  }
  /* สถานี -> ชานชาลาที่เส้นทางที่ลากผ่านจริง (ทิศนั้น) หรือ null ถ้าไม่ได้ลากไว้ */
  function viaStationPlatforms(Ld, dir) {
    var pts = Ld && Ld.via && Ld.via[dir];
    if (!pts) return null;
    var list = viaStations(pts); if (!list) return null;
    var out = {};
    list.forEach(function (x) { if (!out[x.code]) out[x.code] = x.plat; });
    return out;
  }
  /* สถานีตามลำดับที่เส้นทางผ่านจุด pts ผ่านจริง -> [{ code, plat }] (รวม depot DP1) | null
   * รวมชานชาลาที่จุดต้น/ปลายอยู่บนนั้นด้วย แม้เส้นทางไม่ได้วิ่งบนขอบชานชาลา */
  function viaStations(pts) {
    var r = routeVia(pts); if (!r) return null;
    var g = build(), seq = platformsOnPath(r.edges);
    function platAt(n) { return Object.keys(g.plats).filter(function (pn) { return stationOfPlatform(pn) && g.plats[pn].nodes.indexOf(n) >= 0; })[0]; }
    var a = platAt(pts[0]), b = platAt(pts[pts.length - 1]);
    if (a && seq.indexOf(a) < 0) seq.unshift(a);
    if (b && seq.indexOf(b) < 0) seq.push(b);
    var out = [];
    seq.forEach(function (pn) { var c = stationOfPlatform(pn); if (!c) return; if (!out.length || out[out.length - 1].code !== c) out.push({ code: c, plat: pn }); });
    return out;
  }
  /* ชานชาลาของสถานี code สำหรับ Line นั้น (ใช้กับ animation / export / speed profile) */
  function stationPlatform(model, lineId, dir, code, pass) {
    if (code === 'DP1') return 'DP1_' + dir;
    var Ld = lineId ? FALKO.core.expand.lineDef(lineId, model) : null;
    var drawn = viaStationPlatforms(Ld, dir);
    return (drawn && drawn[code]) || platformName(code, dir, pass ? 'main' : (Ld ? Ld.nodeType : 'city'));
  }
  /* เส้นทางบนแผนผังของ Line ทั้งเส้น: ใช้เส้นที่ลากเองถ้ามี ไม่งั้นผ่านชานชาลาตามลำดับ */
  function lineRoute(lineId, dir, model) {
    var Ld = FALKO.core.expand.lineDef(lineId, model);
    if (Ld.via && Ld.via[dir]) { var r = routeVia(Ld.via[dir]); if (r) return { nodes: r.nodes, edges: r.edges, len: r.len, drawn: true }; }
    var plats = linePlatforms(lineId, dir, model).filter(Boolean), rt = routeThrough(plats);
    return rt ? { nodes: rt.nodes, edges: rt.edges, len: rt.len, drawn: false } : null;
  }
  /* ช่วงเส้นทางระหว่างสถานี codeA -> codeB ของ Line (ใช้วิ่ง animation)
   * มีเส้นที่ลากเอง (VIA) -> ตัดเฉพาะช่วงจากเส้นที่ลากจริง (ผ่านประแจ/ทางข้ามตามที่ลาก)
   * ไม่มี / หาไม่เจอ -> เส้นทางสั้นที่สุดระหว่างกลางชานชาลา
   * คืน { nodes, len } | null */
  var legCache = {};
  function lineLeg(model, lineId, dir, codeA, codeB, passA, passB) {
    var pa = stationPlatform(model, lineId, dir, codeA, passA), pb = stationPlatform(model, lineId, dir, codeB, passB);
    var Ld = lineId ? FALKO.core.expand.lineDef(lineId, model) : null, pts = Ld && Ld.via && Ld.via[dir];
    if (pts && pa && pb) {
      var key = pts.join(',') + '|' + pa + '>' + pb;
      if (legCache[key] !== undefined) { if (legCache[key]) return legCache[key]; }
      else {
        var r = routeVia(pts), g = build(), out = null;
        if (r) {
          var ia = idxOnRoute(r.nodes, g.plats[pa], 0), ib = ia < 0 ? -1 : idxOnRoute(r.nodes, g.plats[pb], ia + 1);
          if (ia >= 0 && ib > ia) out = { nodes: r.nodes.slice(ia, ib + 1), len: 0, drawn: true };
        }
        legCache[key] = out;
        if (out) return out;
      }
    }
    var rt = pa && pb ? routeThrough([pa, pb]) : null;
    return rt ? { nodes: rt.nodes, len: rt.len, drawn: false } : null;
  }
  /* ตำแหน่ง (index) บนเส้นทางที่อยู่บนชานชาลา plat ใกล้กลางชานชาลาที่สุด เริ่มค้นจาก from */
  function idxOnRoute(nodes, plat, from) {
    if (!plat) return -1;
    var g = build(), mx = g.nodes[plat.mid][0], best = -1, bd = Infinity, seen = false;
    for (var i = from; i < nodes.length; i++) {
      if (plat.nodes.indexOf(nodes[i]) >= 0) { seen = true; var d = Math.abs(g.nodes[nodes[i]][0] - mx); if (d < bd) { bd = d; best = i; } }
      else if (seen) break;     // ออกจากชานชาลาแล้ว
    }
    return best;
  }
  /* จุดอ้างอิงเริ่มต้นสำหรับแก้เส้นทาง (กลางชานชาลาของทุกสถานีที่จอด) */
  function defaultWaypoints(lineId, dir, model) {
    var Ld = FALKO.core.expand.lineDef(lineId, model);
    if (Ld.via && Ld.via[dir]) return Ld.via[dir].slice();
    var g = build(), path = FALKO.core.expand.path(lineId, dir, model), plats = linePlatforms(lineId, dir, model);
    return plats.map(function (pn, i) { return path[i].pass || !g.plats[pn] ? null : g.plats[pn].mid; }).filter(function (x) { return x != null; });
  }

  /* --- binary heap เล็ก ๆ สำหรับ Dijkstra --- */
  function Heap() { this.a = []; }
  Heap.prototype.push = function (x) { var a = this.a; a.push(x); var i = a.length - 1; while (i > 0) { var p = (i - 1) >> 1; if (a[p].d <= a[i].d) break; var t = a[p]; a[p] = a[i]; a[i] = t; i = p; } };
  Heap.prototype.pop = function () {
    var a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l].d < a[m].d) m = l; if (r < a.length && a[r].d < a[m].d) m = r; if (m === i) break; var t = a[m]; a[m] = a[i]; a[i] = t; i = m; } }
    return top;
  };

  /*
   * เส้นทางสั้นที่สุดจาก node from ไป node to
   * opts.startEdge = ขอบที่มาถึง from (กันถอยกลับ)
   * opts.reverseCost = ยอมให้กลับหัวกลางทางได้ โดยบวกระยะปรับ (ม.) ต่อครั้ง (ใช้สร้าง route การต่อของ FALKO)
   * opts.wrongWayCost = ตัวคูณระยะเมื่อวิ่งสวนทิศบนรางหลัก (ให้ route ของ FALKO วิ่งชิดขวาตามทิศรางเหมือนไฟล์จริง)
   * คืน { nodes:[...], edges:[edge idx...], len } หรือ null
   */
  function shortest(from, to, opts) {
    var g = build(); opts = opts || {};
    if (from === to) return { nodes: [from], edges: [], len: 0 };
    var key = function (n, e) { return n + ':' + (e == null ? '' : e); };
    var dist = {}, prev = {}, h = new Heap();
    var k0 = key(from, opts.startEdge);
    dist[k0] = 0; h.push({ d: 0, n: from, e: opts.startEdge == null ? null : opts.startEdge, k: k0 });
    var goal = null;
    while (h.a.length) {
      var cur = h.pop();
      if (cur.d > dist[cur.k]) continue;
      if (cur.n === to) { goal = cur; break; }
      var inE = cur.e == null ? null : g.edges[cur.e];
      (g.adj[cur.n] || []).forEach(function (e) {
        var extra = 0;
        if (inE && e.i === inE.i) {                                        // ห้ามถอยกลับทางเดิม
          if (!opts.reverseCost) return;                                   // ...ยกเว้นยอมให้กลับหัว (route ของ FALKO) โดยคิดค่าปรับ
          extra = opts.reverseCost;
        }
        if (inE && inE.t === 'w' && e.t === 'w' && inE.id === e.id) return; // ห้ามเลี้ยวจากขาประแจหนึ่งไปอีกขา
        var nx = e.a === cur.n ? e.b : e.a;
        // opts.wrongWayCost = วิ่งสวนทิศบนรางหลัก (ราง EB y=150000 ไปทางตะวันตก / ราง WB y=200000 ไปทางตะวันออก)
        //   คิดระยะเป็น x เท่า : ทางนั้นไม่มีสัญญาณ/overlap ของทิศสวน FALKO จำลองไม่ได้ ("no overlap at the stopping point")
        if (opts.wrongWayCost) {
          var P = g.nodes[cur.n], Q = g.nodes[nx];
          if (P[1] === Q[1] && ((P[1] === 150000 && Q[0] < P[0]) || (P[1] === 200000 && Q[0] > P[0]))) extra += e.len * (opts.wrongWayCost - 1);
        }
        var nk = key(nx, e.i), nd = cur.d + e.len + extra;
        if (dist[nk] == null || nd < dist[nk]) { dist[nk] = nd; prev[nk] = cur.k; h.push({ d: nd, n: nx, e: e.i, k: nk }); }
      });
    }
    if (!goal) return null;
    var nodes = [], edges = [], k = goal.k;
    while (k != null) {
      var parts = k.split(':'); nodes.unshift(+parts[0]); if (parts[1] !== '') edges.unshift(+parts[1]);
      k = prev[k];
    }
    if (opts.startEdge != null) edges.shift();
    return { nodes: nodes, edges: edges, len: goal.d, lastEdge: goal.e };
  }

  /* ชานชาลาที่เส้นทางผ่าน (ตามลำดับ ไม่ซ้ำติดกัน) */
  function platformsOnPath(edgeIdxs) {
    var g = build(), out = [];
    edgeIdxs.forEach(function (i) { var p = g.edgePlat[i]; if (p && out[out.length - 1] !== p) out.push(p); });
    return out;
  }

  /* เส้นทางผ่านชานชาลาตามลำดับ (ใช้วาด Line / Animation)
   * คืน { nodes, edges, len, legs:[{from, to, nodes, len}] } */
  var cache = {};
  function routeThrough(platNames) {
    var ck = platNames.join('>');
    if (cache[ck]) return cache[ck];
    var g = build(), legs = [], all = [], allE = [], total = 0, lastEdge = null;
    for (var i = 0; i + 1 < platNames.length; i++) {
      var a = g.plats[platNames[i]], b = g.plats[platNames[i + 1]];
      if (!a || !b) return null;
      var p = shortest(a.mid, b.mid, { startEdge: lastEdge });
      if (!p) p = shortest(a.mid, b.mid);
      if (!p) return null;
      legs.push({ from: platNames[i], to: platNames[i + 1], nodes: p.nodes, len: p.len });
      all = all.concat(all.length ? p.nodes.slice(1) : p.nodes); allE = allE.concat(p.edges); total += p.len;
      lastEdge = p.lastEdge;
    }
    return (cache[ck] = { nodes: all, edges: allE, len: total, legs: legs });
  }

  /* ตำแหน่ง (x,y) บน polyline ของ node ที่สัดส่วน f (0..1) ตามความยาวบนแผนผัง */
  function pointAlong(nodes, f) {
    var g = build(), N = g.nodes, segs = [], tot = 0;
    for (var i = 1; i < nodes.length; i++) { var p = N[nodes[i - 1]], q = N[nodes[i]], d = Math.hypot(q[0] - p[0], q[1] - p[1]); segs.push(d); tot += d; }
    if (!tot) return { x: N[nodes[0]][0], y: N[nodes[0]][1], ang: 0 };
    var want = Math.max(0, Math.min(1, f)) * tot;
    for (var k = 0; k < segs.length; k++) {
      if (want <= segs[k] || k === segs.length - 1) {
        var a = N[nodes[k]], b = N[nodes[k + 1]], t = segs[k] ? Math.min(1, want / segs[k]) : 0;
        return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }
      want -= segs[k];
    }
  }

  /* node ที่ใกล้จุด (x,y) ที่สุด (พิกัดแผนผัง) */
  function nearestNode(x, y, sx, sy) {
    var g = build(), best = null, bd = Infinity;
    sx = sx || 1; sy = sy || 1;
    Object.keys(g.adj).forEach(function (n) { var p = g.nodes[n], d = Math.hypot((p[0] - x) * sx, (p[1] - y) * sy); if (d < bd) { bd = d; best = +n; } });
    return { node: best, dist: bd };
  }

  /* ชานชาลา -> ชื่อตาราง siding ใน Speed Profile (null = อยู่บนรางหลัก)
   *   ลูปนอกฝั่ง EB (y < 150000) / ฝั่ง WB (y > 200000) ที่ HUM, SVB ; รางกลาง (ชานชาลา Express) ที่ MAS */
  function sidingKey(pn, dir) {
    var g = build(), p = pn && g.plats[pn]; if (!p) return null;
    var c = p.station, y = p.y;
    if ((c === 'HUM' || c === 'SVB') && y < 150000) return c + '_CITY_EB';
    if ((c === 'HUM' || c === 'SVB') && y > 200000) return c + '_CITY_WB';
    if (c === 'MAS' && y > 150000 && y < 200000) return 'MAS_EXPRESS_' + dir;
    return null;
  }

  /* ฝั่งของราง จากพิกัด y: รางหลัก EB = 150000, WB = 200000 */
  function sideOfY(y) { return y === 150000 ? 'EB' : y === 200000 ? 'WB' : y < 150000 ? 'N' : y > 200000 ? 'S' : 'M'; }

  /*
   * สัญญาณจากไฟล์ .geo พร้อมทิศที่ควบคุม (EB / WB), ปกติหรือสวนทาง, chainage และชื่อจากแบบ Visio
   * -> [{ id, node, toNode, dir:'EB'|'WB', normal:bool, side, ch, name }]
   */
  var sigCache = null;
  function signals() {
    if (sigCache) return sigCache;
    var g = build(), N = g.nodes, SPc = FALKO.core.speedProfile, ref = (FALKO.data.layoutRef && FALKO.data.layoutRef.signals) || [];
    var used = {};
    var list = (FALKO.data.topology.signals || []).map(function (s) {
      var a = N[s[1]], b = N[s[2]], dir = b[0] >= a[0] ? 'EB' : 'WB', side = sideOfY(a[1]);
      var ch = SPc ? SPc.xToChainage(a[0]) : null;
      // flag: 1 = ทิศปกติของราง, -1 = ทิศสวน, 0 = siding, 2 = สัญญาณบริเวณปลายทาง (ใช้ได้ทั้งสองทิศ) -> ปกติเมื่อทิศตรงกับราง
      var normal = s[3] === 1 || s[3] === 0 || (s[3] === 2 && (side !== 'EB' && side !== 'WB' || dir === side));
      return { id: s[0], node: s[1], toNode: s[2], dir: dir, normal: normal, flag: s[3], side: side, ch: ch, name: null };
    });
    // ตั้งชื่อ: สัญญาณหลัก (H/S) ฝั่งเดียวกันที่ใกล้ที่สุดภายใน 150 m ก่อน แล้วค่อยป้าย block F ภายใน 60 m
    [['^[HS]', 150], ['^F', 60]].forEach(function (rule) {
      var re = new RegExp(rule[0]);
      list.forEach(function (s) {
        if (s.name || s.ch == null) return;
        var best = null, bd = rule[1];
        ref.forEach(function (r) {
          if (!re.test(r[0]) || used[r[0]] || r[2] !== s.side) return;
          var d = Math.abs(r[1] - s.ch); if (d < bd) { bd = d; best = r; }
        });
        if (best) { s.name = best[0]; used[best[0]] = 1; }
      });
    });
    sigCache = list;
    return list;
  }
  /* ประแจ: [{ id, node, ch, side, name }] */
  var ptCache = null;
  function points() {
    if (ptCache) return ptCache;
    var g = build(), N = g.nodes, SPc = FALKO.core.speedProfile, ref = (FALKO.data.layoutRef && FALKO.data.layoutRef.points) || [], used = {};
    ptCache = g.switches.map(function (w) {
      var p = N[w[1]], ch = SPc ? SPc.xToChainage(p[0]) : null, best = null, bd = 150;
      ref.forEach(function (r) { if (used[r[0]] || ch == null) return; var d = Math.abs(r[1] - ch); if (d < bd) { bd = d; best = r; } });
      if (best) used[best[0]] = 1;
      return { id: w[0], node: w[1], ch: ch, side: sideOfY(p[1]), name: best ? best[0] : 'W' + w[0] };
    });
    return ptCache;
  }

  return { build: build, shortest: shortest, signals: signals, points: points, sideOfY: sideOfY, platformsOnPath: platformsOnPath, routeThrough: routeThrough, pointAlong: pointAlong,
           nearestNode: nearestNode, platformName: platformName, linePlatforms: linePlatforms, stationOfPlatform: stationOfPlatform,
           routeVia: routeVia, lineLeg: lineLeg, viaStations: viaStations, stationPlatform: stationPlatform, lineRoute: lineRoute, defaultWaypoints: defaultWaypoints, sidingKey: sidingKey };
})();
