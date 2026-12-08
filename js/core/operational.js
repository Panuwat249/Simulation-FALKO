/*
 * core/operational.js  ==  FALKO "Operational Planning" + "Routing" (ขั้นที่ 3-4, แบบย่อ)
 * ------------------------------------------------------------
 * ตรวจข้อจำกัดการเดินรถจริงของตารางที่ได้ และรวบรวมสถิติ
 *
 *  ERROR   : headway ต่ำกว่า MINHEADWAY (รถตามกันชิดเกินไป = conflict ของเส้นทาง)
 *  ERROR   : รถรอที่ปลายทางพร้อมกันเกินจำนวนรางจอด
 *  WARNING : headway เกิน MAXHEADWAY (ถ้ากำหนด)
 *  WARNING : รถใน depot เกินความจุ
 *
 * หมายเหตุ: FALKO ตัวจริงคำนวณถึงระดับรางในสถานีและ route segment
 * ที่นี่ตรวจระดับสถานี/ทิศทาง ซึ่งพอสำหรับประเมินความถี่และจำนวนรถ
 */
FALKO.core.operational = (function () {
  var T = FALKO.core.time;

  function headwayCheck(model, runs, out) {
    ['EB', 'WB'].forEach(function (dir) {
      var byStation = {};
      runs.forEach(function (r) {
        if (r.dir !== dir || r.type !== 'SERVICE') return;
        r.stops.forEach(function (s) {
          var t = s.dep != null ? s.dep : s.arr;
          (byStation[s.st] = byStation[s.st] || []).push({ t: t, run: r });
        });
      });
      Object.keys(byStation).forEach(function (st) {
        var arr = byStation[st].sort(function (a, b) { return a.t - b.t; });
        for (var i = 1; i < arr.length; i++) {
          var gap = arr[i].t - arr[i - 1].t;
          if (gap < model.minHeadway) {
            out.conflicts.push({ severity: 'error', kind: 'HEADWAY', time: arr[i].t, station: st, dir: dir,
              runs: [arr[i - 1].run.trainId, arr[i].run.trainId],
              msg: dir + ' ที่ ' + st + ' ' + T.fmt(arr[i].t) + ': ขบวน ' + arr[i - 1].run.trainId + ' กับ ' + arr[i].run.trainId +
                   ' ห่างกัน ' + T.fmtDur(gap) + ' (ต่ำกว่า MINHEADWAY ' + T.fmtDur(model.minHeadway) + ')' });
          }
        }
      });
    });
  }

  /*
   * เที่ยวเข้า/ออก depot ต้องห่างจากขบวนบริการทิศเดียวกันไม่น้อยกว่า MINHEADWAY ที่สถานีที่วิ่งผ่านร่วมกัน (PTH/RPR/MAS)
   * คาลิเบรตกับแผนจริง CHW1510851215: ไม่มี STRATEGY ]13,35[ = รถเข้า depot ตามหลัง EB ที่ MAS 92 วินาที -> FALKO ขึ้น conflict
   * ส่วนที่ห่าง 122 วินาที (24:06 MAS) FALKO ผ่าน
   */
  function depotHeadwayCheck(model, runs, out) {
    var lim = model.minHeadway || 120, seen = {};
    var svc = {};
    runs.forEach(function (r) {
      if (r.type !== 'SERVICE') return;
      r.stops.forEach(function (q) { var u = q.dep != null ? q.dep : q.arr; if (u != null) (svc[r.dir + '|' + q.st] = svc[r.dir + '|' + q.st] || []).push({ t: u, r: r }); });
    });
    runs.forEach(function (d) {
      if (d.type === 'SERVICE' || d.positioning) return;
      d.stops.forEach(function (s, i) {
        if (s.depot || s.node != null) return;
        // ปลายที่รถเริ่ม/จบเที่ยวต่อจากขบวนตัวเองที่ชานชาลาเดียวกัน (PTH) ไม่นับ: ตรวจเฉพาะสถานีที่วิ่งผ่าน
        if ((d.type === 'PULL_IN' && i === 0) || (d.type === 'PULL_OUT' && i === d.stops.length - 1)) return;
        var t = s.dep != null ? s.dep : s.arr; if (t == null) return;
        (svc[d.dir + '|' + s.st] || []).forEach(function (x) {
          if (x.r.vehicle === d.vehicle) return;
          var g = Math.abs(t - x.t); if (g >= lim) return;
          var key = d.trainId + '|' + x.r.trainId; if (seen[key]) return; seen[key] = 1;
          var nm = d.trainId + (d.type === 'PULL_OUT' ? ' (ออก depot)' : ' (เข้า depot)');
          out.conflicts.push({ severity: 'error', kind: 'ROUTE', depot: true, time: t, station: s.st, dir: d.dir, runs: [x.r.trainId, d.trainId],
            msg: d.dir + ' ที่ ' + s.st + ' ' + T.fmt(t) + ': ' + nm + ' ห่างจากขบวน ' + x.r.trainId + ' (' + T.fmt(x.t) + ') แค่ ' + T.fmtDur(g) +
                 ' (ต่ำกว่า MINHEADWAY ' + T.fmtDur(lim) + ') -> เลื่อนเที่ยว depot ด้วย STRATEGY M ]รถ,เที่ยว[ +เวลา' });
        });
      });
    });
  }

  /*
   * ห้ามแซงกัน (ตามความเป็นจริง) : ทุกเที่ยวรวมเที่ยว depot / วิ่งเปล่า ทิศเดียวกัน
   *   1. ระหว่างสถานี X -> Y มีรางเดียว : ขบวนที่ออก X ก่อนต้องถึง Y ก่อน
   *   2. ในสถานีที่ไม่มีรางหลีก (นอกจาก MAS, HUM ที่มีราง express/ลูป city) : ขบวนที่เข้าก่อนต้องออกก่อน
   */
  var PASSING_STATIONS = { MAS: 1, HUM: 1 };
  function overtakeCheck(model, runs, out) {
    var seg = {}, stn = {};
    runs.forEach(function (r) {
      var st = r.stops;
      for (var i = 0; i < st.length; i++) {
        var a = st[i]; if (a.depot || a.node != null) continue;
        var b = st[i + 1];
        if (b && !b.depot && b.node == null) {
          var d = a.dep != null ? a.dep : a.arr, ar = b.arr != null ? b.arr : b.dep;
          if (d != null && ar != null) (seg[r.dir + '|' + a.st + '|' + b.st] = seg[r.dir + '|' + a.st + '|' + b.st] || []).push({ d: d, a: ar, r: r });
        }
        if (a.arr != null && a.dep != null && i > 0 && i < st.length - 1) (stn[r.dir + '|' + a.st] = stn[r.dir + '|' + a.st] || []).push({ a: a.arr, d: a.dep, r: r });
      }
    });
    function name(r) { return r.trainId + (r.type === 'SERVICE' ? '' : r.type === 'PULL_OUT' ? ' (ออก depot)' : ' (เข้า depot)'); }
    Object.keys(seg).forEach(function (k) {
      var p = k.split('|'), list = seg[k].sort(function (x, y) { return x.d - y.d; });
      for (var i = 1; i < list.length; i++) {
        var A = list[i - 1], B = list[i];
        if (A.r.vehicle !== B.r.vehicle && B.a < A.a) out.conflicts.push({ severity: 'error', kind: 'OVERTAKE', time: B.d, station: p[1], dir: p[0], runs: [A.r.trainId, B.r.trainId],
          msg: p[0] + ' ระหว่าง ' + p[1] + '-' + p[2] + ': ขบวน ' + name(B.r) + ' ออก ' + T.fmt(B.d) + ' แซง ' + name(A.r) + ' ที่ออก ' + T.fmt(A.d) + ' (ถึง ' + p[2] + ' ' + T.fmt(B.a) + ' ก่อน ' + T.fmt(A.a) + ') แต่ละทิศมีรางเดียว แซงกันไม่ได้' });
      }
    });
    Object.keys(stn).forEach(function (k) {
      var p = k.split('|'); if (PASSING_STATIONS[p[1]]) return;
      var list = stn[k].sort(function (x, y) { return x.a - y.a; });
      for (var i = 1; i < list.length; i++) {
        var A = list[i - 1], B = list[i];
        if (A.r.vehicle !== B.r.vehicle && B.d < A.d) out.conflicts.push({ severity: 'error', kind: 'OVERTAKE', time: B.d, station: p[1], dir: p[0], runs: [A.r.trainId, B.r.trainId],
          msg: p[0] + ' ที่ ' + p[1] + ': ขบวน ' + name(B.r) + ' ออก ' + T.fmt(B.d) + ' ก่อน ' + name(A.r) + ' ที่เข้าสถานีก่อน แต่ ' + p[1] + ' ไม่มีรางหลีก' });
      }
    });
  }

  /*
   * จองเส้นทางชนกัน (แบบ Routing ของ FALKO) : ใช้ช่วงเวลาจองท่อนเส้นทาง + resource ระบบสัญญาณ (core/intervalle.js)
   * ขบวนหลังต้องเข้าท่อนที่ใช้ resource เดียวกันหลังขบวนหน้าปล่อยแล้วอย่างน้อย ROUTE_LEAD วินาที (เวลาตั้ง route)
   * ROUTE_LEAD = 60 คาลิเบรตกับแผนจริงที่ FALKO สร้างได้ (CHW1510851215, CHW151215 = 0 conflict) ; ค่ามากกว่านี้แผนจริงจะติด
   * จับได้เช่น ทางข้ามหน้า SVB (ขบวนออก WB ตัดหน้าขบวนเข้า EB) และเที่ยวเข้า depot ตัดหน้าขบวน EB ที่ MAS
   * ต้องมี data/topology.js + data/intervalleRef.js + core/intervalle.js (ไม่มี = ข้าม)
   */
  var ROUTE_LEAD = 60;
  function routeCheck(model, sched, out) {
    var IV = FALKO.core.intervalle;
    if (!IV || !FALKO.data.intervalleRef || !FALKO.data.topology || !sched.vehicles.length) return;
    var B = IV.build({ model: model, sched: sched }, null), byRes = {}, seen = {};
    B.list.forEach(function (x) { x.res.forEach(function (r) { (byRes[r] = byRes[r] || []).push(x); }); });
    var N = FALKO.data.topology.nodes, SPc = FALKO.core.speedProfile;
    function stationNear(node) {
      if (!SPc || !N[node]) return '';
      var km = SPc.xToChainage(N[node][0]) / 1000, best = null;
      FALKO.data.stations.forEach(function (s) { if (!best || Math.abs(s.km - km) < Math.abs(best.km - km)) best = s; });
      return best ? best.code : '';
    }
    function runAt(veh, t) { var v = sched.vehicles.find(function (w) { return 10 + w.idx === veh; }); if (!v) return null; return v.runs.find(function (r) { return r.dep - 120 <= t && r.arr + 120 >= t; }) || null; }
    Object.keys(byRes).forEach(function (res) {
      var L = byRes[res].sort(function (a, b) { return a.tin - b.tin; });
      for (var i = 1; i < L.length; i++) {
        var A = L[i - 1], Bx = L[i];
        if (A.veh === Bx.veh || A.rel <= Bx.tin - ROUTE_LEAD) continue;
        var key = Math.min(A.veh, Bx.veh) + '-' + Math.max(A.veh, Bx.veh) + '@' + Math.floor(Bx.tin / 300);
        if (seen[key]) continue; seen[key] = 1;
        var ra = runAt(A.veh, A.tin), rb = runAt(Bx.veh, Bx.tin), st = stationNear(A.a);
        function nm(r, veh) { return r ? r.trainId + (r.type === 'SERVICE' ? ' ' + r.dir : r.type === 'PULL_OUT' ? ' (ออก depot)' : ' (เข้า depot)') : 'รถ ' + veh; }
        out.conflicts.push({ severity: 'error', kind: 'ROUTE', time: Bx.tin, station: st, runs: [ra && ra.trainId, rb && rb.trainId],
          msg: 'จองเส้นทางชนกันใกล้ ' + st + ' ' + T.fmt(Bx.tin) + ': ' + nm(rb, Bx.veh) + ' ต้องใช้ท่อนเดียวกับ ' + nm(ra, A.veh) +
               ' ที่ยังไม่ปล่อย (ปล่อย ' + T.fmt(A.rel) + ') ต้องห่างอย่างน้อย ' + ROUTE_LEAD + ' วินาที (FALKO: Trip cannot be fulfilled / conflict) -> เลื่อนเวลาเริ่มหรือ OFFSET' });
      }
    });
  }

  /* ระยะห่างระหว่างขบวนที่ต้นทาง แยกทิศ (ใช้ทั้งตรวจ MAXHEADWAY และกราฟความถี่) */
  function originHeadways(runs) {
    var res = { EB: [], WB: [] };
    ['EB', 'WB'].forEach(function (dir) {
      var deps = runs.filter(function (r) { return r.type === 'SERVICE' && r.dir === dir; })
        .map(function (r) { return { t: r.stops[0].dep, id: r.trainId, st: r.origin }; })
        .sort(function (a, b) { return a.t - b.t; });
      for (var i = 1; i < deps.length; i++) res[dir].push({ t: deps[i].t, gap: deps[i].t - deps[i - 1].t, id: deps[i].id, st: deps[i].st });
    });
    return res;
  }

  /*
   * การกลับหัว/รอที่สถานีปลายทาง + ชานชาลาที่ใช้ (แบบ FALKO)
   *   ทุกคู่เที่ยวต่อกันของรถคันเดียวกันที่ ปลายทางเที่ยวก่อน = ต้นทางเที่ยวถัดไป -> รถจอดอยู่ตั้งแต่ถึงจนออก
   *   ชานชาลา: ใช้ชานชาลาหลักก่อน (ตามไฟล์จริง: SVB_CITY_WB รางกลาง, PTH_EB) ถ้ามีรถจอดอยู่ใช้ชานชาลาสำรอง
   *   (SVB_CITY_EB ลูปนอก = กลยุทธ์ "st SVB_CITY SVB_CITY_EB" ใน .par, PTH_WB) ; เต็มทั้งหมด = conflict PLATFORM
   * ผล: out.turnarounds = [{ veh, code, from, to, plat, alt, prev, next }]
   */
  /* ชานชาลากลับหัวที่ FALKO ใช้ได้ (แผนจริงที่ใช้งานได้ 3_CHW1510851215_130: .hst ใช้แค่ PTH_EB / SVB_CITY_WB และ .par ไม่มีกลยุทธ์
   * "st" ให้ใช้ชานชาลาอื่น) -> ปลายทางละ 1 ชานชาลา ; รถคันถัดไปเข้าได้หลังคันก่อนออกไปแล้วอย่างน้อย TURN_CLEAR วินาที
   * คาลิเบรต: แผนดิบ (ก่อนนักวางแผนใส่กลยุทธ์ M เลื่อนเวลา 139 รายการ) ติด conflict ที่ PTH 06:09, 06:24, 13:29, 13:39,
   * 15:23, 15:35, 23:38, 23:50 = ตรงกับเที่ยวที่นักวางแผนต้องเลื่อนในไฟล์จริงทุกจุด */
  var TURN_PLATS = { 'PTH|city': ['PTH_EB'], 'SVB|city': ['SVB_CITY_WB'], 'SVB|express': ['SVB_EXPRESS_EB'], 'MAS|express': ['MAS_EXPRESS_EB'] };
  /* TURN_CLEAR 60 -> 100 (2026-12-08): Mawin_Test_1 ใน FALKO จริงขึ้น conflict ที่ PTH_EB ทุกคู่ที่ห่าง 62-72 วิ
   * ส่วนแผนจริง 3_CHW (FALKO 0 conflict) คู่ที่ชิดสุดห่าง 102 วิ -> เกณฑ์ของ FALKO อยู่ระหว่าง 73-102 ใช้ 100 */
  var TURN_CLEAR = 100;
  function platsFor(model, code, run) {
    var nt = run && run.type === 'SERVICE' ? FALKO.core.expand.lineDef(run.line, model).nodeType : 'city';
    var key = code + '|' + (nt === 'express' ? 'express' : 'city');
    if (TURN_PLATS[key]) return TURN_PLATS[key];
    var TP = FALKO.core.topology;
    if (TP && FALKO.data.topology) return ['EB', 'WB'].map(function (d) { return TP.platformName(code, d, nt); }).filter(Boolean);
    return [code + '_EB', code + '_WB'];
  }
  function turnarounds(model, vehicles, out) {
    var list = [];
    vehicles.forEach(function (v) {
      for (var i = 0; i + 1 < v.runs.length; i++) {
        var a = v.runs[i], b = v.runs[i + 1];
        if (a.dest !== b.origin || a.dest === model.depot.code) continue;
        var ref = b.type === 'SERVICE' ? b : a;
        // กลยุทธ์ "M v,k,PTH PTH_WB" กำหนดชานชาลาของเที่ยวนั้นเอง
        var forced = (a.platAt && a.platAt[a.dest]) || (b.platAt && b.platAt[b.origin]);
        list.push({ veh: 10 + v.idx, code: a.dest, from: a.arr, to: b.dep, prev: a, next: b, choices: forced ? [forced] : platsFor(model, a.dest, ref) });
      }
    });
    list.sort(function (x, y) { return x.from - y.from; });
    var busy = {};   // ชานชาลา -> เวลาที่ว่าง
    list.forEach(function (x) {
      var free = x.choices.filter(function (p) { return !(busy[p] && busy[p].to + TURN_CLEAR > x.from); });
      x.plat = free[0] || x.choices[0]; x.alt = x.plat !== x.choices[0];
      if (!free.length) {
        var b = busy[x.plat];
        out.conflicts.push({ severity: 'error', kind: 'PLATFORM', time: x.from, station: x.code, runs: [x.prev.trainId, x.next.trainId],
          msg: x.code + ' ' + T.fmt(x.from) + ': Train ' + x.veh + ' เข้าชานชาลา ' + x.plat + ' แต่ Train ' + b.veh + ' ยังจอดอยู่ถึง ' + T.fmt(b.to) +
               ' (ต้องออกก่อนอย่างน้อย ' + TURN_CLEAR + ' วินาที ; ปลายทางมีชานชาลากลับหัว 1 ชานชาลา) -> ลดเวลารอที่ ' + x.code + ' ให้น้อยกว่าความถี่: ปรับ OFFSET หรือเวลาเริ่ม (ตัวช่วยปรับความถี่)' });
      }
      if (!busy[x.plat] || x.to > busy[x.plat].to) busy[x.plat] = { to: x.to, veh: x.veh };
    });
    out.turnarounds = list.map(function (x) { return { veh: x.veh, code: x.code, from: x.from, to: x.to, plat: x.plat, alt: x.alt, prevId: x.prev.trainId, nextId: x.next.trainId }; });
  }

  function terminalOccupancy(model, vehicles, out) {
    ['PTH', 'SVB'].forEach(function (code) {
      var st = FALKO.data.stationByCode(code), ev = [];
      vehicles.forEach(function (v) {
        for (var i = 0; i < v.runs.length - 1; i++) {
          var a = v.runs[i], b = v.runs[i + 1];
          if (a.dest === code && b.origin === code) { ev.push([a.arr, 1, v.name]); ev.push([b.dep, -1, v.name]); }
        }
      });
      ev.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
      var n = 0, reported = false;
      ev.forEach(function (e) {
        n += e[1];
        if (n > st.platforms && !reported) {
          reported = true;
          out.conflicts.push({ severity: 'error', kind: 'PLATFORM', time: e[0], station: code,
            msg: code + ' ' + T.fmt(e[0]) + ': มีรถรอกลับหัวพร้อมกัน ' + n + ' ขบวน แต่มีรางจอด ' + st.platforms + ' ราง (ลด OFFSET/เวลาจอด หรือส่งรถเข้า depot)' });
        }
      });
    });
  }

  function depotOccupancy(model, vehicles, out) {
    var ev = [];
    vehicles.forEach(function (v) {
      v.runs.forEach(function (r) {
        // นับเฉพาะท่อนที่ออกจาก/เข้า depot จริง (ท่อนวิ่งเปล่า PTH-SVB ไม่นับ)
        if (r.type === 'PULL_OUT' && r.stops[0].depot) ev.push([r.dep, -1]);
        if (r.type === 'PULL_IN' && r.stops[r.stops.length - 1].depot) ev.push([r.arr, 1]);
      });
    });
    ev.sort(function (a, b) { return a[0] - b[0]; });
    var n = vehicles.length, max = n; // เริ่มวัน รถทุกคันอยู่ใน depot
    ev.forEach(function (e) { n += e[1]; max = Math.max(max, n); });
    if (max > model.depot.capacity) out.conflicts.push({ severity: 'warning', kind: 'DEPOT', time: 0, station: model.depot.code,
      msg: 'depot ' + model.depot.code + ' ต้องเก็บรถ ' + max + ' ขบวน เกินความจุ ' + model.depot.capacity });
  }

  function stats(model, sched, hw) {
    var svc = sched.allRuns.filter(function (r) { return r.type === 'SERVICE'; });
    var km = 0;
    svc.forEach(function (r) {
      km += Math.abs(FALKO.data.stationByCode(r.dest).km - FALKO.data.stationByCode(r.origin).km);
    });
    function hwStats(list) {
      if (!list.length) return { min: null, max: null };
      var g = list.map(function (x) { return x.gap; });
      return { min: Math.min.apply(null, g), max: Math.max.apply(null, g) };
    }
    var eb = svc.filter(function (r) { return r.dir === 'EB'; }), wb = svc.filter(function (r) { return r.dir === 'WB'; });
    var cycle = null;
    if (eb.length && wb.length) {
      cycle = (eb[0].arr - eb[0].dep) + (wb[0].arr - wb[0].dep) + FALKO.core.scheduling.turnTime(model, eb[0]) + FALKO.core.scheduling.turnTime(model, wb[0]);
    }
    return {
      services: svc.length, eb: eb.length, wb: wb.length,
      vehicles: sched.vehicles.length, fleet: model.fleet,
      trainKm: Math.round(km),
      first: svc.length ? svc[0].dep : null,
      last: svc.length ? Math.max.apply(null, svc.map(function (r) { return r.arr; })) : null,
      runEB: eb.length ? eb[0].arr - eb[0].dep : null,
      runWB: wb.length ? wb[0].arr - wb[0].dep : null,
      cycle: cycle,
      hwEB: hwStats(hw.EB), hwWB: hwStats(hw.WB)
    };
  }

  function run(model, sched) {
    var out = { conflicts: [] };
    headwayCheck(model, sched.allRuns, out);
    overtakeCheck(model, sched.allRuns, out);
    depotHeadwayCheck(model, sched.allRuns, out);
    routeCheck(model, sched, out);
    turnarounds(model, sched.vehicles, out);   // แทน terminalOccupancy: ระบุชานชาลาที่ใช้กลับหัวด้วย
    depotOccupancy(model, sched.vehicles, out);
    var hw = originHeadways(sched.allRuns);
    if (model.maxHeadway) {
      ['EB', 'WB'].forEach(function (dir) {
        hw[dir].forEach(function (h) {
          if (h.gap > model.maxHeadway) out.conflicts.push({ severity: 'warning', kind: 'MAXHEADWAY', time: h.t, station: h.st, dir: dir,
            msg: dir + ' ออกจาก ' + h.st + ' ' + T.fmt(h.t) + ' ห่างจากขบวนก่อนหน้า ' + T.fmtDur(h.gap) + ' (เกิน MAXHEADWAY ' + T.fmtDur(model.maxHeadway) + ')' });
        });
      });
    }
    out.conflicts.sort(function (a, b) { return a.time - b.time; });
    out.headways = hw;
    out.stats = stats(model, sched, hw);
    return out;
  }

  /* จำนวนรถที่ต้องใช้โดยประมาณ สำหรับตัวช่วยปรับความถี่
   * fleet = ceil(รอบวิ่งไป-กลับรวมกลับหัว / headway) */
  function fleetFor(cycleSec, headwaySec) { return Math.ceil(cycleSec / headwaySec); }

  /* ช่วงเวลาที่รถแต่ละคันอยู่นอก depot -> [{v, from, to}] */
  function outOfDepotIntervals(sched) {
    var res = [];
    sched.vehicles.forEach(function (v) {
      var from = null;
      v.runs.forEach(function (r, i) {
        if (from == null) from = r.dep;
        var next = v.runs[i + 1];
        if ((r.type === 'PULL_IN' && r.stops[r.stops.length - 1].depot) || !next) { res.push({ v: v, from: from, to: r.arr }); from = null; }
      });
    });
    return res;
  }

  /* จำนวนรถที่อยู่บนสายทาง ณ เวลาต่าง ๆ (ทุก step วินาที) -> [{t, n}] */
  function vehiclesOnLine(sched, t0, t1, step) {
    var iv = outOfDepotIntervals(sched), out = [];
    for (var t = t0; t <= t1; t += step) {
      out.push({ t: t, n: iv.filter(function (x) { return x.from <= t && x.to >= t; }).length });
    }
    return out;
  }

  return { run: run, originHeadways: originHeadways, fleetFor: fleetFor, vehiclesOnLine: vehiclesOnLine, outOfDepotIntervals: outOfDepotIntervals };
})();
