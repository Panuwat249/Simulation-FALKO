/*
 * core/advisor.js  ตัวช่วยหาเวลาเริ่ม (และ OFFSET) ที่ไม่ conflict
 * ------------------------------------------------------------
 *   var r = FALKO.core.advisor.suggestStart(code, tripName, from, to, headway, { step: 30 });
 *   r = { best: { shift, from, to, offset, code, errors, conflicts, vehicles }, base: {...}, tried: n }
 *
 * วิธี: ตั้งความถี่ headway ในช่วง [from, to] ให้ Trip นั้น (codeEdit.setFrequency) แล้ว
 *   1. ลองเลื่อนเวลาเริ่ม (และเวลาสิ้นสุดเท่ากัน) ทีละ step วินาที ครบหนึ่งรอบ headway (ก่อน/หลังเวลาที่ขอ)
 *   2. ถ้ายังไม่มีแบบที่ไม่ conflict ลองปรับ OFFSET (เวลาเที่ยวกลับ WB) ของ Trip นั้น +-10 นาที
 *   เลือกแบบที่ conflict (ระดับ error รวม FLEET ไม่พอ) น้อยที่สุด ถ้าเท่ากันเลือกที่ใกล้เวลาที่ขอที่สุด
 * conflict ที่ตรวจ = ทุกอย่างใน operational.js (MINHEADWAY, แซงกัน, รางจอดปลายทาง, จองเส้นทางชนกันแบบ FALKO)
 */
FALKO.core.advisor = (function () {
  var E = FALKO.core.codeEdit, G = FALKO.core.codeGen, P = FALKO.core.pipeline;

  function score(code) {
    var R = P.generate(code);
    // ไม่นับเที่ยว depot ชิดขบวนบริการ (c.depot): แก้ด้วย STRATEGY ไม่ใช่เวลาเริ่ม
    var conf = R.ops ? R.ops.conflicts.filter(function (c) { return c.severity === 'error' && !c.depot; }) : [];
    var errs = (R.errors || []).length;
    return { R: R, errors: errs, conflicts: conf, n: errs * 1000 + conf.length, vehicles: R.sched ? R.sched.vehicles.length : null };
  }
  function withOffset(code, tripName, offset) {
    var R = P.generate(code), t = R.model && R.model.trips.find(function (x) { return x.name === tripName; });
    if (!t) return code;
    var nt = JSON.parse(JSON.stringify(t)); nt.offset = offset;
    return E.replaceTrip(code, tripName, G.tripBlock(nt));
  }

  function suggestStart(code, tripName, from, to, headway, opts) {
    opts = opts || {};
    var step = opts.step || 30, tried = 0, best = null, base = null;
    function consider(shift, offset) {
      var res = E.setFrequency(code, tripName, from + shift, to + shift, headway);
      if (res.error) return;
      var c = offset != null ? withOffset(res.text, tripName, offset) : res.text;
      var s = score(c); tried++;
      var cand = { shift: shift, from: from + shift, to: to + shift, offset: offset, code: c, errors: s.errors, conflicts: s.conflicts, n: s.n, vehicles: s.vehicles,
                   effOffset: (s.R.model && (s.R.model.trips.find(function (x) { return x.name === tripName; }) || {}).effectiveOffset) };
      if (shift === 0 && offset == null) base = cand;
      if (!best || cand.n < best.n || (cand.n === best.n && (Math.abs(cand.shift) + (cand.offset != null ? 1 : 0)) < (Math.abs(best.shift) + (best.offset != null ? 1 : 0)))) best = cand;
    }
    // 1) เลื่อนเวลาเริ่ม 0, +step, -step, +2step ... ภายในหนึ่ง headway
    consider(0, null);
    for (var k = 1; k * step < headway && !(best && best.n === 0); k++) { consider(k * step, null); if (best.n === 0) break; consider(-k * step, null); }
    // 2) ปรับ OFFSET (เวลาเที่ยวกลับ) ของแบบที่ดีที่สุด
    if (best && best.n > 0 && best.effOffset != null) {
      var b0 = best, eff = Math.round(b0.effOffset);
      for (var d = step; d <= 600 && best.n > 0; d += step) {
        [eff + d, eff - d].forEach(function (off) {
          if (best.n === 0 || off < 60) return;
          var res = E.setFrequency(code, tripName, b0.from, b0.to, headway); if (res.error) return;
          var c = withOffset(res.text, tripName, off), s = score(c); tried++;
          if (s.n < best.n) best = { shift: b0.shift, from: b0.from, to: b0.to, offset: off, code: c, errors: s.errors, conflicts: s.conflicts, n: s.n, vehicles: s.vehicles, effOffset: off };
        });
      }
    }
    return { best: best, base: base, tried: tried };
  }

  return { suggestStart: suggestStart, score: score };
})();
