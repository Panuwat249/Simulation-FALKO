/*
 * core/parser.js
 * ------------------------------------------------------------
 * แปลง "โค้ดแผน" (ข้อความ) -> model (object) ที่ขั้นตอนอื่นใช้ต่อ
 * ไวยากรณ์ทั้งหมดอธิบายใน docs/DSL_REFERENCE.md
 *
 * หลักการ: 1 บรรทัด = 1 คำสั่ง, ไม่สนตัวพิมพ์เล็ก/ใหญ่, '#' = คอมเมนต์
 * ถ้าบรรทัดผิด จะบันทึกลง model.errors พร้อมเลขบรรทัด แล้วอ่านบรรทัดต่อไป
 *
 * การเพิ่มคำสั่งใหม่:
 *   1) เพิ่ม case ใน TOP (คำสั่งระดับแผน) หรือ IN_TRIP (คำสั่งในบล็อก TRIP)
 *   2) เพิ่มค่าเริ่มต้นใน newModel()
 *   3) อัปเดต docs/DSL_REFERENCE.md และ js/ui/reference.js (คู่มือในหน้าเว็ป)
 */
FALKO.core.parser = (function () {
  var T = FALKO.core.time;

  function newModel() {
    return {
      plan: 'UNTITLED',
      trainType: FALKO.data.defaultTrainType,
      fleet: null,            // null = ไม่จำกัด (แสดงจำนวนที่ต้องใช้)
      depot: { code: 'DP1', capacity: 100 },
      runLevel: 1,
      runFactor: 1,           // ตัวคูณเวลาวิ่งเพิ่มเติม เช่น 1.05 = เผื่อ 5%
      passBonus: FALKO.data.defaultPassBonus,
      minHeadway: 120,
      maxHeadway: null,
      minTurn: 60,
      idlePullIn: 40 * 60,    // ว่างนานกว่านี้ที่ปลายทาง -> ส่งเข้า depot
      recovery: 0,            // วินาทีที่ลดเวลาจอดได้ต่อสถานีเมื่อรถล่าช้า (การจำลอง)
      pullInOut: 'ALL',       // ALL = สร้างเที่ยวเข้า/ออก depot, NONE = ไม่สร้าง
      lineDefs: {},           // Line ที่ผู้ใช้สร้างเอง (LINEDEF) เพิ่มจาก FALKO.data.lines
      trips: [],
      delays: [],
      errors: [],
      warnings: []
    };
  }

  function newTrip(name, lineNo) {
    return { name: name, line: 'CITY', dir: 'BOTH', slots: [], departs: [], dwell: { EB: {}, WB: {}, ANY: {} },
             offset: null, gap: 0, active: true, srcLine: lineNo };
  }

  /* แยก token และตัดคอมเมนต์ ; รองรับ "07:00-09:00" ให้เป็น 2 token */
  function tokenize(line) {
    var hash = line.indexOf('#');
    if (hash >= 0) line = line.slice(0, hash);
    line = line.trim();
    if (!line) return [];
    var raw = line.split(/\s+/), out = [];
    raw.forEach(function (tk) {
      var m = /^(\d{1,2}:\d{2}(?::\d{2})?)-(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(tk);
      if (m) { out.push(m[1], m[2]); } else out.push(tk);
    });
    return out;
  }

  /* อ่าน option แบบ KEY VALUE ต่อท้าย เช่น "LINE CITY DIR EB" */
  function readOpts(tokens, from) {
    var o = {};
    for (var i = from; i < tokens.length; i += 2) o[tokens[i].toUpperCase()] = tokens[i + 1];
    return o;
  }

  function parse(text) {
    var M = newModel();
    var lines = String(text || '').split(/\r?\n/);
    var trip = null;

    function err(n, msg) { M.errors.push({ line: n, msg: msg }); }
    function dur(n, v, what) {
      var d = T.parseDuration(v);
      if (isNaN(d)) err(n, what + ': อ่านค่า "' + v + '" ไม่ได้ (ใช้ 9:00 = 9 นาที, 540s, 9m)');
      return d;
    }
    function clock(n, v, what) {
      var c = T.parseClock(v);
      if (isNaN(c)) err(n, what + ': เวลา "' + v + '" ไม่ถูกต้อง (ใช้ HH:MM หรือ HH:MM:SS)');
      return c;
    }
    function station(n, code) {
      var up = String(code || '').toUpperCase();
      if (up === 'ALL') return 'ALL';
      if (!FALKO.data.stationByCode(up)) { err(n, 'ไม่รู้จักสถานี "' + code + '" (มี ' + FALKO.data.stations.map(function (s) { return s.code; }).join(', ') + ')'); return null; }
      return up;
    }

    lines.forEach(function (rawLine, idx) {
      var n = idx + 1;
      var tk = tokenize(rawLine);
      if (!tk.length) return;
      var cmd = tk[0].toUpperCase();

      /* ---------- คำสั่งภายในบล็อก TRIP ---------- */
      if (trip) {
        switch (cmd) {
          case 'SLOT': {
            // SLOT <start> <end> EVERY <headway> [<headway2> ...]   (คำว่า EVERY ไม่ใส่ก็ได้)
            // headway หลายค่า = วนซ้ำเป็นรอบ เหมือนช่อง Slot ของ FALKO "7-9:30 600 300"
            var args = tk.slice(1).filter(function (x) { return x.toUpperCase() !== 'EVERY'; });
            if (args.length < 3) { err(n, 'SLOT ต้องมี: เวลาเริ่ม เวลาสิ้นสุด EVERY ความถี่  เช่น SLOT 07:00 09:00 EVERY 9:00'); return; }
            var s = clock(n, args[0], 'SLOT เวลาเริ่ม'), e = clock(n, args[1], 'SLOT เวลาสิ้นสุด');
            var hws = args.slice(2).map(function (x) { return dur(n, x, 'SLOT ความถี่'); });
            if (isNaN(s) || isNaN(e) || hws.some(isNaN)) return;
            if (e < s) { err(n, 'SLOT เวลาสิ้นสุดต้องไม่น้อยกว่าเวลาเริ่ม'); return; }
            if (hws.some(function (h) { return h < 60; })) { err(n, 'SLOT ความถี่ต่ำกว่า 1 นาที น่าจะพิมพ์ผิด (8:55 = 8 นาที 55 วินาที, 535s = 535 วินาที)'); return; }
            trip.slots.push({ start: s, end: e, headway: hws[0], headways: hws, srcLine: n });
            return;
          }
          case 'DEPART': {
            // DEPART <เวลา1> <เวลา2> ...  เที่ยวเดี่ยว (Slot แบบรายการเวลาใน FALKO "8:10 5:20 7:40:30")
            if (tk.length < 2) { err(n, 'DEPART ต้องมีเวลาอย่างน้อย 1 ค่า เช่น DEPART 05:20 08:10'); return; }
            tk.slice(1).forEach(function (x) { var c = clock(n, x, 'DEPART'); if (!isNaN(c)) trip.departs.push(c); });
            return;
          }
          case 'ACTIVE': {
            var av = String(tk[1] || '').toUpperCase();
            if (['YES', 'NO', 'ON', 'OFF'].indexOf(av) < 0) { err(n, 'ACTIVE ต้องเป็น YES หรือ NO'); return; }
            trip.active = av === 'YES' || av === 'ON'; return;
          }
          case 'GAP': {
            var gp = dur(n, tk[1], 'GAP'); if (!isNaN(gp)) trip.gap = gp; return;
          }
          case 'DWELL': {
            // DWELL <station|ALL> <sec> [EB|WB]
            if (tk.length < 3) { err(n, 'DWELL ต้องมี: สถานี(หรือ ALL) เวลา [EB|WB]  เช่น DWELL RKH 45'); return; }
            var st = station(n, tk[1]); var d = dur(n, tk[2], 'DWELL');
            var dir = (tk[3] || 'ANY').toUpperCase();
            if (['EB', 'WB', 'ANY'].indexOf(dir) < 0) { err(n, 'DWELL ทิศต้องเป็น EB หรือ WB'); return; }
            if (st && !isNaN(d)) trip.dwell[dir][st] = d;
            return;
          }
          case 'OFFSET': {
            var o = dur(n, tk[1], 'OFFSET'); if (!isNaN(o)) trip.offset = o; return;
          }
          case 'DIR': {
            var dd = String(tk[1] || '').toUpperCase();
            if (['EB', 'WB', 'BOTH'].indexOf(dd) < 0) { err(n, 'DIR ต้องเป็น EB, WB หรือ BOTH'); return; }
            trip.dir = dd; return;
          }
          case 'LINE': {
            // ตรวจว่ามีสายนี้จริงตอนจบไฟล์ (เพราะ LINEDEF อาจอยู่ทีหลัง)
            trip.line = String(tk[1] || '').toUpperCase(); trip.lineSrc = n; return;
          }
          case 'END':
            if (!trip.slots.length && !trip.departs.length) M.warnings.push({ line: trip.srcLine, msg: 'TRIP ' + trip.name + ' ไม่มี SLOT เลย จึงไม่มีเที่ยวรถ' });
            M.trips.push(trip); trip = null; return;
          case 'TRIP':
            err(n, 'เปิด TRIP ใหม่ก่อนปิด TRIP ' + trip.name + ' (ลืมใส่ END)'); return;
          default:
            err(n, 'คำสั่ง "' + tk[0] + '" ใช้ในบล็อก TRIP ไม่ได้ (ใช้ได้: SLOT, DEPART, DWELL, OFFSET, GAP, ACTIVE, DIR, LINE, END)');
            return;
        }
      }

      /* ---------- คำสั่งระดับแผน ---------- */
      switch (cmd) {
        case 'PLAN': M.plan = tk.slice(1).join('_') || 'UNTITLED'; return;
        case 'TRAINTYPE':
          if (!FALKO.data.trainTypes[tk[1]]) { err(n, 'ไม่รู้จักชนิดรถ "' + tk[1] + '" (มี ' + Object.keys(FALKO.data.trainTypes).join(', ') + ')'); return; }
          M.trainType = tk[1]; return;
        case 'FLEET': {
          var f = parseInt(tk[1], 10);
          if (!(f > 0)) { err(n, 'FLEET ต้องเป็นจำนวนเต็มบวก'); return; }
          M.fleet = f; return;
        }
        case 'DEPOT': {
          var code = String(tk[1] || '').toUpperCase();
          if (!FALKO.data.depots[code]) { err(n, 'ไม่รู้จัก depot "' + tk[1] + '"'); return; }
          var op = readOpts(tk, 2); M.depot = { code: code, capacity: op.CAPACITY ? parseInt(op.CAPACITY, 10) : FALKO.data.depots[code].capacity };
          return;
        }
        case 'RUNLEVEL': {
          var lv = parseInt(tk[1], 10);
          if (!FALKO.data.runTimes[lv]) { err(n, 'RUNLEVEL ต้องเป็น 1, 2, 3 หรือ 4'); return; }
          M.runLevel = lv; return;
        }
        case 'RUNFACTOR': {
          var rf = parseFloat(String(tk[1]).replace('%', ''));
          if (String(tk[1]).indexOf('%') >= 0) rf = 1 + rf / 100;
          if (!(rf > 0.5 && rf < 2)) { err(n, 'RUNFACTOR ควรอยู่ระหว่าง 0.5 - 2 (เช่น 1.05 หรือ 5%)'); return; }
          M.runFactor = rf; return;
        }
        case 'PASSBONUS': { var pb = dur(n, tk[1], 'PASSBONUS'); if (!isNaN(pb)) M.passBonus = pb; return; }
        case 'MINHEADWAY': { var mh = dur(n, tk[1], 'MINHEADWAY'); if (!isNaN(mh)) M.minHeadway = mh; return; }
        case 'MAXHEADWAY': { var xh = dur(n, tk[1], 'MAXHEADWAY'); if (!isNaN(xh)) M.maxHeadway = xh; return; }
        case 'MINTURN': { var mt = dur(n, tk[1], 'MINTURN'); if (!isNaN(mt)) M.minTurn = mt; return; }
        case 'IDLE': { var id = dur(n, tk[1], 'IDLE'); if (!isNaN(id)) M.idlePullIn = id; return; }
        case 'RECOVERY': { var rc = dur(n, tk[1], 'RECOVERY'); if (!isNaN(rc)) M.recovery = rc; return; }
        case 'LINEDEF': {
          // LINEDEF <ชื่อ> <CITY|EXPRESS> <สถานีจอด1> <สถานีจอด2> ...  [COLOR #hex]
          // = Line ที่สร้างจากการลากเส้นทางบนราง (Timetable > Insert Line)
          var nm = String(tk[1] || '').toUpperCase(), typ = String(tk[2] || '').toUpperCase();
          if (!/^[A-Z][A-Z0-9_]*$/.test(nm)) { err(n, 'LINEDEF ต้องมีชื่อ (ตัวอักษรอังกฤษ/ตัวเลข/_) เช่น LINEDEF R1 CITY PTH RPR MAS'); return; }
          if (FALKO.data.lines[nm]) { err(n, 'ชื่อ ' + nm + ' ซ้ำกับสายมาตรฐาน'); return; }
          if (typ !== 'CITY' && typ !== 'EXPRESS') { err(n, 'LINEDEF ชนิดต้องเป็น CITY หรือ EXPRESS'); return; }
          var rest = tk.slice(3), color = null;
          var ci = rest.map(function (x) { return x.toUpperCase(); }).indexOf('COLOR');
          if (ci >= 0) { color = rest[ci + 1]; rest = rest.slice(0, ci); }
          var stops = [], okSt = true;
          rest.forEach(function (c) { var s = station(n, c); if (!s || s === 'ALL') okSt = false; else stops.push(s); });
          if (!okSt) return;
          if (stops.length < 2) { err(n, 'LINEDEF ต้องมีสถานีจอดอย่างน้อย 2 สถานี'); return; }
          var idx = stops.map(FALKO.data.stationIndex);
          if (idx[0] > idx[idx.length - 1]) { stops.reverse(); idx.reverse(); }   // เก็บตามลำดับ EB เสมอ
          for (var q = 1; q < idx.length; q++) if (idx[q] <= idx[q - 1]) { err(n, 'LINEDEF สถานีต้องเรียงตามลำดับเส้นทาง (PTH -> SVB หรือกลับกัน) และไม่ซ้ำ'); return; }
          M.lineDefs[nm] = { name: 'Line ' + nm + ' (' + stops[0] + '-' + stops[stops.length - 1] + ')', stops: stops, nodeType: typ === 'EXPRESS' ? 'express' : 'city', color: color, custom: true, srcLine: n };
          return;
        }
        case 'PULLINOUT': {
          // = Settings/Construction "Generate Pull-Out/Pull-In Trips" (all / none)
          var pv = String(tk[1] || '').toUpperCase();
          if (pv !== 'ALL' && pv !== 'NONE') { err(n, 'PULLINOUT ต้องเป็น ALL หรือ NONE'); return; }
          M.pullInOut = pv; return;
        }
        case 'TRIP': {
          if (!tk[1]) { err(n, 'TRIP ต้องมีชื่อ เช่น TRIP DAY LINE CITY'); return; }
          trip = newTrip(tk[1], n);
          var to = readOpts(tk, 2);
          if (to.LINE) { trip.line = to.LINE.toUpperCase(); trip.lineSrc = n; }
          if (to.DIR) {
            var D = to.DIR.toUpperCase();
            if (['EB', 'WB', 'BOTH'].indexOf(D) < 0) err(n, 'DIR ต้องเป็น EB, WB หรือ BOTH'); else trip.dir = D;
          }
          return;
        }
        case 'DELAY': {
          // DELAY <trainId> <station> <duration>
          // DELAY <EB|WB> <time> <station> <duration>   (เที่ยวแรกที่ออกต้นทาง ณ/หลังเวลานั้น)
          var dl = { srcLine: n };
          var a1 = String(tk[1] || '').toUpperCase();
          if (a1 === 'EB' || a1 === 'WB') {
            if (tk.length < 5) { err(n, 'DELAY แบบทิศ: DELAY EB 07:30 RKH 4:00'); return; }
            dl.dir = a1; dl.after = clock(n, tk[2], 'DELAY'); dl.station = station(n, tk[3]); dl.sec = dur(n, tk[4], 'DELAY');
          } else {
            if (tk.length < 4) { err(n, 'DELAY แบบเลขขบวน: DELAY 100104 RKH 2:00'); return; }
            dl.trainId = tk[1]; dl.station = station(n, tk[2]); dl.sec = dur(n, tk[3], 'DELAY');
          }
          if (dl.station === 'ALL') { err(n, 'DELAY ต้องระบุสถานีเดียว'); return; }
          if (dl.station && !isNaN(dl.sec) && (dl.after === undefined || !isNaN(dl.after))) M.delays.push(dl);
          return;
        }
        case 'SLOT': case 'DWELL': case 'OFFSET': case 'END': case 'DEPART': case 'GAP': case 'ACTIVE': case 'LINE':
          err(n, cmd + ' ต้องอยู่ระหว่าง TRIP ... END'); return;
        default:
          err(n, 'ไม่รู้จักคำสั่ง "' + tk[0] + '" (ดูแท็บ "คู่มือโค้ด")');
      }
    });

    if (trip) { err(trip.srcLine, 'TRIP ' + trip.name + ' ไม่มี END ปิดท้าย'); M.trips.push(trip); }
    if (!M.trips.length && !M.errors.length) M.errors.push({ line: 0, msg: 'ยังไม่มี TRIP เลย อย่างน้อยต้องมี 1 บล็อก TRIP ... END' });

    M.trips.forEach(function (t) {
      if (!FALKO.data.lines[t.line] && !M.lineDefs[t.line]) {
        M.errors.push({ line: t.lineSrc || t.srcLine, msg: 'ไม่รู้จักสาย "' + t.line + '" (มี ' + Object.keys(FALKO.data.lines).concat(Object.keys(M.lineDefs)).join(', ') + ')' });
        t.line = 'CITY';
      }
    });
    var names = {};
    M.trips.forEach(function (t) {
      if (names[t.name]) M.errors.push({ line: t.srcLine, msg: 'ชื่อ TRIP "' + t.name + '" ซ้ำ' });
      names[t.name] = true;
    });
    return M;
  }

  return { parse: parse, tokenize: tokenize, newModel: newModel };
})();
