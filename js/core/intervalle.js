/*
 * core/intervalle.js  ไฟล์ช่วงเวลาจองเส้นทาง (route occupation) ของ FALKO
 * ------------------------------------------------------------
 *   init_intervalle.<แผน>  / oper_intervalle.<แผน>   (ผลของ Construction > Routing)
 *   simu_intervalle.<แผน>                            (หัวไฟล์ + ตาราง T ; ไฟล์จริงไม่มีบรรทัด N)
 *   sim_to_gr.<แผน>                                  (สตรีมกราฟิกการจำลอง ช่วงแรกของขบวนแรก)
 *
 * รูปแบบ (ถอดจาก แผนปัจจุบัน/CHW12_120):
 *   P T <เวลาเริ่ม> <เวลาจบ>                 เวลาออกจาก depot ครั้งแรก .. เวลาเข้า depot ครั้งสุดท้าย (วินาที)
 *   T <id> <n> <node ต้น> <node ปลาย>       ตารางท่อนเส้นทาง 840 แถว (เหมือนกันทุกแผน: data/intervalleRef.js)
 *   F                                        เริ่มช่วงตาราง 600 วินาที (Routing-Parameter teilfahrplan_laenge)
 *   N <ลำดับ> <คำสั่ง> <รถ> <route id> <T id> <ขอ> <เข้า> <เข้า> <ปล่อย> 0 <node ต้น> <node ปลาย> <รถ>
 *        ขอ = เวลาที่รถเข้าท่อนก่อนหน้า, เข้า = เวลาถึง node ต้นของท่อน, ปล่อย = เข้า + ความยาวขบวน / ความเร็ว
 *   k <ลำดับ-1> <resource>                   resource ที่ช่วงนั้นจอง (ตาม T id)
 */
