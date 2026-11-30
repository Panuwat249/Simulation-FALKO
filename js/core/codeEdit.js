/*
 * core/codeEdit.js
 * ------------------------------------------------------------
 * แก้ "ข้อความโค้ดแผน" แบบอัตโนมัติ (ใช้โดยตัวช่วยปรับความถี่)
 * ทำงานกับข้อความล้วน ไม่แตะ DOM จึงทดสอบได้ใน tests/core-test.html
 */
FALKO.core.codeEdit = (function () {
  var T = FALKO.core.time, P = FALKO.core.parser;

  function clk(sec) {
    var s = Math.round(sec % 60);
    return T.pad(Math.floor(sec / 3600)) + ':' + T.pad(Math.floor((sec % 3600) / 60)) + (s ? ':' + T.pad(s) : '');
  }
  function dur(sec) { return Math.floor(sec / 60) + ':' + T.pad(Math.round(sec % 60)); }
  function slotLine(s, comment) { return '  SLOT ' + clk(s.start) + ' ' + clk(s.end) + ' EVERY ' + dur(s.headway) + (comment ? '     # ' + comment : ''); }

  /* หาบรรทัดเริ่ม/จบของบล็อก TRIP <name> (index 0-based) */
  function findTrip(lines, name) {
    var start = -1;
    for (var i = 0; i < lines.length; i++) {
      var tk = P.tokenize(lines[i]);
      if (!tk.length) continue;
      var c = tk[0].toUpperCase();
      if (start < 0 && c === 'TRIP' && tk[1] === name) start = i;
      else if (start >= 0 && c === 'END') return { start: start, end: i };
    }
    return null;
  }

  /*
   * ตั้งความถี่ใหม่ในช่วง [from, to] ของ TRIP name
   * - SLOT เดิมที่ทับช่วงนี้จะถูกตัดออกให้เหลือเฉพาะส่วนก่อน/หลัง
   * - แทรก SLOT ใหม่ตามลำดับเวลา
   * คืน { text, changes:[ข้อความอธิบาย] } หรือ { error }
   */
  function setFrequency(text, name, from, to, headway) {
    var lines = text.split(/\r?\n/);
    if (!findTrip(lines, name)) return { error: 'ไม่พบ TRIP ' + name + ' ในโค้ด' };
    var changes = [];
    // 1) ตัดช่วงเวลานี้ออกจาก TRIP อื่นทุกตัว (กันเที่ยวซ้อน เช่น TRIP peak ที่ทับช่วงเดียวกัน)
    var others = [];
    lines.forEach(function (l) { var tk = P.tokenize(l); if (tk.length && tk[0].toUpperCase() === 'TRIP' && tk[1] && tk[1] !== name) others.push(tk[1]); });
    others.forEach(function (o) {
      var r = rewriteTrip(lines, o, from, to, null, changes);
      if (r) lines = r;
    });
    // 2) ตั้งความถี่ใหม่ใน TRIP เป้าหมาย
    lines = rewriteTrip(lines, name, from, to, headway, changes);
    return { text: lines.join('\n'), changes: changes };
  }

  /* เขียนบล็อก TRIP ใหม่: ตัด SLOT ที่ทับ [from,to] และ (ถ้ามี headway) แทรก SLOT ใหม่ */
  function rewriteTrip(lines, name, from, to, headway, changes) {
    var blk = findTrip(lines, name);
    if (!blk) return null;
    var slots = [], other = [];
    for (var i = blk.start + 1; i < blk.end; i++) {
      var tk = P.tokenize(lines[i]);
      if (tk.length && tk[0].toUpperCase() === 'SLOT') {
        var a = tk.slice(1).filter(function (x) { return x.toUpperCase() !== 'EVERY'; });
        slots.push({ start: T.parseClock(a[0]), end: T.parseClock(a[1]), headway: T.parseDuration(a[2]), raw: lines[i] });
      } else other.push(lines[i]);
    }
    var lastNew = headway ? from + Math.floor((to - from) / headway) * headway : to;
    var out = [], touched = false;
    slots.forEach(function (s) {
      if (s.end < from || s.start > to) { out.push({ s: s, raw: s.raw }); return; }
      touched = true;
      changes.push('TRIP ' + name + ' ตัด/แก้ SLOT เดิม: ' + s.raw.trim());
      if (s.start < from) {
        var before = { start: s.start, end: from - 1, headway: s.headway };
        out.push({ s: before, raw: slotLine(before) });
      }
      if (s.end > to) {
        var st = lastNew + s.headway;
        if (st <= s.end) { var after = { start: st, end: s.end, headway: s.headway }; out.push({ s: after, raw: slotLine(after) }); }
      }
    });
    if (!headway && !touched) return lines;
    if (headway) {
      var neu = { start: from, end: to, headway: headway };
      out.push({ s: neu, raw: slotLine(neu, 'ปรับความถี่') });
      changes.push('TRIP ' + name + ' เพิ่ม: ' + slotLine(neu).trim());
    }
    out.sort(function (a, b) { return a.s.start - b.s.start; });
    var block = [lines[blk.start]].concat(out.map(function (o) { return o.raw; }), other, [lines[blk.end]]);
    return lines.slice(0, blk.start).concat(block, lines.slice(blk.end + 1));
  }

  /* ตั้งค่าคำสั่งระดับแผน (FLEET, RUNLEVEL, ...) ถ้ามีอยู่แล้วแก้ ถ้าไม่มีแทรกหลัง PLAN */
  function setTopLevel(text, cmd, value) {
    var lines = text.split(/\r?\n/), done = false, planAt = -1, inTrip = false;
    for (var i = 0; i < lines.length; i++) {
      var tk = P.tokenize(lines[i]); if (!tk.length) continue;
      var c = tk[0].toUpperCase();
      if (c === 'TRIP') inTrip = true; else if (c === 'END') inTrip = false;
      if (!inTrip && c === 'PLAN') planAt = i;
      if (!inTrip && c === cmd.toUpperCase()) { lines[i] = cmd.toUpperCase() + ' ' + value; done = true; }
    }
    if (!done) lines.splice(planAt + 1, 0, cmd.toUpperCase() + ' ' + value);
    return lines.join('\n');
  }

  /* แทนบล็อก TRIP name ด้วยข้อความใหม่ (ถ้าไม่มี TRIP นี้ ต่อท้ายไฟล์ก่อนบรรทัด DELAY) */
  function replaceTrip(text, name, blockText) {
    var lines = text.split(/\r?\n/);
    var blk = name ? findTrip(lines, name) : null;
    if (blk) return lines.slice(0, blk.start).concat(blockText.split('\n'), lines.slice(blk.end + 1)).join('\n');
    // ต่อท้าย: วางก่อน DELAY บรรทัดแรก (ถ้ามี) เพื่อให้ไฟล์อ่านง่าย
    var at = lines.length;
    for (var i = 0; i < lines.length; i++) { var tk = P.tokenize(lines[i]); if (tk.length && tk[0].toUpperCase() === 'DELAY') { at = i; break; } }
    while (at > 0 && !lines[at - 1].trim()) at--;
    return lines.slice(0, at).concat([''], blockText.split('\n'), [''], lines.slice(at)).join('\n').replace(/\n{3,}/g, '\n\n');
  }

  function removeTrip(text, name) {
    var lines = text.split(/\r?\n/), blk = findTrip(lines, name);
    if (!blk) return text;
    return lines.slice(0, blk.start).concat(lines.slice(blk.end + 1)).join('\n').replace(/\n{3,}/g, '\n\n');
  }

  /* ลบบรรทัดคำสั่งระดับแผนที่ตรงชื่อ (เช่น ลบ DELAY ทั้งหมด) */
  function removeCommand(text, cmd) {
    var inTrip = false;
    return text.split(/\r?\n/).filter(function (l) {
      var tk = P.tokenize(l); if (!tk.length) return true;
      var c = tk[0].toUpperCase();
      if (c === 'TRIP') inTrip = true; else if (c === 'END') { inTrip = false; return true; }
      return inTrip || c !== cmd.toUpperCase();
    }).join('\n');
  }

  /* เพิ่ม/แทนบรรทัดคำสั่งที่มีชื่อ เช่น "LINEDEF R1 ..." หรือ "TRAINTYPEDEF city_new ..." (วางก่อน TRIP แรก) */
  function upsertNamed(text, cmd, name, lineText, comment) {
    var lines = text.split(/\r?\n/), firstTrip = -1;
    for (var i = 0; i < lines.length; i++) {
      var tk = P.tokenize(lines[i]); if (!tk.length) continue;
      var c = tk[0].toUpperCase();
      if (c === cmd && String(tk[1]).toUpperCase() === name.toUpperCase()) { lines[i] = lineText; return lines.join('\n'); }
      if (c === 'TRIP' && firstTrip < 0) firstTrip = i;
    }
    if (firstTrip < 0) firstTrip = lines.length;
    lines.splice(firstTrip, 0, comment ? '# ' + comment : null, lineText, '');
    return lines.filter(function (l) { return l !== null; }).join('\n');
  }
  function removeNamed(text, cmd, name) {
    return text.split(/\r?\n/).filter(function (l) { var tk = P.tokenize(l); return !(tk[0] && tk[0].toUpperCase() === cmd && String(tk[1]).toUpperCase() === name.toUpperCase()); }).join('\n');
  }
  function upsertLineDef(text, name, lineText) { return upsertNamed(text, 'LINEDEF', name, lineText, 'Line ที่สร้างจากการลากเส้นทางบนราง (Timetable > Insert Line)'); }

  function appendLine(text, line) { return text.replace(/\s*$/, '') + '\n' + line + '\n'; }

  return { setFrequency: setFrequency, setTopLevel: setTopLevel, findTrip: findTrip, replaceTrip: replaceTrip,
           removeTrip: removeTrip, removeCommand: removeCommand, upsertLineDef: upsertLineDef, upsertNamed: upsertNamed, removeNamed: removeNamed, appendLine: appendLine, clk: clk, dur: dur };
})();
