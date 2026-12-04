/*
 * core/expand.js  ==  FALKO "Construction / Expand Timetable" (ขั้นที่ 1)
 * ------------------------------------------------------------
 * กระจาย TRIP + SLOT (ตารางเชิงสัญลักษณ์) ออกเป็นเที่ยวรถเดี่ยว (single runs)
 * พร้อมเวลาถึง/ออกทุกสถานี
 *
 * กติกา (ถอดจากพฤติกรรมไฟล์ .FPL -> .exp_fpl ของ FALKO):
 *  - SLOT start end EVERY h  -> ออกจากต้นทาง EB ที่เวลา start, start+h, ... ไม่เกิน end
 *  - เที่ยว WB ออกจากปลายทางที่เวลา (เวลา EB + OFFSET)
 *    ถ้าไม่ระบุ OFFSET: OFFSET = เวลาวิ่ง EB ทั้งเส้น + เวลาจอดที่ปลายทาง
 *  - DWELL ALL ใช้กับสถานีระหว่างทางเท่านั้น สถานีต้น/ปลายทาง (กลับหัวรถ)
 *    ใช้ค่าที่ระบุชื่อสถานีตรง ๆ หรือค่าเริ่มต้น 180 วินาที
 *
 * output: { runs: [...], errors: [...] }
 *   run = { key, trip, line, dir, origin, dest, dep, arr, termDwell,
 *           stops: [{ st, arr, dep, pass }] }   // pass=true คือวิ่งผ่านไม่จอด
 */
