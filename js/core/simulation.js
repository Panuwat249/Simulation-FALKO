/*
 * core/simulation.js  ==  FALKO "Simulation / Start"
 * ------------------------------------------------------------
 * จำลองการเดินรถจริงเมื่อมีเหตุขัดข้อง (คำสั่ง DELAY) แล้วดูว่าความล่าช้า
 * ลามไปขบวนอื่นอย่างไร
 *
 * แบบจำลอง (event-ordered, ง่ายแต่สะท้อนหลักการ):
 *   1. ประมวลผลเที่ยวรถตามลำดับเวลาออกตามแผน
 *   2. รถออกต้นทางไม่ก่อนเวลาตามแผน และไม่ก่อนรถพร้อม (เที่ยวก่อนหน้าของรถคันเดียวกันถึง + กลับหัว)
 *   3. เวลาวิ่งระหว่างสถานี = ตามแผน
 *   4. เข้าสถานีได้เมื่อขบวนก่อนหน้า (ทิศเดียวกัน) ออกไปแล้วอย่างน้อย SEP วินาที
 *      SEP = MINHEADWAY / 2  (แทนระยะ block ของระบบอาณัติสัญญาณ)
 *   5. เวลาจอด = ตามแผน + DELAY (ถ้ามี) ; ถ้ารถล่าช้า ลดเวลาจอดได้ไม่เกิน RECOVERY
 *   6. ไม่ออกก่อนเวลาตามแผน (รถที่เร็วกว่าแผนจะรอ)
 *
 * output: map trainId -> { stops:[{st, arr, dep}], delayEnd }  และสรุปสถิติ
 */
FALKO.core.simulation = (function () {
  var PUNCTUAL_LIMIT = 180; // ถึงปลายทางช้าไม่เกิน 3 นาที = ตรงเวลา

  function resolveDelays(model, runs) {
    var list = [], errors = [];
    model.delays.forEach(function (d) {
      var target = null;
      if (d.trainId) {
        target = runs.find(function (r) { return r.trainId === d.trainId; });
      } else {
        runs.forEach(function (r) {
          if (r.type === 'SERVICE' && r.dir === d.dir && r.dep >= d.after && (!target || r.dep < target.dep)) target = r;
        });
      }
      if (!target) { errors.push({ line: d.srcLine, msg: 'DELAY: ไม่พบขบวนที่ตรงเงื่อนไข' }); return; }
      if (!target.stops.some(function (s) { return s.st === d.station && !s.pass; })) {
        errors.push({ line: d.srcLine, msg: 'DELAY: ขบวน ' + target.trainId + ' ไม่ได้จอดที่ ' + d.station }); return;
      }
      list.push({ trainId: target.trainId, station: d.station, sec: d.sec, srcLine: d.srcLine });
    });
    return { list: list, errors: errors };
  }

  function run(model, sched) {
    var res = resolveDelays(model, sched.allRuns);
    var extra = {};
    res.list.forEach(function (d) { extra[d.trainId + '@' + d.station] = (extra[d.trainId + '@' + d.station] || 0) + d.sec; });

    var SEP = model.minHeadway / 2;
    var lastDep = { EB: {}, WB: {} };
    var vehReady = {};
    var actual = {};
    var runs = sched.allRuns.slice().sort(function (a, b) { return a.dep - b.dep; });

    runs.forEach(function (r) {
      var ready = vehReady[r.vehicle] != null ? vehReady[r.vehicle] : -Infinity;
      var out = [], t;
      for (var i = 0; i < r.stops.length; i++) {
        var s = r.stops[i], a = { st: s.st, arr: null, dep: null, pass: s.pass, depot: s.depot, plat: s.plat, node: s.node, km: s.km, rev: s.rev };
        if (i === 0) {
          t = Math.max(s.dep, ready);
          a.dep = t;
        } else {
          var p = r.stops[i - 1];
          var runSeg = s.arr - (p.dep != null ? p.dep : p.arr);
          t = out[i - 1].dep + runSeg;
          if (r.type === 'SERVICE' && lastDep[r.dir][s.st] != null) t = Math.max(t, lastDep[r.dir][s.st] + SEP);
          a.arr = t;
          if (s.dep != null) {
            var plannedDwell = s.dep - s.arr;
            var late = t > s.arr + 1;
            var dwell = Math.max(0, plannedDwell - (late ? model.recovery : 0)) + (extra[r.trainId + '@' + s.st] || 0);
            a.dep = Math.max(s.dep, t + dwell);
            if (s.pass) a.dep = t;
          }
        }
        if (r.type === 'SERVICE') lastDep[r.dir][s.st] = a.dep != null ? a.dep : a.arr;
        out.push(a);
      }
      var last = out[out.length - 1];
      actual[r.trainId] = { stops: out, delayEnd: last.arr - r.arr, delayStart: out[0].dep - r.dep };
      vehReady[r.vehicle] = last.arr + (r.type === 'SERVICE' ? FALKO.core.scheduling.turnTime(model, r) : 0);
    });

    var svc = sched.allRuns.filter(function (r) { return r.type === 'SERVICE'; });
    var delayed = svc.filter(function (r) { return actual[r.trainId].delayEnd > 30; });
    var punctual = svc.filter(function (r) { return actual[r.trainId].delayEnd <= PUNCTUAL_LIMIT; }).length;
    var maxDelay = 0, maxId = null;
    svc.forEach(function (r) { var d = actual[r.trainId].delayEnd; if (d > maxDelay) { maxDelay = d; maxId = r.trainId; } });

    return {
      actual: actual, delays: res.list, errors: res.errors,
      summary: {
        hasDisturbance: res.list.length > 0,
        delayedRuns: delayed.length, maxDelay: maxDelay, maxDelayTrain: maxId,
        punctuality: svc.length ? punctual / svc.length : 1,
        totalDelay: delayed.reduce(function (s, r) { return s + actual[r.trainId].delayEnd; }, 0)
      }
    };
  }

  return { run: run, PUNCTUAL_LIMIT: PUNCTUAL_LIMIT };
})();
