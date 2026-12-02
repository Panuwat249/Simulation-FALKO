/*
 * core/codeGen.js
 * ------------------------------------------------------------
 * สร้าง "ข้อความโค้ดแผน" จาก object (ทิศกลับของ parser)
 * ใช้เมื่อผู้ใช้แก้ค่าในหน้าต่าง Input: Trip / หน้า ตัวช่วยปรับความถี่
 * แล้วต้องเขียนบล็อก TRIP ใหม่ลงในโค้ด (ส่วนอื่นของโค้ดและคอมเมนต์ไม่ถูกแตะ)
 *
 * รวมตัวแปลงช่อง Slot แบบ FALKO ("7-9:30 600 300" หรือ "8:10 5:20") ไป-กลับ
 */
FALKO.core.codeGen = (function () {
  var T = FALKO.core.time;

  function clk(sec) {
    sec = Math.round(sec);
    var s = sec % 60;
    return T.pad(Math.floor(sec / 3600)) + ':' + T.pad(Math.floor((sec % 3600) / 60)) + (s ? ':' + T.pad(s) : '');
  }
  function dur(sec) { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + T.pad(sec % 60); }

  /* trip object -> บล็อก TRIP ... END */
  function tripBlock(trip) {
    var head = 'TRIP ' + trip.name + ' LINE ' + (trip.line || 'CITY') + (trip.dir && trip.dir !== 'BOTH' ? ' DIR ' + trip.dir : '');
    var out = [head];
    if (trip.active === false) out.push('  ACTIVE NO');
    (trip.slots || []).slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (s) {
      var hws = s.headways && s.headways.length ? s.headways : [s.headway];
      out.push('  SLOT ' + clk(s.start) + ' ' + clk(s.end) + ' EVERY ' + hws.map(dur).join(' '));
    });
    if (trip.departs && trip.departs.length) out.push('  DEPART ' + trip.departs.slice().sort(function (a, b) { return a - b; }).map(clk).join(' '));
    var d = trip.dwell || { EB: {}, WB: {}, ANY: {} };
    if (d.ANY.ALL != null) out.push('  DWELL ALL ' + d.ANY.ALL);
    ['EB', 'WB'].forEach(function (dir) { if (d[dir].ALL != null) out.push('  DWELL ALL ' + d[dir].ALL + ' ' + dir); });
    Object.keys(d.ANY).forEach(function (st) { if (st !== 'ALL') out.push('  DWELL ' + st + ' ' + d.ANY[st]); });
    ['EB', 'WB'].forEach(function (dir) { Object.keys(d[dir]).forEach(function (st) { if (st !== 'ALL') out.push('  DWELL ' + st + ' ' + d[dir][st] + ' ' + dir); }); });
    if (trip.offset != null) out.push('  OFFSET ' + dur(trip.offset));
    if (trip.turn != null) out.push('  TURN ' + dur(trip.turn));
    if (trip.gap) out.push('  GAP ' + dur(trip.gap));
    out.push('END');
    return out.join('\n');
  }

  /* slot -> ข้อความแบบช่อง Slot ของ FALKO "7-9:30 600" */
  function falkoSlot(s) {
    var hws = s.headways && s.headways.length ? s.headways : [s.headway];
    return T.fmtFalkoClock(s.start) + '-' + T.fmtFalkoClock(s.end) + ' ' + hws.join(' ');
  }

  /*
   * ข้อความช่อง Slot ของ FALKO -> { slot } | { departs } | { error }
   *   "7-9:30 600 300"   ช่วงเวลา + headway (วินาที) วนซ้ำ
   *   "8:10 5:20 7:40:30" รายการเที่ยวเดี่ยว
   */
  function parseFalkoSlot(str) {
    str = String(str || '').trim();
    if (!str) return { empty: true };
    var parts = str.split(/\s+/);
    var m = /^([\d:]+)-([\d:]+)$/.exec(parts[0]);
    if (m) {
      var s = T.parseFalkoClock(m[1]), e = T.parseFalkoClock(m[2]);
      var hws = parts.slice(1).map(function (x) { return /^\d+$/.test(x) ? +x : T.parseDuration(x); });
      if (isNaN(s) || isNaN(e)) return { error: 'เวลาไม่ถูกต้อง ใช้รูปแบบ 7-9:30 600' };
      if (e < s) return { error: 'เวลาสิ้นสุดน้อยกว่าเวลาเริ่ม' };
      if (!hws.length) return { error: 'ต้องมี headway (วินาที) ต่อท้าย เช่น 7-9 540' };
      if (hws.some(function (h) { return isNaN(h) || h < 60; })) return { error: 'headway ต้องเป็นวินาที ตั้งแต่ 60 ขึ้นไป' };
      return { slot: { start: s, end: e, headway: hws[0], headways: hws } };
    }
    var deps = parts.map(T.parseFalkoClock);
    if (deps.some(isNaN)) return { error: 'อ่านไม่ได้ ใช้ "7-9:30 600" (ช่วงเวลา + headway วินาที) หรือ "8:10 5:20" (เวลาเที่ยวเดี่ยว)' };
    return { departs: deps };
  }

  /* คำอธิบายภาษาคน ของ slot หนึ่งช่อง */
  function describeSlot(s) {
    var hws = s.headways && s.headways.length ? s.headways : [s.headway];
    var n = 0;
    for (var t = s.start, k = 0; t <= s.end + 0.5; t += hws[k % hws.length], k++) n++;
    return clk(s.start) + ' ถึง ' + clk(s.end) + ' ทุก ' + hws.map(dur).join(' / ') + ' นาที (' + n + ' เที่ยวต่อทิศ)';
  }

  /* บรรทัด LINEDEF: stops เรียงทิศ EB ; via = { EB:[node..]|null, WB:[node..]|null } (เส้นทางที่ลากบนราง) */
  function lineDefLine(name, nodeType, stops, color, via) {
    via = via || {};
    return 'LINEDEF ' + name + ' ' + String(nodeType).toUpperCase() + ' ' + stops.join(' ') + (color ? ' COLOR ' + color : '') +
      (via.EB && via.EB.length > 1 ? ' VIA ' + via.EB.join(' ') : '') + (via.WB && via.WB.length > 1 ? ' VIAWB ' + via.WB.join(' ') : '');
  }

  return { tripBlock: tripBlock, lineDefLine: lineDefLine, falkoSlot: falkoSlot, parseFalkoSlot: parseFalkoSlot, describeSlot: describeSlot, clk: clk, dur: dur };
})();
