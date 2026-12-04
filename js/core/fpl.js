/*
 * core/fpl.js
 * ------------------------------------------------------------
 * แปลงไปมาระหว่าง "โค้ดแผน" กับไฟล์ตารางเชิงสัญลักษณ์ของ FALKO (.FPL, "V 2")
 *
 * รูปแบบ .FPL ที่ถอดได้จากไฟล์จริง (ดู docs/FALKO_FILE_FORMATS.md):
 *   V 2
 *   f <ชื่อTrip> <LineSet> 0 -1 1 0 0 <จำนวนslot> {<เริ่ม> 1 <headway วินาที> <สิ้นสุด>}xN <ตำแหน่งGUI>
 *   h <Line> <จำนวนสถานี> {<ชานชาลา> <dwell,min,plan,max,0,0>|$}xN
 *   F <FZ> <ชนิดรถ> <จำนวนรถ> 1 <ช่วงเลขรถ> 1 DP1 1 DP1 1 DP1 <ตำแหน่งGUI>
 *   u <U> 1 <FZ> <จำนวนtrip> <ชื่อtrip...> <ตำแหน่งGUI>
 *   c SARL 1 <ตำแหน่งGUI>
 *
 * ข้อจำกัด: .FPL ไม่ได้บอกตรง ๆ ว่า LineSet M? ใช้ Line L? คู่ไหน
 * (ข้อมูลนั้นอยู่ใน .PFD) ตอน import จึงจับคู่ h-line ตามลำดับ f-line
 * และใส่คอมเมนต์เตือนให้ตรวจ
 */
