/*
 * core/scheduling.js  ==  FALKO "Construction / Vehicle Scheduling" (ขั้นที่ 2)
 * ------------------------------------------------------------
 * จัดขบวนรถ (vehicle) ให้กับเที่ยวรถทุกเที่ยว โดยพยายามใช้รถน้อยที่สุด
 * และเติมเที่ยวเข้า/ออก depot ให้อัตโนมัติ (เหมือน FALKO)
 *
 * อัลกอริทึม (greedy แบบ FALKO):
 *   เรียงเที่ยวตามเวลาออก -> สำหรับแต่ละเที่ยว หา "รถที่จอดอยู่ที่ต้นทาง
 *   และพร้อมแล้ว" (ถึงแล้ว + เวลากลับหัวรถ) ถ้ามีหลายคันเอาคันที่เพิ่งพร้อมล่าสุด (LIFO)
 *   ถ้าไม่มี -> เบิกรถใหม่จาก depot
 *
 *   เวลากลับหัวรถ = max(MINTURN, turnSec ของชนิดรถ, DWELL ที่สถานีปลายทางของเที่ยวนั้น)
 *
 *   หลังจัดเสร็จ: ถ้ารถว่างที่ปลายทางนานเกิน IDLE -> แทรกเที่ยวเข้า depot แล้วออกใหม่
 *
 * เลขขบวน (รูปแบบเดียวกับไฟล์ Excel "By Services" ของแผนจริง):
 *   EB = 10VVSS, WB = 31VVSS, เข้า/ออก depot = 25VVSS
 *   VV = ลำดับรถ (01..), SS = ลำดับเที่ยวของรถคันนั้น (01..)
 */
