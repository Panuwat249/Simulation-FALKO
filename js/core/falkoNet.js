/*
 * core/falkoNet.js  โครงข่ายเส้นทางแบบ FALKO สำหรับไฟล์ .PFD / .exp_pfd / .FPL
 * ------------------------------------------------------------
 * ถอดจากไฟล์จริง แผนปัจจุบัน/CHW12_120/CHW12_120.PFD (เปิดใน FALKO ได้):
 *
 *   V 4
 *   r <ชื่อ route> 0 0 <สี> 0          route = ลำดับ node บนราง (ARL_Mainline.geo)
 *    <จำนวน node>                        ชื่อ route = <node ต้น>-<node ปลาย>-<ลำดับ>
 *    <node x10 ต่อบรรทัด> ...            route มีการกลับหัวในตัวได้ (เช่น 206 2027 2101 1636 207)
 *   d DP1 1 20 3600 278 278 0 0 <y>      depot (node 278)
 *   l <Line> <สี> <จำนวน route> <route...>   Line = route ต่อกันระหว่าง "จุดจอด" ของแต่ละสถานี
 *    <route ต่อ (4 ต่อบรรทัด)>
 *    0 0 0 SARL $ <y>
 *   v <A>-><B> <A> <B> <กลับหัวที่สถานีเดียวกัน 1/0> 1 <route>   การต่อ Line->Line และ depot<->Line
 *   M <Set> <La+Lb | La;Lb> 1 <offset> 1 <เวลากลับหัว> <จำนวน Line> <Line...> <y>
 *                                        Set ที่ .FPL อ้างถึง (f <trip> M0 ...) ถ้าไม่มี FALKO แจ้ง "Path 'M0' unknown"
 *
 * จุดจอด (stop node) ของชานชาลา = node ที่สองนับจากปลายชานชาลาด้านทิศที่วิ่ง
 *   (PTH_EB: EB=6, WB=1280 ; SVB_CITY_WB: EB=206, WB=207 ; ตรงกับไฟล์จริง)
 * การต่อ depot: ทางเข้า-ออก DP1 ต่อฝั่ง MAS/PTH เท่านั้น จึงกลับหัวที่ PTH (เหมือน scheduling.depotRuns)
 */
