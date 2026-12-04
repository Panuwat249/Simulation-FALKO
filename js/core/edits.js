/*
 * core/edits.js  แก้ไขเส้นกราฟรายเที่ยว (คลิกเส้นใน Time Distance Diagram แล้วเลือกเมนู)
 * ------------------------------------------------------------
 * ทุกการแก้ไขเก็บเป็นบรรทัด EDIT ในโค้ดแผน (แก้/ลบ/Undo ได้ทุกบรรทัด) ใช้ตามลำดับบนลงล่าง
 * อ้างเที่ยวด้วย <ทิศ>@<เวลาออกต้นทางตามตาราง> เช่น EB@05:14:12 (ไม่เปลี่ยนแม้เลขรถ/เลขเที่ยวเปลี่ยน)
 *
 *   ก่อนจัดรถ (Expand):
 *     EDIT DELETE  EB@05:14:12                 ลบเที่ยวนี้ (จัดรถใหม่ทั้งหมด)
 *     EDIT COPY    EB@05:14:12 +7:30           คัดลอกเที่ยว เลื่อน +7 นาที 30 วินาที (หรือ @05:20:00 = เวลาออกใหม่)
 *   หลังจัดรถ (Vehicle Scheduling ก่อนเติมเที่ยว depot):
 *     EDIT CUT       EB@05:14:12               ตัดเชื่อม: หลังเที่ยวนี้รถเข้า depot ; เที่ยวถัดไปใช้รถคันใหม่ออกจาก depot
 *     EDIT FROMDEPOT EB@05:14:12               เที่ยวนี้ใช้รถออกจาก depot (ตัดเชื่อมกับเที่ยวก่อนหน้า)
 *     EDIT LINK      EB@05:14:12 WB@05:44:12   เชื่อม: หลังเที่ยวแรกรถคันนี้ไปวิ่งเที่ยวที่สอง (สลับท้ายสายรถของ 2 คัน)
 *     EDIT TODEPOT   WB@05:44:12               เปลี่ยนเที่ยวนี้จากวิ่งบริการเป็นนำรถเข้า depot (เที่ยวหลังจากนั้นใช้รถคันใหม่)
 *   หลังกลยุทธ์ STRATEGY (ปรับเวลา):
 *     EDIT SHIFT     EB@05:14:12 -0:30         เลื่อนทั้งเที่ยว (นาที:วินาที หรือ วินาที)
 *     EDIT SHIFTNEXT EB@05:14:12 +1:00         เลื่อนเที่ยวนี้และทุกเที่ยวต่อจากนี้ของรถคันเดียวกัน
 *     EDIT ARR       EB@05:14:12 RKH 05:20:40  ตั้งเวลาถึงสถานี (สถานีหลังจากนั้นเลื่อนตาม)
 *     EDIT DEP       EB@05:14:12 RKH 05:21:30  ตั้งเวลาออกจากสถานี = เปลี่ยนเวลาจอด (สถานีหลังจากนั้นเลื่อนตาม)
 *     EDIT PLATFORM  EB@05:14:12 PTH PTH_WB    ใช้ชานชาลานี้ที่สถานีนั้น
 *
 * ไม่แตะ DOM ; ข้อความเตือนเก็บที่ model.editMsgs ; check() ตรวจรถวิ่งต่อกันได้จริง (conflict VEHICLE)
 */
