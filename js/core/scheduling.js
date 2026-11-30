/*
 * core/scheduling.js  ==  FALKO "Construction / Vehicle Scheduling" (ขั้นที่ 2)
 * ------------------------------------------------------------
 * จัดขบวนรถ (vehicle) ให้กับเที่ยวรถทุกเที่ยว โดยพยายามใช้รถน้อยที่สุด
 * และเติมเที่ยวเข้า/ออก depot ให้อัตโนมัติ (เหมือน FALKO)
 *
 * อัลกอริทึม (greedy, LIFO):
 *   เรียงเที่ยวตามเวลาออก -> สำหรับแต่ละเที่ยว หา "รถที่จอดอยู่ที่ต้นทาง
 *   และพร้อมแล้ว" (ถึงแล้ว + เวลากลับหัวรถ) ถ้ามีหลายคันเอาคันที่เพิ่งพร้อมล่าสุด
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

  function turnTime(model, run) {
    var tt = FALKO.core.expand.trainType(model);
    return Math.max(model.minTurn, tt.turnSec, run.termDwell || 0);
  }

  /*
   * เที่ยว depot ตามรางจริง (ARL_Mainline.geo): ทางเข้า-ออก depot DP1 ต่อกับสายหลักฝั่ง MAS/PTH เท่านั้น
   * (จาก depot ไปทาง RKH/SVB ตรง ๆ ไม่ได้ ต้องกลับหัว) จึงเป็น
   *   ออกไป PTH : DP1 -> MAS -> RPR -> PTH                                   (WB)
   *   ออกไป SVB : DP1 -> MAS -> RPR -> PTH (กลับหัว) -> RPR -> ... -> SVB   (WB แล้ว EB, ไม่รับผู้โดยสาร)
   *   เข้าจาก PTH: PTH -> RPR -> MAS -> DP1                                   (EB)
   *   เข้าจาก SVB: SVB -> ... -> RPR -> PTH (กลับหัว) -> RPR -> MAS -> DP1  (WB แล้ว EB)
   * คืน array ของเที่ยว (1 หรือ 2 ท่อน) ; ท่อนวิ่งเปล่าระหว่าง PTH-SVB มี positioning = true
   * time = เวลาถึงปลายทาง (OUT) หรือเวลาออกจากปลายทาง (IN)
   */
  var MAIN_NODES = [101, 102, 2103, 104, 2105, 106, 107, 2108], MAIN_CODES = ['PTH', 'RPR', 'MAS', 'RKH', 'HUM', 'BTC', 'LKB', 'SVB'];
  function depotRuns(model, kind, terminal, time, errors) {
    var dp = FALKO.data.depots[model.depot.code];
    var outPth = { nodes: [dp.nodeWB, 2103, 102, 101], codes: ['DP', 'MAS', 'RPR', 'PTH'], dir: 'WB' };
    var inPth = { nodes: [101, 102, 2103, dp.nodeEB], codes: ['PTH', 'RPR', 'MAS', 'DP'], dir: 'EB' };
    var eb = { nodes: MAIN_NODES, codes: MAIN_CODES, dir: 'EB' };
    var wb = { nodes: MAIN_NODES.slice().reverse(), codes: MAIN_CODES.slice().reverse(), dir: 'WB' };
    var turn = turnTime(model, {});
    if (terminal === 'PTH' || terminal === 'SVB') {
      if (kind === 'OUT') {
        if (terminal === 'PTH') return [mk(model, 'OUT', outPth, time, true, errors)];
        var b = mk(model, 'OUT', eb, time, true, errors);                  // PTH -> SVB วิ่งเปล่า
        var a = mk(model, 'OUT', outPth, b.dep - turn, true, errors);      // depot -> PTH
        b.positioning = true;
        // กลับหัวที่ชานชาลา PTH ฝั่ง EB (ชานชาลาที่ออกไป SVB) ; plat = ชานชาลาที่ใช้จริง (animation)
        a.stops[a.stops.length - 1].plat = 'PTH_EB'; b.stops[0].plat = 'PTH_EB';
        return [a, b];
      }
      if (terminal === 'PTH') return [mk(model, 'IN', inPth, time, false, errors)];
      var c = mk(model, 'IN', wb, time, false, errors);                    // SVB -> PTH วิ่งเปล่า
      var d = mk(model, 'IN', inPth, c.arr + turn, false, errors);         // PTH -> depot
      c.positioning = true;
      c.stops[c.stops.length - 1].plat = 'PTH_WB'; d.stops[0].plat = 'PTH_WB';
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
    var total = times[times.length - 1], dep = atEnd ? time - total : time, n = p.codes.length;
    var stops = p.codes.map(function (c, i) {
      var t = dep + times[i];
      return { st: c === 'DP' ? model.depot.code : c, arr: i === 0 ? null : t, dep: i === n - 1 ? null : t, pass: i > 0 && i < n - 1, depot: c === 'DP' };
    });
    return { type: kind === 'OUT' ? 'PULL_OUT' : 'PULL_IN', trip: kind === 'OUT' ? 'ออกจาก depot' : 'เข้า depot',
             line: 'DEPOT', dir: p.dir, origin: stops[0].st, dest: stops[n - 1].st,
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

  function run(model, runs) {
    var errors = [], warnings = [];
    var vehicles = [];

    runs.forEach(function (r) {
      var best = null;
      vehicles.forEach(function (v) {
        // LIFO: ใช้คันที่เพิ่งพร้อมล่าสุด คันที่รอนานจะได้ว่างยาวและถูกส่งเข้า depot (ไม่กินรางจอดปลายทาง)
        if (v.at === r.origin && v.readyAt <= r.dep && (!best || v.readyAt > best.readyAt)) best = v;
      });
      if (!best) {
        best = { idx: vehicles.length + 1, at: r.origin, readyAt: -Infinity, runs: [] };
        vehicles.push(best);
      }
      best.runs.push(r);
      r.vehicle = best.idx;
      best.at = r.dest;
      best.readyAt = r.arr + turnTime(model, r);
    });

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
      v.firstOut = list[0].dep;
      v.lastIn = list[list.length - 1].arr;
      v.serviceCount = svc.length;
    });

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
