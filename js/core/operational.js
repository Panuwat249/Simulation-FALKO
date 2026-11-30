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
    terminalOccupancy(model, sched.vehicles, out);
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
