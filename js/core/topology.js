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
    var cands = [code + '_' + (nodeType === 'express' ? 'EXPRESS' : 'CITY') + '_' + dir, code + '_' + dir, code + '_CITY_' + dir];
    return cands.find(function (c) { return g.plats[c]; }) || null;
  }

  /* ชานชาลาตามลำดับของ Line (สถานีจอดใช้รางตามชนิดสาย, สถานีที่วิ่งผ่านใช้รางหลัก) */
  function linePlatforms(lineId, dir, model) {
    var Ld = FALKO.core.expand.lineDef(lineId, model);
    return FALKO.core.expand.path(lineId, dir, model).map(function (p) { return platformName(p.st, dir, p.pass ? 'main' : Ld.nodeType); });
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
   * opts.startEdge = ขอบที่มาถึง from (กันถอยกลับ), opts.avoidReverse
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
        if (inE && e.i === inE.i) return;                                  // ห้ามถอยกลับทางเดิม
        if (inE && inE.t === 'w' && e.t === 'w' && inE.id === e.id) return; // ห้ามเลี้ยวจากขาประแจหนึ่งไปอีกขา
        var nx = e.a === cur.n ? e.b : e.a, nk = key(nx, e.i), nd = cur.d + e.len;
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

  return { build: build, shortest: shortest, platformsOnPath: platformsOnPath, routeThrough: routeThrough, pointAlong: pointAlong,
           nearestNode: nearestNode, platformName: platformName, linePlatforms: linePlatforms, stationOfPlatform: stationOfPlatform };
})();
