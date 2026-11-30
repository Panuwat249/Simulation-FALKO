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

  /* เที่ยว depot: เส้นทาง node และสถานีที่วิ่งผ่าน */
  function depotRun(model, kind, terminal, time, errors) {
    var dp = FALKO.data.depots[model.depot.code];
    var seg = FALKO.core.expand.segTime;
    var st = FALKO.data.stationByCode;
    var nodes, codes;
    // ทิศ WB (มุ่ง PTH) ออกทาง node 151, ทิศ EB (มุ่ง SVB) ออกทาง node 150
    if (kind === 'OUT' && terminal === 'PTH') { nodes = [dp.nodeWB, 2103, 102, 101]; codes = ['DP', 'MAS', 'RPR', 'PTH']; }
    else if (kind === 'OUT' && terminal === 'SVB') { nodes = [dp.nodeEB, 104, 2105, 106, 107, 2108]; codes = ['DP', 'RKH', 'HUM', 'BTC', 'LKB', 'SVB']; }
    else if (kind === 'IN' && terminal === 'PTH') { nodes = [101, 102, 2103, dp.nodeEB]; codes = ['PTH', 'RPR', 'MAS', 'DP']; }
    else if (kind === 'IN' && terminal === 'SVB') { nodes = [2108, 107, 106, 2105, 104, dp.nodeWB]; codes = ['SVB', 'LKB', 'BTC', 'HUM', 'RKH', 'DP']; }
    else {
      // ต้นทาง/ปลายทางอื่น (เช่น MAS ของสาย Express) : ประมาณจาก MAS
      nodes = kind === 'OUT' ? [dp.nodeWB, 2103] : [2103, dp.nodeEB]; codes = kind === 'OUT' ? ['DP', terminal] : [terminal, 'DP'];
    }
    var times = [0];
    // ตัวคูณชนิดรถ/TSR ของเที่ยว depot: ใช้ค่าเฉลี่ยทั้งสาย (PTH -> SVB)
    var df = FALKO.core.expand.pairFactor(model, 'PTH', 'SVB', 'EB', 'city');
    for (var i = 1; i < nodes.length; i++) times.push(times[i - 1] + seg(model, nodes[i - 1], nodes[i], errors) * df - (i < nodes.length - 1 ? model.passBonus : 0));
    var total = times[times.length - 1];
    var dep = kind === 'OUT' ? time - total : time;
    var stops = codes.map(function (c, i) {
      var t = dep + times[i];
      return { st: c === 'DP' ? model.depot.code : c, arr: i === 0 ? null : t, dep: i === codes.length - 1 ? null : t, pass: i > 0 && i < codes.length - 1, depot: c === 'DP' };
    });
    var dir = (kind === 'OUT' && terminal === 'PTH') || (kind === 'IN' && terminal === 'SVB') ? 'WB' : 'EB';
    return { type: kind === 'OUT' ? 'PULL_OUT' : 'PULL_IN', trip: kind === 'OUT' ? 'ออกจาก depot' : 'เข้า depot',
             line: 'DEPOT', dir: dir, origin: stops[0].st, dest: stops[stops.length - 1].st,
             dep: dep, arr: dep + total, stops: stops, termDwell: 0 };
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* เวลาที่ใช้ส่งรถเข้า depot แล้วออกกลับมาที่สถานีเดิม (รวมเวลาเผื่อ) */
  function depotRoundTrip(model, code, errors) {
    var a = depotRun(model, 'IN', code, 0, errors), b = depotRun(model, 'OUT', code, 0, errors);
    return (a.arr - a.dep) + (b.arr - b.dep) + AFTER_SERVICE + PREP_BEFORE_SERVICE + 300;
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
      if (withDepot) list.push(depotRun(model, 'OUT', svc[0].origin, svc[0].dep - PREP_BEFORE_SERVICE, errors));
      for (var i = 0; i < svc.length; i++) {
        list.push(svc[i]);
        var next = svc[i + 1];
        if (next && withDepot) {
          var idle = next.dep - svc[i].arr;
          if (idle > model.idlePullIn || (v.pullAfter && v.pullAfter[i])) {
            list.push(depotRun(model, 'IN', svc[i].dest, svc[i].arr + AFTER_SERVICE, errors));
            list.push(depotRun(model, 'OUT', next.origin, next.dep - PREP_BEFORE_SERVICE, errors));
          }
        }
      }
      if (withDepot) list.push(depotRun(model, 'IN', svc[svc.length - 1].dest, svc[svc.length - 1].arr + AFTER_SERVICE, errors));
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