FALKO.core.intervalle = (function () {
  var TP = FALKO.core.topology;
  var BLOCK = 600;

  /* เส้นทาง node + เวลาของเที่ยว: [{ n, t }] */
  function runPath(model, run, stops) {
    var g = TP.build(), out = [];
    function platOf(s, i) {
      if (s.plat) return s.plat;
      if (s.depot || s.st === 'DP1') return 'DP1_' + run.dir;
      if (run.type === 'SERVICE') return TP.stationPlatform(model, run.line, run.dir, s.st, s.pass);
      return TP.platformName(s.st, run.dir, s.pass ? 'main' : 'city');
    }
    function edgeLen(a, b) { var e = (g.adj[a] || []).find(function (x) { return (x.a === a && x.b === b) || (x.a === b && x.b === a); }); return e ? e.len : 1; }
    for (var i = 0; i + 1 < stops.length; i++) {
      var s = run.stops[i], n = run.stops[i + 1], ts = stops[i], tn = stops[i + 1];
      var pa = platOf(s, i), pb = platOf(n, i + 1); if (!pa || !pb) continue;
      // stop ที่เป็น node (จุดกลับหัวหน้า depot = 318) : เส้นทางสั้นสุดถึง/จาก node (กลับหัวที่ node)
      var leg = s.node != null || n.node != null
        ? TP.shortest(s.node != null ? s.node : g.plats[pa].mid, n.node != null ? n.node : g.plats[pb].mid)
        : run.type === 'SERVICE' && !s.depot && !n.depot ? TP.lineLeg(model, run.line, run.dir, s.st, n.st, s.pass, n.pass) : TP.routeThrough([pa, pb]);
      if (!leg || !leg.nodes.length) continue;
      var t0 = ts.dep != null ? ts.dep : ts.arr, t1 = tn.arr != null ? tn.arr : tn.dep;
      var cum = [0];
      for (var k = 1; k < leg.nodes.length; k++) cum.push(cum[k - 1] + edgeLen(leg.nodes[k - 1], leg.nodes[k]));
      var L = cum[cum.length - 1] || 1, base = out.length ? out[out.length - 1].d : 0;   // ระยะสะสมทั้งเที่ยว (ม.)
      leg.nodes.forEach(function (nd, k) {
        var t = t0 + (t1 - t0) * cum[k] / L;
        if (out.length && out[out.length - 1].n === nd) { out[out.length - 1].t = t; return; }   // node ต่อกัน: ใช้เวลาออก
        out.push({ n: nd, t: t, d: base + cum[k] });
      });
    }
    return out;
  }

  /* จับคู่ท่อน T ตามเส้นทาง node -> [{ T, a, b, tIn, v }] */
  var fromIdx = null;
  function tIndex() {
    if (fromIdx) return fromIdx;
    fromIdx = {};
    FALKO.data.intervalleRef.T.forEach(function (t) { (fromIdx[t[2]] = fromIdx[t[2]] || []).push(t); });
    return fromIdx;
  }
  function segments(path) {
    var idx = tIndex(), out = [], i = 0;
    while (i < path.length - 1) {
      var cands = idx[path[i].n], best = null;
      if (cands) {
        for (var j = i + 1; j < Math.min(path.length, i + 80) && !best; j++) {
          for (var c = 0; c < cands.length; c++) if (cands[c][3] === path[j].n) { best = { t: cands[c], j: j }; break; }
        }
      }
      if (!best) { i++; continue; }
      var a = path[i], b = path[best.j], dt = Math.max(1, b.t - a.t), dist = Math.max(1, b.d - a.d);
      out.push({ T: best.t[0], a: best.t[2], b: best.t[3], tIn: a.t, v: Math.abs(dist / dt) });
      i = best.j;
    }
    return out;
  }

  /* N/k ของทั้งแผน */
  function build(R, sim) {
    var model = R.model, tt = FALKO.core.expand.trainType(model), len = tt.lengthM || 80, map = FALKO.data.intervalleRef.map;
    var all = [], seq = 0, t0 = Infinity, t1 = -Infinity;
    var runs = R.sched.allRuns.slice().sort(function (a, b) { return a.dep - b.dep; }), order = new Map();
    runs.forEach(function (r, k) { order.set(r, k); });
    R.sched.vehicles.forEach(function (v) {
      var veh = 10 + v.idx, prevIn = null;
      v.runs.forEach(function (run) {
        var stops = sim && sim.actual[run.trainId] ? sim.actual[run.trainId].stops : run.stops;
        t0 = Math.min(t0, stops[0].dep); t1 = Math.max(t1, stops[stops.length - 1].arr);
        segments(runPath(model, run, stops)).forEach(function (sg) {
          // ท่อนที่ไม่รู้ route id (ไม่เคยใช้ในแผนจริง) ไม่เขียน : route id 0 -> FALKO "Fatal Error: Edge '0' does not exist"
          var m = map[sg.T]; if (!m || !m[0]) return;
          var tin = Math.round(sg.tIn);
          var req = prevIn != null && tin - prevIn < BLOCK ? prevIn : tin - 5;
          var rel = tin + Math.max(3, Math.min(60, Math.round(len / Math.max(sg.v, 1.5))));
          all.push({ seq: ++seq, ord: order.get(run), veh: veh, fs: m[0], T: sg.T, req: req, tin: tin, rel: rel, a: sg.a, b: sg.b, res: m[1] });
          prevIn = tin;
        });
      });
    });
    return { list: all, start: Math.round(t0), end: Math.round(t1) };
  }

  function header(start, end) {
    var out = ['P T ' + start + ' ' + end];
    FALKO.data.intervalleRef.T.forEach(function (t) { out.push('T ' + t.join(' ')); });
    return out;
  }
  function text(B) {
    var out = header(B.start, B.end), byBlock = {};
    B.list.forEach(function (x) { var k = Math.floor((x.tin - B.start) / BLOCK); (byBlock[k] = byBlock[k] || []).push(x); });
    Object.keys(byBlock).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
      out.push('F');
      byBlock[k].sort(function (a, b) { return a.tin - b.tin || a.seq - b.seq; }).forEach(function (x) {
        x.res.forEach(function (r) { out.push('k ' + (x.seq - 1) + ' ' + r); });
        out.push(['N', x.seq, x.ord, x.veh, x.fs, x.T, x.req, x.tin, x.tin, x.rel, 0, x.a, x.b, x.veh].join(' '));
      });
    });
    return out.join('\n') + '\n';
  }
  /* simu_intervalle: ไฟล์จริงมีแค่หัวไฟล์ (ช่วงเวลาจำลอง) + ตาราง T */
  function simuText(B) { return header(Math.max(0, B.start - 1800), B.end + 1800).join('\n') + '\n'; }

  /* sim_to_gr: สตรีมกราฟิกการจำลองช่วงแรก (ขบวนแรก) รูปแบบเดียวกับไฟล์จริง
   *   E <เวลา> ; CA <node> <node> g = ท่อนที่จองเส้นทางแล้ว ; C <รถ> = รถเข้าระบบ ; z2 <รถ> <รถ> <ระยะ ม.> <node> <node> <ความเร็ว> 0 0 */
  function simToGr(R, B, sim) {
    var first = B.list.length ? B.list[0] : null; if (!first) return '';
    var v = R.sched.vehicles.find(function (x) { return 10 + x.idx === first.veh; }), run = v.runs[0];
    var stops = sim && sim.actual[run.trainId] ? sim.actual[run.trainId].stops : run.stops;
    var path = runPath(R.model, run, stops), out = [], t = Math.round(path[0].t) - 2, created = false, until = t + 30;
    out.push('E ' + t);
    B.list.filter(function (x) { return x.veh === first.veh && x.tin <= until; }).forEach(function (x) { out.push('CA ' + x.b + ' ' + x.a + ' g'); });
    for (var s = t + 1; s <= until; s++) {
      out.push('E ' + s);
      if (!created && s >= path[0].t) { out.push('C ' + first.veh); created = true; }
      for (var k = 0; k + 1 < path.length; k++) {
        if (path[k].t <= s && path[k + 1].t > s) {
          var f = (s - path[k].t) / Math.max(0.5, path[k + 1].t - path[k].t), dd = (path[k + 1].d - path[k].d);
          var spd = Math.round(Math.abs(dd) / Math.max(0.5, path[k + 1].t - path[k].t) * 3.6);
          out.push(['z2', first.veh, first.veh, (Math.abs(dd) * f).toFixed(1), path[k].n, path[k + 1].n, spd, 0, 0].join(' '));
          break;
        }
      }
    }
    return out.join('\n') + '\n';
  }

  return { build: build, text: text, simuText: simuText, simToGr: simToGr, runPath: runPath, segments: segments };
})();