FALKO.core.scheduling = (function () {
  var PREP_BEFORE_SERVICE = 120;  // รถออกจาก depot มาถึงต้นทางก่อนเวลาออก 2 นาที
  var AFTER_SERVICE = 60;         // รถเริ่มวิ่งเข้า depot หลังถึงปลายทาง 1 นาที

  // ปลายทางที่ต่อกับ depot ตรง (เข้า depot ได้ทันทีหลังถึง) = ที่ FALKO ปลดรถส่วนเกินเข้า depot
  var DEPOT_SIDE = { PTH: true, MAS: true };
  var SAFE = 5;   // วินาทีที่เผื่อตอนรถกลับหัวที่ปลายทางฝั่ง depot (ดูใน assign)
  function turnTime(model, run) {
    var tt = FALKO.core.expand.trainType(model);
    return Math.max(model.minTurn, tt.turnSec, run.termDwell || 0);
  }

  /*
   * เที่ยว depot ตามรางจริง (ARL_Mainline.geo): ทางเข้า-ออก depot DP1 ต่อกับสายหลักฝั่ง MAS/PTH เท่านั้น
   * (จาก depot ไปทาง RKH/SVB ตรง ๆ ไม่ได้ ต้องกลับหัว) ในหน้าเว็ปใช้แบบ (ผู้ใช้เลือก):
   *   ออกไป PTH : DP1 -> MAS -> RPR -> PTH                                   (WB)
   *   ออกไป SVB : DP1 -> MAS -> RPR -> PTH (กลับหัว) -> RPR -> ... -> SVB   (WB แล้ว EB, ไม่รับผู้โดยสาร)
   *   เข้าจาก PTH: PTH -> RPR -> MAS -> DP1                                   (EB)
   *   เข้าจาก SVB: SVB -> ... -> RPR -> PTH (กลับหัว) -> RPR -> MAS -> DP1  (WB แล้ว EB)
   * คืน array ของเที่ยว (1 หรือ 2 ท่อน) ; ท่อนวิ่งเปล่าระหว่าง PTH-SVB มี positioning = true
   * time = เวลาถึงปลายทาง (OUT) หรือเวลาออกจากปลายทาง (IN)
   * (ไฟล์ Export ของ FALKO ใช้เส้นทางของไฟล์จริงเอง: กลับหัวที่ node 318 ดู core/falkoNet.js)
   * mk() ยังรองรับจุดกลับหัวแบบ node (p.rev, REV_NODE) เผื่อใช้ภายหลัง
   */
  var MAIN_NODES = [101, 102, 2103, 104, 2105, 106, 107, 2108], MAIN_CODES = ['PTH', 'RPR', 'MAS', 'RKH', 'HUM', 'BTC', 'LKB', 'SVB'];
  var REV_NODE = 318;
  function revKm() {
    var SPc = FALKO.core.speedProfile, T = FALKO.data.topology;
    return SPc && T && T.nodes[REV_NODE] ? SPc.xToChainage(T.nodes[REV_NODE][0]) / 1000 : 5.6;
  }
  /* สัดส่วนระยะ depot -> 318 เทียบกับ depot -> 318 -> RKH (ใช้แบ่งเวลา) */
  function revFrac() {
    var TP = FALKO.core.topology; if (!TP || !FALKO.data.topology) return 0.4;
    var g = TP.build(), d = g.plats.DP1_EB, r = g.plats.RKH_EB; if (!d || !r) return 0.4;
    var a = TP.shortest(d.mid, REV_NODE), b = TP.shortest(REV_NODE, r.mid);
    return a && b ? a.len / (a.len + b.len) : 0.4;
  }
  function depotRuns(model, kind, terminal, time, errors) {
    var dp = FALKO.data.depots[model.depot.code];
    var outPth = { nodes: [dp.nodeWB, 2103, 102, 101], codes: ['DP', 'MAS', 'RPR', 'PTH'], dir: 'WB' };
    var inPth = { nodes: [101, 102, 2103, dp.nodeEB], codes: ['PTH', 'RPR', 'MAS', 'DP'], dir: 'EB' };
    var eb = { nodes: MAIN_NODES, codes: MAIN_CODES, dir: 'EB' };
    var wb = { nodes: MAIN_NODES.slice().reverse(), codes: MAIN_CODES.slice().reverse(), dir: 'WB' };
    var turn = turnTime(model, {});
    if (terminal === 'PTH') return [mk(model, kind, kind === 'OUT' ? outPth : inPth, time, kind === 'OUT', errors)];
    if (terminal === 'SVB') {
      if (kind === 'OUT') {
        var b = mk(model, 'OUT', eb, time, true, errors);                  // PTH -> SVB วิ่งเปล่า
        var a = mk(model, 'OUT', outPth, b.dep - turn, true, errors);      // depot -> PTH
        b.positioning = true;
        // กลับหัวที่ชานชาลา PTH ฝั่ง EB (ชานชาลาที่ออกไป SVB) ; plat = ชานชาลาที่ใช้จริง (animation)
        a.stops[a.stops.length - 1].plat = 'PTH_EB'; b.stops[0].plat = 'PTH_EB';
        return [a, b];
      }
      var c = mk(model, 'IN', wb, time, false, errors);                    // SVB -> PTH วิ่งเปล่า
      var d = mk(model, 'IN', inPth, c.arr + turn, false, errors);         // PTH -> depot
      c.positioning = true;
      c.stops[c.stops.length - 1].plat = 'PTH_EB'; d.stops[0].plat = 'PTH_EB';
      return [c, d];
    }
    // ต้นทาง/ปลายทางอื่น (เช่น MAS ของสาย Express) : ประมาณจาก MAS
    var o = kind === 'OUT' ? { nodes: [dp.nodeWB, 2103], codes: ['DP', terminal], dir: 'WB' } : { nodes: [2103, dp.nodeEB], codes: [terminal, 'DP'], dir: 'EB' };
    return [mk(model, kind, o, time, kind === 'OUT', errors)];
  }
  /* สร้างเที่ยว depot 1 ท่อนตามเส้นทาง p ; atEnd = time คือเวลาถึงปลาย (ไม่งั้นเป็นเวลาออก) */
  function mk(model, kind, p, time, atEnd, errors) {
    var seg = FALKO.core.expand.segTime, times = [0];
    // ตัวคูณชนิดรถ/TSR ของเที่ยว depot: ใช้ค่าเฉลี่ยทั้งสาย (PTH -> SVB)
    var df = FALKO.core.expand.pairFactor(model, 'PTH', 'SVB', 'EB', 'city');
    for (var i = 1; i < p.nodes.length; i++) times.push(times[i - 1] + seg(model, p.nodes[i - 1], p.nodes[i], errors) * df - (i < p.nodes.length - 1 ? model.passBonus : 0));
    // กลับหัวที่ 318 : แทรก stop ระหว่าง depot กับ RKH (p.rev = index ของ stop ที่อยู่หลังจุดกลับหัว) เพิ่มเวลากลับหัว
    var turn = p.rev ? turnTime(model, {}) : 0, revAt = null;
    if (p.rev) {
      var k = p.rev, seg0 = times[k] - times[k - 1], f = p.dir === 'EB' ? revFrac() : 1 - revFrac();
      revAt = times[k - 1] + seg0 * f;
      for (var q = k; q < times.length; q++) times[q] += turn;
    }
    var total = times[times.length - 1], dep = atEnd ? time - total : time, n = p.codes.length;
    var stops = p.codes.map(function (c, i) {
      var t = dep + times[i];
      return { st: c === 'DP' ? model.depot.code : c, arr: i === 0 ? null : t, dep: i === n - 1 ? null : t, pass: i > 0 && i < n - 1, depot: c === 'DP' };
    });
    if (p.rev) stops.splice(p.rev, 0, { st: model.depot.code, arr: dep + revAt, dep: dep + revAt + turn, pass: true, depot: true, rev: true, node: REV_NODE, km: revKm() });
    return { type: kind === 'OUT' ? 'PULL_OUT' : 'PULL_IN', trip: kind === 'OUT' ? 'ออกจาก depot' : 'เข้า depot',
             line: 'DEPOT', dir: p.dir, origin: stops[0].st, dest: stops[stops.length - 1].st,   // หลังแทรกจุดกลับหัว
             dep: dep, arr: dep + total, stops: stops, termDwell: 0 };
  }
  /* เวลาตั้งแต่เริ่มท่อนแรกถึงจบท่อนสุดท้าย */
  function span(runs) { return runs[runs.length - 1].arr - runs[0].dep; }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* เวลาที่ใช้ส่งรถเข้า depot แล้วออกกลับมาที่สถานีเดิม (รวมเวลาเผื่อ) */
  function depotRoundTrip(model, code, errors) {
    return span(depotRuns(model, 'IN', code, 0, errors)) + span(depotRuns(model, 'OUT', code, 0, errors)) + AFTER_SERVICE + PREP_BEFORE_SERVICE + 300;
  }

  /*
   * ปลายทางมีรางจอดจำกัด (platforms ใน stations.js) ถ้ามีรถรอกลับหัวพร้อมกันเกิน
   * ให้เลือกรถที่รอนานที่สุด (และนานพอจะไป-กลับ depot) ส่งเข้า depot แทน
   * ผลลัพธ์: v.pullAfter[i] = true แปลว่าหลังเที่ยวที่ i ให้รถคันนี้เข้า depot
   */
  function relieveTerminals(model, vehicles, errors) {
    var rt = {};
    for (var guard = 0; guard < 200; guard++) {
      var waits = [];
      vehicles.forEach(function (v) {
        v.pullAfter = v.pullAfter || {};
        for (var i = 0; i < v.runs.length - 1; i++) {
          var a = v.runs[i], b = v.runs[i + 1], idle = b.dep - a.arr;
          if (v.pullAfter[i] || idle > model.idlePullIn) {
            // รถที่ถูกส่งเข้า depot ยังใช้รางจอดอยู่ช่วงสั้น ๆ ก่อนออกไป
            waits.push({ v: v, i: i, st: a.dest, from: a.arr, to: a.arr + AFTER_SERVICE, idle: 0, fixed: true });
            continue;
          }
          waits.push({ v: v, i: i, st: a.dest, from: a.arr, to: b.dep, idle: idle });
        }
      });
      var fixed = false;
      FALKO.data.stations.forEach(function (s) {
        if (fixed || !s.terminal) return;
        var ws = waits.filter(function (w) { return w.st === s.code; });
        var ev = [];
        ws.forEach(function (w) { ev.push([w.from, 1, w]); ev.push([w.to, -1, w]); });
        ev.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
        var n = 0;
        for (var k = 0; k < ev.length && !fixed; k++) {
          n += ev[k][1];
          if (n <= s.platforms) continue;
          var t = ev[k][0];
          if (rt[s.code] == null) rt[s.code] = depotRoundTrip(model, s.code, errors);
          // เลือกคันที่มารอก่อนสุด (ส่งเข้า depot แล้วรางว่างทันก่อนคันใหม่มาถึง)
          var cands = ws.filter(function (w) { return !w.fixed && w.from <= t && w.to > t && w.idle >= rt[s.code]; })
                        .sort(function (x, y) { return x.from - y.from; });
          if (!cands.length) return; // แก้ไม่ได้ ปล่อยให้ operational แจ้ง error
          cands[0].v.pullAfter[cands[0].i] = true;
          fixed = true;
        }
      });
      if (!fixed) return;
    }
  }

  /*
   * ห้ามแซงกันบนทางวิ่ง (ตามความเป็นจริง: แต่ละทิศมีรางเดียวระหว่างสถานี)
   * เที่ยว depot / วิ่งเปล่า (ไม่จอดสถานีจึงเร็วกว่ารถ Service) อาจไล่ทันหรือแซงขบวนข้างหน้า
   * -> เลื่อน "ชุดเที่ยว depot" ของรถแต่ละคัน: ออก depot = เลื่อนให้เร็วขึ้น, เข้า depot = เลื่อนให้ช้าลง
   *    ทีละ 30 วินาที (ไม่เกิน 2 ชม.) จนทุกช่วงสถานีไม่แซงและห่างขบวนอื่นทิศเดียวกันอย่างน้อย MINHEADWAY
   *    และไม่ทับเที่ยวก่อน/หลังของรถคันเดียวกัน ; หาไม่ได้ = คงเดิม (operational แจ้ง OVERTAKE)
   */
  var SHIFT_STEP = 30, SHIFT_MAX = 7200;
  function segsOf(run, delta) {
    var out = [], st = run.stops;
    for (var i = 0; i + 1 < st.length; i++) {
      var a = st[i], b = st[i + 1];
      if (a.depot || b.depot || a.node != null || b.node != null) continue;
      var d = a.dep != null ? a.dep : a.arr, ar = b.arr != null ? b.arr : b.dep;
      if (d == null || ar == null) continue;
      out.push({ k: run.dir + '|' + a.st + '>' + b.st, d: d + delta, a: ar + delta });
    }
    return out;
  }
  function clashes(segs, others, h) {
    for (var i = 0; i < segs.length; i++) {
      var list = others[segs[i].k]; if (!list) continue;
      for (var j = 0; j < list.length; j++) {
        var o = list[j], s = segs[i];
        if ((s.d - o.d) * (s.a - o.a) < 0) return true;                 // แซงกันระหว่างสถานี
        if (Math.abs(s.d - o.d) < h || Math.abs(s.a - o.a) < h) return true;
      }
    }
    return false;
  }
  function separateDepotMoves(model, vehicles) {
    var h = model.minHeadway || 120;
    function shiftRun(r, delta) {
      r.dep += delta; r.arr += delta;
      r.stops.forEach(function (s) { if (s.arr != null) s.arr += delta; if (s.dep != null) s.dep += delta; });
    }
    vehicles.forEach(function (v) {
      var runs = v.runs, i = 0;
      while (i < runs.length) {
        if (runs[i].type === 'SERVICE') { i++; continue; }
        var j = i; while (j + 1 < runs.length && runs[j + 1].type === runs[i].type) j++;
        var move = runs.slice(i, j + 1), out = runs[i].type === 'PULL_OUT';
        var lo = i > 0 ? runs[i - 1].arr + 60 : -Infinity, hi = j + 1 < runs.length ? runs[j + 1].dep - 60 : Infinity;
        // ช่วงของขบวนอื่น (ทุกคันยกเว้นคันนี้) แยกตามทิศ + ช่วงสถานี
        var others = {};
        vehicles.forEach(function (w) { if (w === v) return; w.runs.forEach(function (r) { segsOf(r, 0).forEach(function (s) { (others[s.k] = others[s.k] || []).push(s); }); }); });
        var mine = function (delta) { var all = []; move.forEach(function (r) { all = all.concat(segsOf(r, delta)); }); return all; };
        if (clashes(mine(0), others, h)) {
          for (var step = SHIFT_STEP; step <= SHIFT_MAX; step += SHIFT_STEP) {
            var delta = out ? -step : step;
            if (move[0].dep + delta < lo || move[move.length - 1].arr + delta > hi) break;
            if (!clashes(mine(delta), others, h)) { move.forEach(function (r) { shiftRun(r, delta); }); break; }
          }
        }
        i = j + 1;
      }
    });
  }

  function run(model, runs) {
    var errors = [], warnings = [];
    var vehicles = [];

    /* จัดรถแบบ FALKO (ตรวจกับ .hst ของแผนจริง 3_CHW1510851215_130 ตรงทุกเที่ยวของรถทั้ง 6 คัน):
     *   FIFO = คันที่พร้อมก่อนออกก่อน (ชานชาลากลับหัวมีรางเดียว แซงกันไม่ได้)
     *   ปลด (retire) รถเข้า depot: ณ เที่ยวที่ออกจากปลายทางฝั่ง depot ถ้ามีรถพร้อม >= 2 คัน และให้คันที่พร้อมทีหลังวิ่งแทน
     *   โดยไม่ต้องเบิกรถจาก depot เพิ่มเลยทั้งวัน -> คันแรกเข้า depot ทันที (เช่น Train 13 ถึง PTH 20:33 หลังหมด peak เย็น)
     * +1 วินาที: OFFSET อัตโนมัติ = เวลาวิ่ง + เวลาจอดพอดีเป๊ะ (มีเศษทศนิยม) ไม่งั้นรถที่พร้อม "พอดี" ถูกมองว่าไม่ทัน */
    var turnOf = runs.map(function (r) { return turnTime(model, r); });
    function assign(retire, probe) {
      var vs = [], points = [];
      runs.forEach(function (r, i) {
        // ปลายทางฝั่ง depot (PTH): เผื่อ SAFE วินาที เพราะเวลาวิ่งของ FALKO ช้ากว่าเว็ปได้ 0-5 วิ (WB 25:30 vs 25:32)
        // Mawin_Test_1: รถถึง PTH 17:50:00 (เว็ป) / 17:50:02 (FALKO) + จอด 180 = พร้อม 17:53:02 ไม่ทันเที่ยว 17:53 -> FALKO ใช้รถคันที่ 7
        var lim = DEPOT_SIDE[r.origin] ? r.dep - SAFE : r.dep + 1;
        var ready = vs.filter(function (v) { return !v.retired && v.at === r.origin && v.readyAt <= lim; })
          .sort(function (a, b) { return a.readyAt - b.readyAt; });
        var best = ready[0];
        if (ready.length >= 2 && DEPOT_SIDE[r.origin]) {
          if (retire[i]) { best.retired = true; best = ready[1]; }
          else if (probe && i > probe.after && !points.length) points.push(i);
        }
        if (!best) { best = { idx: vs.length + 1, at: r.origin, readyAt: -Infinity, runs: [] }; vs.push(best); }
        best.runs.push(r);
        best.at = r.dest;
        best.readyAt = r.arr + turnOf[i];
      });
      return { vehicles: vs, next: points[0] };
    }
    var retire = {}, cur = assign(retire, { after: -1 });
    for (var guard = 0; cur.next != null && guard < 500; guard++) {
      var at = cur.next, trial = {};
      Object.keys(retire).forEach(function (k) { trial[k] = true; }); trial[at] = true;
      var t2 = assign(trial, { after: at });
      if (t2.vehicles.length <= cur.vehicles.length) { retire = trial; cur = t2; }
      else cur = { vehicles: cur.vehicles, next: assign(retire, { after: at }).next };
    }
    vehicles = assign(retire).vehicles;
    // แก้ไขเส้นเอง: ตัด/เชื่อม/ส่งเข้า depot (EDIT CUT|FROMDEPOT|LINK|TODEPOT) ก่อนเติมเที่ยว depot
    if (FALKO.core.edits) vehicles = FALKO.core.edits.chains(model, vehicles);
    vehicles.forEach(function (v) { v.runs.forEach(function (r) { r.vehicle = v.idx; }); delete v.retired; });

    var withDepot = model.pullInOut !== 'NONE';
    if (withDepot) relieveTerminals(model, vehicles, errors);

    // แทรกเที่ยว depot (ออกตอนเช้า, เข้าเมื่อว่างนาน/ปลายทางแน่น, เข้าตอนจบวัน)
    // PULLINOUT NONE: ไม่สร้างเที่ยว depot (รถโผล่/หายไปจากสายทางเอง เหมือน FALKO)
    vehicles.forEach(function (v) {
      var list = [], svc = v.runs;
      if (withDepot) list = list.concat(depotRuns(model, 'OUT', svc[0].origin, svc[0].dep - PREP_BEFORE_SERVICE, errors));
      for (var i = 0; i < svc.length; i++) {
        list.push(svc[i]);
        var next = svc[i + 1];
        if (next && withDepot) {
          var idle = next.dep - svc[i].arr;
          if (idle > model.idlePullIn || (v.pullAfter && v.pullAfter[i])) {
            list = list.concat(depotRuns(model, 'IN', svc[i].dest, svc[i].arr + AFTER_SERVICE, errors));
            list = list.concat(depotRuns(model, 'OUT', next.origin, next.dep - PREP_BEFORE_SERVICE, errors));
          }
        }
      }
      if (withDepot) list = list.concat(depotRuns(model, 'IN', svc[svc.length - 1].dest, svc[svc.length - 1].arr + AFTER_SERVICE, errors));
      list.forEach(function (r, j) {
        r.vehicle = v.idx;
        var prefix = r.type === 'SERVICE' ? (r.dir === 'EB' ? '10' : '31') : '25';
        r.trainId = prefix + pad2(v.idx) + pad2(j + 1);
      });
      v.runs = list;
      v.name = String(10 + v.idx);   // เลขรถแบบ FALKO (Vehicles "11-17") ; ตรงกับชีต S1.. ใน Excel
      v.sheet = 'S' + v.idx;
      v.serviceCount = svc.length;
    });

    if (withDepot) separateDepotMoves(model, vehicles);
    vehicles.forEach(function (v) { v.firstOut = v.runs[0].dep; v.lastIn = v.runs[v.runs.length - 1].arr; });

    if (model.fleet != null && vehicles.length > model.fleet) {
      errors.push({ line: 0, kind: 'FLEET', msg: 'ต้องใช้รถ ' + vehicles.length + ' ขบวน แต่ FLEET กำหนดไว้ ' + model.fleet +
        ' ขบวน  ->  เพิ่ม FLEET, ลดความถี่ (เพิ่ม EVERY), ลดเวลาจอด หรือปรับ OFFSET' });
    }

    var all = [];
    vehicles.forEach(function (v) { all = all.concat(v.runs); });
    all.sort(function (a, b) { return a.dep - b.dep; });
    return { vehicles: vehicles, allRuns: all, errors: errors, warnings: warnings };
  }

  return { run: run, turnTime: turnTime };
})();