FALKO.core.edits = (function () {
  var T = FALKO.core.time;

  function refOf(r) { return r.dir + '@' + T.fmt(r.dep0 != null ? r.dep0 : r.dep); }
  /* ตั้ง ref ให้ทุกเที่ยว (เรียกจาก expand.run) ; ซ้ำ -> ต่อท้าย #2 */
  function assignRefs(runs) {
    var seen = {};
    runs.forEach(function (r) {
      if (r.ref) { seen[r.ref] = 1; return; }
      r.dep0 = r.dep;
      var b = refOf(r), x = b, n = 2;
      while (seen[x]) x = b + '#' + (n++);
      seen[x] = 1; r.ref = x;
    });
  }
  /* "+7:30" / "-0:30" / "+90" -> วินาที (นาที:วินาที) ; "@05:20:00" -> { abs } */
  function delta(v) {
    v = String(v || '');
    if (v[0] === '@') { var a = T.parseClock(v.slice(1)); return isNaN(a) ? null : { abs: a }; }
    var m = /^([+-])?(.+)$/.exec(v); if (!m) return null;
    var d = T.parseDuration(m[2]); if (isNaN(d)) return null;
    return { rel: m[1] === '-' ? -d : d };
  }
  function clock(v) { var s = T.parseClock(v); if (isNaN(s) && /^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) { var p = v.split(':').map(Number); s = p[0] * 3600 + p[1] * 60 + (p[2] || 0); } return s; }
  function msg(model, e, text) { (model.editMsgs = model.editMsgs || []).push({ line: e.line, msg: 'EDIT ' + e.text + ': ' + text }); }
  function list(model, ops) { return (model.edits || []).filter(function (e) { return ops.indexOf(e.op) >= 0; }); }
  function shiftRun(r, sec, from) {
    from = from || 0;
    for (var i = from; i < r.stops.length; i++) { var s = r.stops[i]; if (s.arr != null) s.arr += sec; if (s.dep != null) s.dep += sec; }
    if (from === 0) r.dep += sec;
    r.arr += sec;
  }
  function tag(r, e) { r.edits = (r.edits || []).concat([e.text]); }
  function clone(r) { var c = JSON.parse(JSON.stringify(r)); delete c.ref; delete c.edits; return c; }

  /* ---------- 1) ก่อนจัดรถ: DELETE / COPY ---------- */
  function pre(model, runs) {
    model.editMsgs = [];
    var es = list(model, ['DELETE', 'COPY']);
    if (!es.length) return runs;
    runs = runs.slice();
    es.forEach(function (e) {
      var ref = e.args[0], i = -1;
      runs.forEach(function (r, k) { if (r.ref === ref) i = k; });
      if (i < 0) { msg(model, e, 'ไม่พบเที่ยว ' + ref + ' (ตาราง/SLOT อาจเปลี่ยนไปแล้ว) จึงไม่ได้ใช้'); return; }
      if (e.op === 'DELETE') { runs.splice(i, 1); return; }
      var d = delta(e.args[1]);
      if (!d) { msg(model, e, 'ต้องระบุเวลา เช่น +7:30, -2:00 หรือ @05:20:00'); return; }
      var c = clone(runs[i]), sec = d.abs != null ? d.abs - c.dep : d.rel;
      shiftRun(c, sec); c.copyOf = ref; c.edits = [e.text];
      runs.push(c);
    });
    runs.sort(function (a, b) { return a.dep - b.dep; });
    runs.forEach(function (r, k) { r.key = 'R' + k; });
    assignRefs(runs);
    return runs;
  }

  /* ---------- 2) หลังจัดรถ ก่อนเติมเที่ยว depot: CUT / FROMDEPOT / LINK / TODEPOT ---------- */
  function find(vs, ref) {
    for (var a = 0; a < vs.length; a++) for (var b = 0; b < vs[a].runs.length; b++) if (vs[a].runs[b].ref === ref) return { v: vs[a], i: b };
    return null;
  }
  function chains(model, vehicles) {
    var es = list(model, ['CUT', 'FROMDEPOT', 'LINK', 'TODEPOT']);
    if (!es.length) return vehicles;
    var vs = vehicles.slice();
    function newVeh(runs) { if (runs.length) vs.push({ idx: 0, at: null, runs: runs }); }
    es.forEach(function (e) {
      var f = find(vs, e.args[0]);
      if (!f) { msg(model, e, 'ไม่พบเที่ยว ' + e.args[0] + ' ในตารางนี้ จึงไม่ได้ใช้'); return; }
      var v = f.v, i = f.i, r = v.runs[i];
      if (e.op === 'CUT') {
        if (i === v.runs.length - 1) { msg(model, e, 'เป็นเที่ยวสุดท้ายของรถคันนี้อยู่แล้ว (เข้า depot หลังเที่ยวนี้)'); return; }
        newVeh(v.runs.slice(i + 1)); v.runs = v.runs.slice(0, i + 1);
      } else if (e.op === 'FROMDEPOT') {
        if (i === 0) { msg(model, e, 'เที่ยวนี้ออกจาก depot อยู่แล้ว'); return; }
        newVeh(v.runs.slice(i)); v.runs = v.runs.slice(0, i);
      } else if (e.op === 'TODEPOT') {
        newVeh(v.runs.slice(i + 1)); v.runs = v.runs.slice(0, i);
        if (!v.runs.length) msg(model, e, 'รถคันนี้ไม่มีเที่ยวก่อนหน้า: เที่ยวนี้ถูกยกเลิก (รถไม่ต้องออกจาก depot)');
        r.removed = true;
      } else if (e.op === 'LINK') {
        var g = find(vs, e.args[1]);
        if (!g) { msg(model, e, 'ไม่พบเที่ยว ' + e.args[1] + ' ในตารางนี้ จึงไม่ได้ใช้'); return; }
        var w = g.v, j = g.i;
        if (w === v) {
          if (j <= i) { msg(model, e, 'เที่ยวที่สองต้องอยู่หลังเที่ยวแรก'); return; }
          if (j === i + 1) { msg(model, e, 'สองเที่ยวนี้ต่อกันอยู่แล้ว'); return; }
          newVeh(v.runs.slice(i + 1, j)); v.runs = v.runs.slice(0, i + 1).concat(v.runs.slice(j));
        } else {
          var tailV = v.runs.slice(i + 1), headW = w.runs.slice(0, j), tailW = w.runs.slice(j);
          v.runs = v.runs.slice(0, i + 1).concat(tailW);
          w.runs = headW.concat(tailV);
        }
      }
      tag(r, e);
    });
    vs = vs.filter(function (v) { return v.runs.length; });
    vs.forEach(function (v, k) { v.idx = k + 1; v.runs.forEach(function (r) { r.vehicle = v.idx; }); });
    return vs;
  }

  /* ---------- 3) ปรับเวลา: SHIFT / SHIFTNEXT / ARR / DEP / PLATFORM ---------- */
  function post(model, sched) {
    var es = list(model, ['SHIFT', 'SHIFTNEXT', 'ARR', 'DEP', 'PLATFORM']);
    if (!es.length || !sched) return;
    es.forEach(function (e) {
      var v = null, i = -1;
      sched.vehicles.forEach(function (x) { x.runs.forEach(function (r, k) { if (r.ref === e.args[0]) { v = x; i = k; } }); });
      if (!v) { msg(model, e, 'ไม่พบเที่ยว ' + e.args[0] + ' ในตารางนี้ จึงไม่ได้ใช้'); return; }
      var r = v.runs[i];
      if (e.op === 'SHIFT' || e.op === 'SHIFTNEXT') {
        var d = delta(e.args[1]);
        if (!d || d.rel == null) { msg(model, e, 'ต้องระบุเวลาเช่น +0:30 หรือ -1:00'); return; }
        (e.op === 'SHIFT' ? [r] : v.runs.slice(i)).forEach(function (x) { shiftRun(x, d.rel); });
      } else if (e.op === 'PLATFORM') {
        r.platAt = r.platAt || {}; r.platAt[String(e.args[1]).toUpperCase()] = e.args[2];
      } else {
        var st = String(e.args[1] || '').toUpperCase(), k = -1;
        r.stops.forEach(function (s, q) { if (s.st === st && k < 0 && !s.pass) k = q; });
        var t = clock(e.args[2] || '');
        if (k < 0) { msg(model, e, 'เที่ยวนี้ไม่ได้จอดที่ ' + st); return; }
        if (isNaN(t)) { msg(model, e, 'เวลาไม่ถูกต้อง (hh:mm:ss)'); return; }
        var s = r.stops[k];
        if (e.op === 'ARR') {
          if (s.arr == null) { msg(model, e, st + ' เป็นต้นทาง ไม่มีเวลาถึง (ใช้ DEP หรือ SHIFT)'); return; }
          shiftRun(r, t - s.arr, k);
        } else {
          if (s.dep == null) { msg(model, e, st + ' เป็นปลายทาง ไม่มีเวลาออก'); return; }
          if (s.arr != null && t < s.arr) { msg(model, e, 'เวลาออกต้องไม่ก่อนเวลาถึง ' + T.fmt(s.arr)); return; }
          var dd = t - s.dep; s.dep = t; if (k === 0) r.dep = t;
          if (k + 1 < r.stops.length) shiftRun(r, dd, k + 1);
        }
      }
      tag(r, e);
    });
    sched.vehicles.forEach(function (v) { if (v.runs.length) { v.firstOut = v.runs[0].dep; v.lastIn = v.runs[v.runs.length - 1].arr; } });
    sched.allRuns.sort(function (a, b) { return a.dep - b.dep; });
  }

  /* ---------- ตรวจรถวิ่งต่อกันได้จริง (หลังแก้เวลา/เชื่อมเส้นเอง) ---------- */
  function check(model, sched) {
    var out = [], dp = model.depot && model.depot.code;
    if (!sched) return out;
    sched.vehicles.forEach(function (v) {
      // ตรวจเฉพาะเที่ยวบริการที่ต่อกันตรง ๆ (มีเที่ยว depot คั่น = รถเข้า depot แล้วออกใหม่ ระบบจัดเวลาให้เอง)
      for (var i = 0; i + 1 < v.runs.length; i++) {
        var a = v.runs[i], b = v.runs[i + 1], name = 'Train ' + (10 + v.idx);
        if (a.type !== 'SERVICE' || b.type !== 'SERVICE') continue;
        if (a.dest !== b.origin && a.dest !== dp && b.origin !== dp) {
          out.push({ severity: 'error', kind: 'VEHICLE', time: b.dep, station: b.origin, dir: b.dir, trainId: b.trainId,
            msg: name + ': เที่ยว ' + a.trainId + ' จบที่ ' + a.dest + ' แต่เที่ยวถัดไป ' + b.trainId + ' ออกจาก ' + b.origin + ' -> คลิกเส้นแล้วเลือก "เชื่อมกับเส้นอื่น" หรือ "ตัดเชื่อม"' });
        } else if (b.dep < a.arr - 0.5) {
          out.push({ severity: 'error', kind: 'VEHICLE', time: b.dep, station: b.origin, dir: b.dir, trainId: b.trainId,
            msg: name + ': เที่ยว ' + b.trainId + ' ออก ' + T.fmt(b.dep) + ' ก่อนรถถึงจากเที่ยว ' + a.trainId + ' (' + T.fmt(a.arr) + ') -> เลื่อนเวลาเที่ยวนี้ หรือตัดเชื่อมให้ใช้รถคันอื่น' });
        }
      }
    });
    return out;
  }

  /* ---------- Export ไป FALKO จริง: EDIT ที่เขียนเป็นกลยุทธ์ M ได้ ----------
   * SHIFT -> "M ]v,k[ ±hh:mm:ss", SHIFTNEXT -> "M ]v,k,-1[ ..." (เที่ยว k ถึงเที่ยวสุดท้าย), PLATFORM -> "M v,k,ST PLAT"
   * ARR/DEP และการตัด/เชื่อม/คัดลอก/ลบ ยังไม่มีกลยุทธ์ที่ตรงกันแน่นอน -> คืนใน webOnly (เขียนลง README)
   * ถ้ามีการตัด/เชื่อม/คัดลอก/ลบ เลขรถ/เลขเที่ยวของเว็ปจะต่างจากที่ FALKO จัดเอง จึงไม่เขียนกลยุทธ์เลขเที่ยวให้ (กันเลื่อนผิดเที่ยว) */
  function hms(sec) { var a = Math.abs(sec); return (sec < 0 ? '-' : '+') + T.pad(Math.floor(a / 3600)) + ':' + T.pad(Math.floor(a % 3600 / 60)) + ':' + T.pad(a % 60); }
  function toFalko(model, sched) {
    var out = { strategies: [], webOnly: [] }, es = model.edits || [];
    if (!es.length || !sched) return out;
    var structural = es.some(function (e) { return ['DELETE', 'COPY', 'CUT', 'FROMDEPOT', 'LINK', 'TODEPOT'].indexOf(e.op) >= 0; });
    var FR = FALKO.core.strategy && FALKO.core.strategy.falkoRuns;
    function vk(ref) {
      var o = null;
      sched.vehicles.forEach(function (v) { var L = FR(v); for (var k = 1; k < L.length; k++) if (L[k].ref === ref && !o) o = (10 + v.idx) + ',' + k; });
      return o;
    }
    es.forEach(function (e) {
      var a = vk(e.args[0]), d = e.op === 'SHIFT' || e.op === 'SHIFTNEXT' ? delta(e.args[1]) : null;
      if (structural || !a || !FR || ['ARR', 'DEP'].indexOf(e.op) >= 0 || (d && d.rel == null)) { out.webOnly.push('EDIT ' + e.text); return; }
      if (e.op === 'SHIFT') out.strategies.push('M ]' + a + '[ ' + hms(d.rel));
      else if (e.op === 'SHIFTNEXT') out.strategies.push('M ]' + a + ',-1[ ' + hms(d.rel));
      else if (e.op === 'PLATFORM') {
        var st = String(e.args[1]).toUpperCase(), full = FALKO.data.stationByCode(st);
        out.strategies.push('M ' + a + ',' + (full && full.falko ? String(full.falko.EB).replace(/_(EB|WB)$/, '') : st) + ' ' + e.args[2]);
      }
    });
    return out;
  }

  return { pre: pre, chains: chains, post: post, check: check, assignRefs: assignRefs, delta: delta, toFalko: toFalko };
})();