FALKO.core.falkoNet = (function () {
  var TP = FALKO.core.topology, E = FALKO.core.expand;
  var COLORS = ['schwarz', 'blau', 'gelb', 'gruen', 'rot', 'orange'];
  // 278 = ทางเข้า/ออก depot ; 318 = จุดกลับหัวหน้า depot (สัญญาณ H6041) ที่ไฟล์จริงใช้กับเที่ยว depot <-> SVB
  var DEPOT_NODE = 278, DEPOT_REV = 318, PTH_REV = 'PTH_EB';

  /* node จุดจอดของชานชาลา pn เมื่อวิ่งทิศ dir */
  function stopNode(pn, dir) {
    var g = TP.build(), p = g.plats[pn]; if (!p) return null;
    var ns = p.nodes.slice().sort(function (a, b) { return g.nodes[a][0] - g.nodes[b][0]; });
    if (ns.length < 2) return ns[0];
    return dir === 'EB' ? ns[ns.length - 2] : ns[1];
  }
  function heading(nodes) {
    var g = TP.build(), n = nodes.length; if (n < 2) return null;
    var dx = g.nodes[nodes[n - 1]][0] - g.nodes[nodes[n - 2]][0];
    return dx > 0 ? 'EB' : dx < 0 ? 'WB' : null;
  }
  /* ต่อเส้นทางผ่านจุด pts (กลับหัวได้ที่แต่ละจุด และกลางทางเมื่อจำเป็น เช่น ออกจากลูปนอกที่ SVB)
   * ถ้าถึงจุดสุดท้ายผิดทิศ ให้วิ่งไปจุดจอดอีกด้านของชานชาลาแล้วกลับหัว */
  // route ของ FALKO วิ่งชิดขวาตามทิศราง (สวนทิศคิดระยะ 8 เท่า) กลับหัวกลางทางเฉพาะเมื่อจำเป็น
  var FWD = { wrongWayCost: 8 }, REV = { reverseCost: 3000, wrongWayCost: 8 };
  function sp(a, b) { return TP.shortest(a, b, FWD) || TP.shortest(a, b, REV); }
  function chain(pts, endDir, endPlat) {
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      if (pts[i] === out[out.length - 1]) continue;
      var p = sp(out[out.length - 1], pts[i]); if (!p) return null;
      out = out.concat(p.nodes.slice(1));
    }
    if (endDir && endPlat && heading(out) && heading(out) !== endDir) {
      var opp = stopNode(endPlat, endDir === 'EB' ? 'WB' : 'EB'), last = out[out.length - 1];
      var a = sp(last, opp), b = a && sp(opp, last);
      if (a && b) out = out.concat(a.nodes.slice(1), b.nodes.slice(1));
    }
    return out.length > 1 ? out : null;
  }

  function build(model) {
    var LN = E.lineNames(model), routes = [], byKey = {}, lines = [], conns = [], sets = [];
    function addRoute(nodes, color) {
      var key = nodes.join(' ');
      if (byKey[key]) return byKey[key];
      var base = nodes[0] + '-' + nodes[nodes.length - 1] + '-', k = 0;
      while (routes.some(function (r) { return r.name === base + k; })) k++;
      var r = { name: base + k, nodes: nodes, color: color || COLORS[routes.length % COLORS.length] };
      routes.push(r); byKey[key] = r.name;
      return r.name;
    }

    /* ---------- Lines ---------- */
    model.trips.forEach(function (t, i) {
      ['EB', 'WB'].forEach(function (dir) {
        var name = LN[i][dir]; if (!name) return;
        var path = E.path(t.line, dir, model);
        var stations = path.map(function (x) { return { code: x.st, pass: x.pass, plat: TP.stationPlatform(model, t.line, dir, x.st, x.pass) }; });
        var stops = stations.map(function (s) { return stopNode(s.plat, dir); });
        var color = COLORS[lines.length % COLORS.length], rnames = [], last = null, ok = true;
        for (var k = 0; k + 1 < stops.length; k++) {
          if (stops[k] == null || stops[k + 1] == null) { ok = false; break; }
          var p = TP.shortest(stops[k], stops[k + 1], { startEdge: last, wrongWayCost: 8 }) || TP.shortest(stops[k], stops[k + 1], FWD);
          if (!p) { ok = false; break; }
          rnames.push(addRoute(p.nodes, color)); last = p.lastEdge;
        }
        if (!ok || !rnames.length) return;
        lines.push({ name: name, trip: t, tripIdx: i, dir: dir, color: color, routes: rnames, stations: stations,
                     first: stops[0], last: stops[stops.length - 1], firstPlat: stations[0].plat, lastPlat: stations[stations.length - 1].plat,
                     firstSt: stations[0].code, lastSt: stations[stations.length - 1].code });
      });
    });

    /* ---------- การต่อ (v) ---------- */
    var pthRev = stopNode(PTH_REV, 'WB');   // 1280 : ปลายชานชาลา PTH ฝั่งตะวันตก (กลับหัว)
    function conn(name, from, to, flag, nodes) { if (nodes) conns.push({ name: name, from: from, to: to, flag: flag, route: addRoute(nodes) }); }
    function viaFor(st) { return st === 'PTH' ? pthRev : DEPOT_REV; }
    lines.forEach(function (L) {
      // ออกจาก depot ไปทาง MAS/PTH ก่อน (depot ต่อสายหลักฝั่งนี้เท่านั้น):
      //   Line เริ่มที่ PTH -> ไปปลายชานชาลา PTH แล้วขยับไปจุดจอดฝั่ง EB (วิ่งรางขาออก WB ตามทิศ)
      //   Line เริ่มที่อื่น (SVB, MAS, ...) -> กลับหัวที่ node 318 (สัญญาณ H6041) แบบไฟล์จริง CHW12_120 (route 278-207-0)
      conn('DP1->' + L.name, 'DP1', L.name, 0, chain([DEPOT_NODE, viaFor(L.firstSt), L.first], L.dir, L.firstPlat));
    });
    lines.forEach(function (A) {
      lines.forEach(function (B) {
        if (A === B) return;
        conn(A.name + '->' + B.name, A.name, B.name, A.lastSt === B.firstSt ? 1 : 0, chain([A.last, B.first], B.dir, B.firstPlat));
      });
      // เข้า depot: จาก PTH ตรงเข้า ; จากที่อื่นกลับหัวที่ node 318 แบบไฟล์จริง (route 206-278-0)
      var back = A.lastSt === 'PTH' ? [A.last, DEPOT_NODE] : [A.last, DEPOT_REV, DEPOT_NODE];
      conn(A.name + '->DP1', A.name, 'DP1', 0, chain(back));
    });

    /* ---------- Sets (M) ---------- */
    model.trips.forEach(function (t, i) {
      var ls = ['EB', 'WB'].map(function (d) { return LN[i][d]; }).filter(function (n) { return n && lines.some(function (L) { return L.name === n; }); });
      if (!ls.length) return;
      var turn = Math.round(Math.max(model.minTurn || 0, 0));
      // ไป-กลับ: เขียนแบบ "La;Lb <offset>" เสมอ (เหมือน CHW12_120 M1 L2;L3 1 1875) ให้เที่ยวกลับออกตรงกับเว็ป
      // ถ้าเขียน "La+Lb" (serial) FALKO คำนวณเวลาเที่ยวกลับเอง ช้ากว่าเว็ป 3-4 นาที -> รถกลับไม่ทันเที่ยวถัดไป
      // FALKO ใช้รถคันอื่นที่รออยู่ -> 2 ขบวนชนกันที่ชานชาลา PTH_EB (conflict ใน Time Distance Diagram ของ FALKO)
      var withOffset = ls.length === 2 && (t.offset != null || t.effectiveOffset != null);
      sets.push({ name: LN[i].set, struct: ls.join(withOffset ? ';' : '+'), offset: withOffset ? Math.round(t.effectiveOffset || t.offset || 0) : 0,
                  turn: withOffset ? 0 : turn, lines: ls, trip: t, tripIdx: i });
    });
    return { routes: routes, lines: lines, conns: conns, sets: sets, stopNode: stopNode };
  }

  function y(k, n) { return (1 - (k + 1) / (n + 1)).toFixed(6); }
  function routeText(r) {
    var out = ['r ' + r.name + ' 0 0 ' + r.color + ' 0', ' ' + r.nodes.length];
    for (var q = 0; q < r.nodes.length; q += 10) out.push(' ' + r.nodes.slice(q, q + 10).join(' '));
    return out;
  }
  function lineText(L, k, n) {
    var out = ['l ' + L.name + ' ' + L.color + ' ' + L.routes.length + ' ' + L.routes.slice(0, 3).join(' ')];
    for (var q = 3; q < L.routes.length; q += 4) out.push(' ' + L.routes.slice(q, q + 4).join(' '));
    out.push(' 0 0 0 SARL $ ' + y(k, n));
    return out;
  }
  function depotText(model) { return 'd ' + model.depot.code + ' 1 20 3600 ' + DEPOT_NODE + ' ' + DEPOT_NODE + ' 0 0 0.500000'; }   // depot อยู่กลางคอลัมน์ เหมือนเว็ป

  /* .PFD ครบชุด: route ทั้งหมด + depot + Line + การต่อ + Set */
  function pfdText(net, model) {
    var out = ['V 4'];
    net.routes.forEach(function (r) { out = out.concat(routeText(r)); });
    out.push(depotText(model));
    net.lines.forEach(function (L, k) { out = out.concat(lineText(L, k, net.lines.length)); });
    net.conns.forEach(function (c) { out.push('v ' + c.name + ' ' + c.from + ' ' + c.to + ' ' + c.flag + ' 1 ' + c.route); });
    // Set อยู่แถวเดียวกับ Trip ของมัน (ตำแหน่งเดียวกับ .FPL f) เหมือนกราฟในเว็ป
    var nT = model.trips.length;
    net.sets.forEach(function (s) { out.push('M ' + s.name + ' ' + s.struct + ' 1 ' + s.offset + ' 1 ' + s.turn + ' ' + s.lines.length + ' ' + s.lines.join(' ') + ' ' + y(s.tripIdx, nT)); });
    return out.join('\n') + '\n';
  }
  /* .exp_pfd: เฉพาะ route ของ Line + depot + Line (เหมือนไฟล์จริง) */
  function expPfdText(net, model) {
    var used = {}; net.lines.forEach(function (L) { L.routes.forEach(function (r) { used[r] = 1; }); });
    var out = ['V 4'];
    net.routes.forEach(function (r) { if (used[r.name]) out = out.concat(routeText(r)); });
    out.push(depotText(model));
    net.lines.forEach(function (L, k) { out = out.concat(lineText(L, k, net.lines.length)); });
    return out.join('\n') + '\n';
  }

  return { build: build, pfdText: pfdText, expPfdText: expPfdText, stopNode: stopNode };
})();
