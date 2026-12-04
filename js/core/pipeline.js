/*
 * core/pipeline.js  ==  FALKO "Construction / Generate operative Timetable" (F5)
 * ------------------------------------------------------------
 * รวมทุกขั้นตอนตามลำดับเดียวกับคู่มือ FALKO:
 *   0. parse         โค้ดแผน -> model (ตารางเชิงสัญลักษณ์)
 *   1. expand        Expand Timetable
 *   2. scheduling    Vehicle Scheduling
 *   3. operational   Operational Planning + Routing (ตรวจข้อจำกัด)
 *   4. simulation    Simulation (เมื่อมี DELAY)
 *
 * UI เรียกแค่ FALKO.core.pipeline.generate(text) แล้วเอา result ไปแสดง
 * result.steps[] บอกสถานะของแต่ละขั้น (ok / warn / error)
 */
FALKO.core.pipeline = (function () {
  function generate(text) {
    var C = FALKO.core;
    var R = { steps: [], errors: [], warnings: [], code: text };
    function step(id, label, fn) {
      var t0 = performance.now();
      try { fn(); } catch (e) { R.errors.push({ line: 0, msg: label + ' ล้มเหลว: ' + e.message }); console.error(e); }
      R.steps.push({ id: id, label: label, ms: Math.round(performance.now() - t0) });
    }

    step('parse', 'อ่านโค้ดแผน', function () {
      R.model = C.parser.parse(text);
      R.errors = R.errors.concat(R.model.errors);
      R.warnings = R.warnings.concat(R.model.warnings);
    });
    if (R.errors.length) return finish(R);

    step('expand', '1. Expand Timetable', function () {
      var e = C.expand.run(R.model);
      R.runs = e.runs; R.errors = R.errors.concat(e.errors);
      if (C.edits) R.runs = C.edits.pre(R.model, R.runs);   // EDIT DELETE / COPY
    });
    // แผนว่าง (ยังไม่มี TRIP) ไม่ใช่ error: หยุดตรงนี้ ให้หน้าเว็ปแสดงแผนผังรางให้สร้าง Line/Trip เอง
    if (!R.errors.length && !R.model.trips.length) { R.empty = true; return finish(R); }
    if (R.errors.length || !R.runs.length) { if (!R.runs || !R.runs.length) R.errors.push({ line: 0, msg: 'ไม่มีเที่ยวรถเลย ตรวจ SLOT' }); return finish(R); }

    step('scheduling', '2. Vehicle Scheduling', function () {
      R.sched = C.scheduling.run(R.model, R.runs);
      R.errors = R.errors.concat(R.sched.errors);
      // กลยุทธ์ที่นักวางแผนใส่เอง (STRATEGY M ...) = เลื่อนเที่ยว/ชานชาลารายเที่ยวแบบ .par ของ FALKO
      if (C.strategy) { R.strat = C.strategy.apply(R.model, R.sched); R.warnings = R.warnings.concat(R.strat.warnings); }
      if (C.edits) C.edits.post(R.model, R.sched);           // EDIT SHIFT / SHIFTNEXT / ARR / DEP / PLATFORM
    });
    step('operational', '3. Operational Planning / Routing', function () {
      R.ops = C.operational.run(R.model, R.sched);
      // รถต่อเที่ยวไม่ได้จริงหลังแก้เส้นเอง (คนละสถานี / ออกก่อนถึง)
      if (C.edits) { R.ops.conflicts = R.ops.conflicts.concat(C.edits.check(R.model, R.sched)); R.ops.conflicts.sort(function (a, b) { return a.time - b.time; }); }
    });
    step('simulation', '4. Simulation', function () {
      R.sim = C.simulation.run(R.model, R.sched);
      R.errors = R.errors.concat(R.sim.errors);
    });
    return finish(R);
  }

  function finish(R) {
    if (R.model && R.model.editMsgs && R.model.editMsgs.length) R.warnings = R.warnings.concat(R.model.editMsgs);
    var conf = (R.ops && R.ops.conflicts) || [];
    R.errorCount = R.errors.length + conf.filter(function (c) { return c.severity === 'error'; }).length;
    R.warnCount = R.warnings.length + conf.filter(function (c) { return c.severity === 'warning'; }).length;
    R.ok = !!(R.sched && R.ops);
    return R;
  }

  return { generate: generate };
})();