FALKO.core.fpl = (function () {
  var T = FALKO.core.time;

  function fmtClock(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
    return T.pad(h) + ':' + T.pad(m) + (s ? ':' + T.pad(s) : '');
  }
  /* dwell,min,plan,max,0,0 : ไฟล์จริง สถานีทั่วไป 30,25,30,45 ; ต้น/ปลายทาง 180,120,180,300 */
  function dwellTuple(d, term) {
    return term ? [d, Math.round(d * 2 / 3), d, Math.round(d * 5 / 3), 0, 0].join(',') : [d, Math.max(d - 5, 0), d, Math.round(d * 1.5), 0, 0].join(',');
  }

  /* ตัวเลขท้ายบรรทัด = ตำแหน่งแนวตั้งในกราฟเชิงสัญลักษณ์ของ FALKO (0..1, มาก = อยู่บน)
   * วางเท่ากันจากบนลงล่างตามลำดับ เหมือนหน้า Track Topology + Timetable ของเว็ป (ไฟล์จริง: M0 .78, M1 .46, M3 .19) */
  function yPos(k, n) { return (1 - (k + 1) / (n + 1)).toFixed(6); }

  /* model -> ข้อความ .FPL */
  /* opts.vehicles = จำนวนรถที่แผนต้องใช้จริง (จาก Vehicle Scheduling) ; บรรทัด F ใช้ max(FLEET, ค่านี้)
   * ถ้าน้อยกว่าที่ต้องใช้ FALKO จะขึ้น "Vehicle scheduler has not found a solution" */
  function exportFpl(model, opts) {
    var out = ['V 2'], nT = model.trips.length;
    model.trips.forEach(function (t, i) {
      // ช่องที่ 6 = active (1) / ไม่ active (0) ; M<i> ต้องมีนิยามใน .PFD (falkoNet)
      var parts = ['f', t.name, 'M' + i, '0 -1 ' + (t.active === false ? 0 : 1) + ' 0 0', t.slots.length];
      // แต่ละ slot: <เริ่ม> <จำนวน headway> <headway...> <สิ้นสุด>
      t.slots.forEach(function (s) {
        var hws = s.headways && s.headways.length ? s.headways : [s.headway];
        parts.push(fmtClock(s.start), hws.length); hws.forEach(function (h) { parts.push(h); }); parts.push(fmtClock(s.end));
      });
      parts.push(yPos(i, nT));
      out.push(parts.join(' '));
    });
    var E = FALKO.core.expand, LN = E.lineNames(model);
    model.trips.forEach(function (t, i) {
      ['EB', 'WB'].forEach(function (dir) {
        if (!LN[i][dir]) return;   // Trip ทิศเดียว: ไม่มี Line ของอีกทิศ
        // ทุกสถานีในช่วงของ Line (สถานีที่วิ่งผ่าน = "$") ชื่อชานชาลาจริงตามเส้นทาง (รวม LINEDEF VIA) เรียงตามตัวอักษร เหมือนไฟล์จริง
        var p = E.path(t.line, dir, model), TP = FALKO.core.topology;
        var names = p.map(function (x, j) {
          var st = FALKO.data.stationByCode(x.st);
          var term = j === 0 || j === p.length - 1;
          var pl = TP && FALKO.data.topology ? TP.stationPlatform(model, t.line, dir, x.st, x.pass) : null;
          return { name: pl || st.falko[dir], pass: x.pass, d: E.dwellOf(t, dir, x.st, term), term: term };
        }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        out.push(['h', LN[i][dir], names.length].concat(names.map(function (n) { return n.name + ' ' + (n.pass ? '$' : dwellTuple(n.d, n.term)); })).join(' '));
      });
    });
    var fleet = Math.max(model.fleet || 0, (opts && opts.vehicles) || 0) || 9;
    out.push('F FZ1 ' + model.trainType + ' ' + fleet + ' 1 11-' + (10 + fleet) + ' 1 ' + model.depot.code + ' 1 ' + model.depot.code + ' 1 ' + model.depot.code + ' 0.500000');
    out.push('u U1 1 FZ1 ' + model.trips.length + ' ' + model.trips.map(function (t) { return t.name; }).join(' ') + ' 0.500000');
    out.push('c SARL 1 0.500000');
    return out.join('\n') + '\n';
  }

  function stationFromFalko(name) {
    var hit = null;
    FALKO.data.stations.forEach(function (s) { if (s.falko.EB === name || s.falko.WB === name) hit = s.code; });
    if (!hit) { var m = /^([A-Z]+)_/.exec(name); if (m && FALKO.data.stationByCode(m[1])) hit = m[1]; }
    return hit;
  }

  /* ข้อความ .FPL -> โค้ดแผน (string) */
  /* .PFD -> { M0: { lines: ['L2','L3'], turn: 30 | null, offset: sec | null } }
   *   "M M0 L2+L3 1 0 1 30 2 L2 L3 y"   ไป-กลับต่อกันแบบ FALKO คำนวณเอง: เวลากลับหัว 30 วินาที
   *   "M M0 L2;L3 1 1602 1 0 2 L2 L3 y" เที่ยวกลับออกหลังเที่ยวไป OFFSET 1602 วินาที */
  function parsePfdSets(pfd) {
    var out = {};
    String(pfd || '').split(/\r?\n/).forEach(function (ln) {
      var tk = ln.trim().split(/\s+/);
      if (tk[0] !== 'M' || !tk[2]) return;
      var serial = tk[2].indexOf('+') >= 0, ls = tk[2].split(/[+;]/);
      out[tk[1]] = { lines: ls, turn: serial ? +tk[6] : null, offset: serial ? null : +tk[4] };
    });
    return out;
  }

  /* opts: { pfd: ข้อความ .PFD, par: ข้อความ .par } (ไม่บังคับ) ช่วยให้ได้ Line/เวลากลับหัว/กลยุทธ์ตรงแผนจริง */
  function importFpl(text, planName, opts) {
    opts = opts || {};
    var sets = opts.pfd ? parsePfdSets(opts.pfd) : null;
    var lines = String(text).split(/\r?\n/);
    var trips = [], hs = [], fleet = null, ttype = null;
    lines.forEach(function (ln) {
      var tk = ln.trim().split(/\s+/);
      if (tk[0] === 'f') {
        var n = parseInt(tk[8], 10), slots = [], b = 9;
        for (var i = 0; i < n; i++) {
          var k = parseInt(tk[b + 1], 10) || 1;   // จำนวน headway ใน slot นี้
          slots.push({ start: tk[b], hws: tk.slice(b + 2, b + 2 + k).map(Number), end: tk[b + 2 + k] });
          b += 3 + k;
        }
        trips.push({ name: tk[1], set: tk[2], slots: slots });
      } else if (tk[0] === 'h') {
        var cnt = parseInt(tk[2], 10), st = [];
        for (var j = 0; j < cnt; j++) st.push({ name: tk[3 + j * 2], val: tk[4 + j * 2] });
        hs.push({ line: tk[1], stations: st });
      } else if (tk[0] === 'F') {
        ttype = tk[2]; fleet = (fleet || 0) + parseInt(tk[3], 10);
      }
    });
    function clk(v) {
      // FALKO เขียน "24" หรือ "10" เป็นชั่วโมงเต็มได้
      if (/^\d+$/.test(v)) return T.pad(+v) + ':00';
      return v.split(':').map(function (x) { return T.pad(+x); }).join(':');
    }
    function mmss(sec) { return Math.floor(sec / 60) + ':' + T.pad(sec % 60); }

    var out = ['# นำเข้าจากไฟล์ FALKO .FPL', 'PLAN ' + (planName || 'IMPORTED')];
    if (ttype && FALKO.data.trainTypes[ttype]) out.push('TRAINTYPE ' + ttype);
    else if (ttype) out.push('# ชนิดรถในไฟล์ = ' + ttype + ' (ไม่มีใน data/trainTypes.js จึงใช้ค่าเริ่มต้น)');
    if (fleet) out.push('FLEET ' + fleet);
    out.push('DEPOT DP1 CAPACITY 100', 'RUNLEVEL 1', 'MINHEADWAY 2:00', 'MINTURN 1:00', '');
    if (sets) out.push('# Line และเวลากลับหัวของแต่ละ Trip อ่านจาก Set (M) ในไฟล์ .PFD');
    else {
      out.push('# หมายเหตุ: ไม่ได้เลือกไฟล์ .PFD มาด้วย จึงจับคู่ Trip กับ Line (h) ตามลำดับ และใช้เวลากลับหัว MINTURN ทุก Trip');
      out.push('# (เปิดใหม่โดยเลือก .FPL + .PFD + .par พร้อมกัน จะได้ Line / TURN / กลยุทธ์ตรงแผนจริง)');
    }
    var pairs = [], hByName = {};
    hs.forEach(function (h) { hByName[h.line] = h; });
    for (var k = 0; k + 1 < hs.length; k += 2) pairs.push([hs[k], hs[k + 1]]);
    if (hs.length % 2 === 1) pairs.push([hs[hs.length - 1]]);

    trips.forEach(function (t, i) {
      var S = sets && sets[t.set];
      var pair = S ? S.lines.map(function (n) { return hByName[n]; }).filter(Boolean) : (pairs[i] || []);
      var isExpress = pair.length && pair[0].stations.every(function (s) { return /EXPRESS/.test(s.name); });
      out.push('', '# f ' + t.name + ' ' + t.set + (pair.length ? '  ->  h ' + pair.map(function (p) { return p.line; }).join(', ') : ''));
      out.push('TRIP ' + t.name + ' LINE ' + (isExpress ? 'EXPRESS' : 'CITY'));
      t.slots.forEach(function (s) { out.push('  SLOT ' + clk(s.start) + ' ' + clk(s.end) + ' EVERY ' + s.hws.map(mmss).join(' ')); });
      pair.forEach(function (h, k) {
        var dir = pair.length === 2 ? (k === 0 ? 'EB' : 'WB') : '';
        // เวลาจอดรายสถานีตาม h ทุกสถานี (เดิมเก็บแค่ค่าที่พบบ่อย ทำให้ LKB 240 EB / RPR 240 WB หาย -> เวลาวิ่งเพี้ยน conflict เยอะ)
        var common = {}, mid = [];
        h.stations.forEach(function (s) {
          if (s.val === '$') return;
          var code = stationFromFalko(s.name);
          var d = parseInt(s.val.split(',')[0], 10);
          if (!code || isNaN(d)) return;
          if (code === 'PTH' || code === 'SVB') out.push('  DWELL ' + code + ' ' + d);
          else { common[d] = (common[d] || 0) + 1; mid.push([code, d]); }
        });
        var best = Object.keys(common).sort(function (a, b) { return common[b] - common[a]; })[0];
        if (best) out.push('  DWELL ALL ' + best + (dir ? ' ' + dir : ''));
        mid.forEach(function (x) { if (String(x[1]) !== best) out.push('  DWELL ' + x[0] + ' ' + x[1] + (dir ? ' ' + dir : '')); });
      });
      if (S && S.turn != null && !isNaN(S.turn)) out.push('  TURN ' + mmss(S.turn) + '                 # .PFD: M ' + t.set + ' ' + S.lines.join('+') + ' ... ' + S.turn);
      if (S && S.offset != null && !isNaN(S.offset)) out.push('  OFFSET ' + mmss(S.offset));
      out.push('END');
    });
    // กลยุทธ์ที่นักวางแผนใส่เอง (เลื่อนเที่ยว/ชานชาลารายเที่ยว) จาก .par
    var strat = opts.par && FALKO.core.strategy ? FALKO.core.strategy.fromPar(opts.par) : [];
    if (strat.length) {
      out.push('', '# ---- กลยุทธ์ M จาก .par (' + strat.length + ' ข้อ) = นักวางแผนเลื่อนเที่ยวเองเพื่อแก้ conflict ; ลบออก = ตารางดิบ ----');
      strat.forEach(function (s) { out.push('STRATEGY ' + s); });
    }
    // ลบ DWELL ปลายทางที่ซ้ำ (มีทั้งใน h ฝั่ง EB และ WB)
    var seen = {}, cleaned = [];
    out.forEach(function (l) {
      if (/^TRIP /.test(l)) seen = {};
      if (/^  DWELL (PTH|SVB) \d+$/.test(l)) { var key = l.split(' ')[3]; if (seen[key]) return; seen[key] = 1; }
      cleaned.push(l);
    });
    return cleaned.join('\n') + '\n';
  }

  return { exportFpl: exportFpl, importFpl: importFpl, parsePfdSets: parsePfdSets, yPos: yPos };
})();