FALKO.core.expand = (function () {
  var DEFAULT_DWELL = 30, DEFAULT_TERMINAL_DWELL = 180;

  function segTime(model, a, b, errors) {
    var lv = FALKO.data.runTimes[model.runLevel] || FALKO.data.runTimes[1];
    var key = a + '-' + b;
    var v = lv[key];
    if (v == null) v = FALKO.data.runTimes[1][key];
    if (v == null) { errors.push({ line: 0, msg: 'ไม่มีข้อมูลเวลาวิ่ง node ' + key + ' ใน data/runtimes.js' }); v = 120; }
    return v * model.runFactor * trainFactor(model);
  }

  /* ตัวคูณเวลาวิ่งจากชนิดรถ/TSR
   *  - มี Speed Profile (core/speedProfile.js) -> คิดรายช่วงสถานีใน buildRun (ฟิสิกส์ตามความเร็วจำกัดจริง)
   *    trainFactor() จึงคืน 1 (ยกเว้นกำหนด RUNFACTOR ของชนิดรถเอง)
   *  - ไม่มี Speed Profile -> ใช้สูตรประมาณ runFactorFor() เหมือนเดิม */
  function trainFactor(model) {
    var tt = trainType(model);
    if (FALKO.core.speedProfile && FALKO.data.speedProfile) return tt.runFactor || 1;
    return FALKO.data.runFactorFor(tt);
  }
  function pairFactor(model, from, to, dir, nodeType, lineId) {
    if (!FALKO.core.speedProfile || !FALKO.data.speedProfile || trainType(model).runFactor) return 1;
    return FALKO.core.speedProfile.factor(model, from, to, dir, nodeType, drawnSidings(model, lineId, dir, from, to));
  }
  /* LINEDEF ที่ลากเส้นทางเอง (VIA/VIAWB) -> siding จริงของชานชาลาต้นทาง/ปลายทาง (ต้องมี topology) */
  function drawnSidings(model, lineId, dir, from, to) {
    var L = lineId && model && model.lineDefs && model.lineDefs[lineId], TP = FALKO.core.topology;
    if (!L || !L.via || !L.via[dir] || !TP || !FALKO.data.topology) return null;
    var p = path(lineId, dir, model), pass = {};
    p.forEach(function (x) { pass[x.st] = x.pass; });
    return [from, to].map(function (c) { return TP.sidingKey(TP.stationPlatform(model, lineId, dir, c, pass[c]), dir); });
  }

  /* ชนิดรถของแผน: มาตรฐาน (.zug) หรือ TRAINTYPEDEF */
  function trainType(model, id) {
    id = id || (model && model.trainType);
    return (model && model.trainTypeDefs && model.trainTypeDefs[id]) || FALKO.data.trainTypes[id] || FALKO.data.trainTypes[FALKO.data.defaultTrainType];
  }
  function allTrainTypes(model) {
    var out = {};
    Object.keys(FALKO.data.trainTypes).forEach(function (k) { out[k] = FALKO.data.trainTypes[k]; });
    Object.keys((model && model.trainTypeDefs) || {}).forEach(function (k) { out[k] = model.trainTypeDefs[k]; });
    return out;
  }

  /* ชื่อ Line (FALKO) ของแต่ละ Trip: เรียงต่อกัน L0, L1, L2 ... ตามทิศที่ Trip วิ่งจริง
   * -> [{ EB: 'L0'|null, WB: 'L1'|null, set: 'M0' }] (index ตรงกับ model.trips)
   * Trip ไป-กลับทุกตัว = L(2i), L(2i+1) เหมือน FALKO ; Trip ทิศเดียวไม่เว้นเลขให้ทิศที่ไม่มี */
  function lineNames(model) {
    var k = 0;
    return ((model && model.trips) || []).map(function (t, i) {
      var o = { EB: null, WB: null, set: 'M' + i };
      if (t.dir !== 'WB') o.EB = 'L' + (k++);
      if (t.dir !== 'EB') o.WB = 'L' + (k++);
      return o;
    });
  }

  /* รูปแบบสาย: สายมาตรฐาน (data/runtimes.js) หรือ LINEDEF ของแผนนี้ */
  function lineDef(lineId, model) {
    return (model && model.lineDefs && model.lineDefs[lineId]) || FALKO.data.lines[lineId] || FALKO.data.lines.CITY;
  }
  /* ทุกสายที่ใช้ได้ในแผนนี้ { id: def } */
  function allLines(model) {
    var out = {};
    Object.keys(FALKO.data.lines).forEach(function (k) { out[k] = FALKO.data.lines[k]; });
    Object.keys((model && model.lineDefs) || {}).forEach(function (k) { out[k] = model.lineDefs[k]; });
    return out;
  }

  /* ลำดับสถานีจริงของเที่ยวหนึ่ง ๆ (รวมสถานีที่วิ่งผ่าน) */
  function path(lineId, dir, model) {
    var L = lineDef(lineId, model);
    var all = FALKO.data.stations.map(function (s) { return s.code; });
    var i0 = all.indexOf(L.stops[0]), i1 = all.indexOf(L.stops[L.stops.length - 1]);
    var seq = all.slice(i0, i1 + 1);
    if (dir === 'WB') seq.reverse();
    return seq.map(function (code) { return { st: code, pass: L.stops.indexOf(code) < 0 }; });
  }

  function nodeOf(code, nodeType) { return FALKO.data.stationByCode(code).nodes[nodeType]; }

  function dwellOf(trip, dir, st, isTerminal) {
    var d = trip.dwell;
    if (d[dir][st] != null) return d[dir][st];
    if (d.ANY[st] != null) return d.ANY[st];
    if (isTerminal) return DEFAULT_TERMINAL_DWELL;
    if (d[dir].ALL != null) return d[dir].ALL;
    if (d.ANY.ALL != null) return d.ANY.ALL;
    return DEFAULT_DWELL;
  }

  /* สร้างเที่ยวเดี่ยว 1 เที่ยว เริ่มออกต้นทางที่เวลา dep */
  function buildRun(model, trip, dir, dep, errors) {
    var L = lineDef(trip.line, model);
    var p = path(trip.line, dir, model);
    var t = dep, stops = [];
    for (var i = 0; i < p.length; i++) {
      var cur = p[i];
      if (i === 0) { stops.push({ st: cur.st, arr: null, dep: t, pass: false }); continue; }
      var prev = p[i - 1];
      t += segTime(model, nodeOf(prev.st, L.nodeType), nodeOf(cur.st, L.nodeType), errors) * pairFactor(model, prev.st, cur.st, dir, L.nodeType, trip.line);
      if (cur.pass) {
        t -= model.passBonus / 2;                 // ไม่ต้องเบรกเข้าสถานี
        stops.push({ st: cur.st, arr: t, dep: t, pass: true });
        t -= model.passBonus / 2;                 // ไม่ต้องเร่งออกจากสถานี
        continue;
      }
      if (i === p.length - 1) { stops.push({ st: cur.st, arr: t, dep: null, pass: false }); break; }
      var dw = dwellOf(trip, dir, cur.st, false);
      stops.push({ st: cur.st, arr: t, dep: t + dw, pass: false });
      t += dw;
    }
    var origin = p[0].st, dest = p[p.length - 1].st;
    return {
      trip: trip.name, line: trip.line, dir: dir, origin: origin, dest: dest,
      dep: dep, arr: stops[stops.length - 1].arr, stops: stops,
      termDwell: dwellOf(trip, dir, dest, true),   // เวลาจอดกลับหัวรถที่ปลายทาง
      type: 'SERVICE'
    };
  }

  /* เวลาออกต้นทางทั้งหมดจาก SLOT (ตัดเวลาซ้ำที่ใกล้กันไม่เกิน 30 วินาที) */
  function slotTimes(trip) {
    var raw = [];
    trip.slots.forEach(function (s) {
      var hws = s.headways && s.headways.length ? s.headways : [s.headway];
      // headway หลายค่าวนซ้ำเป็นรอบ (FALKO: "7-9:30 600 300")
      for (var t = s.start, k = 0; t <= s.end + 0.5; t += hws[k % hws.length], k++) raw.push(t);
    });
    (trip.departs || []).forEach(function (t) { raw.push(t); });
    raw.sort(function (a, b) { return a - b; });
    var times = [];
    raw.forEach(function (t) {
      if (times.length && Math.abs(times[times.length - 1] - t) < 30) return;
      times.push(t);
    });
    var gap = trip.gap || 0;
    return times.map(function (t) { return t + gap; });
  }

  function run(model) {
    var errors = [], runs = [];
    model.trips.forEach(function (trip) {
      if (trip.active === false) return;   // FALKO: Trip ที่ไม่ active ไม่ถูกนำไปสร้างตาราง
      var times = slotTimes(trip);
      var offset = trip.offset;
      if (offset == null && trip.dir === 'BOTH') {
        // OFFSET อัตโนมัติแบบ FALKO (Set "L0+L1 ... 1 <turn>"): เที่ยวกลับออก = ถึงปลายทาง + เวลาจอดปลายทาง + เวลากลับหัว (MINTURN)
        // ตรวจกับแผนจริง 3_CHW1510851215_130: วิ่ง 1512 + จอด SVB 180 + 60 = 1752 = L10 - L00 ใน .exp_fpl
        var probe = buildRun(model, trip, 'EB', 0, errors);
        offset = probe.arr + probe.termDwell + (trip.turn != null ? trip.turn : (model.minTurn || 0));
      }
      trip.effectiveOffset = offset;
      times.forEach(function (t) {
        if (trip.dir === 'BOTH' || trip.dir === 'EB') runs.push(buildRun(model, trip, 'EB', t, errors));
        if (trip.dir === 'BOTH') runs.push(buildRun(model, trip, 'WB', t + offset, errors));
        if (trip.dir === 'WB') runs.push(buildRun(model, trip, 'WB', t, errors));
      });
    });
    runs.sort(function (a, b) { return a.dep - b.dep; });
    runs.forEach(function (r, i) { r.key = 'R' + i; });
    if (FALKO.core.edits) FALKO.core.edits.assignRefs(runs);   // ref = EB@hh:mm:ss ใช้อ้างเที่ยวในคำสั่ง EDIT
    return { runs: runs, errors: errors };
  }

  return { run: run, buildRun: buildRun, lineNames: lineNames, path: path, lineDef: lineDef, allLines: allLines, trainType: trainType, allTrainTypes: allTrainTypes, pairFactor: pairFactor, segTime: segTime, slotTimes: slotTimes, dwellOf: dwellOf };
})();
