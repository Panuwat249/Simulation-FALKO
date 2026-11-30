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
  function dwellTuple(d) { return [d, Math.max(d - 5, 0), d, d + 15, 0, 0].join(','); }

  /* model -> ข้อความ .FPL */
  function exportFpl(model) {
    var out = ['V 2'];
    model.trips.forEach(function (t, i) {
      var parts = ['f', t.name, 'M' + i, '0 -1 1 0 0', t.slots.length];
      // แต่ละ slot: <เริ่ม> <จำนวน headway> <headway...> <สิ้นสุด>
      t.slots.forEach(function (s) {
        var hws = s.headways && s.headways.length ? s.headways : [s.headway];
        parts.push(fmtClock(s.start), hws.length); hws.forEach(function (h) { parts.push(h); }); parts.push(fmtClock(s.end));
      });
      parts.push('0.500000');
      out.push(parts.join(' '));
    });
    var E = FALKO.core.expand, LN = E.lineNames(model);
    model.trips.forEach(function (t, i) {
      ['EB', 'WB'].forEach(function (dir) {
        if (!LN[i][dir]) return;   // Trip ทิศเดียว: ไม่มี Line ของอีกทิศ
        var p = E.path(t.line, dir, model).filter(function (x) { return !x.pass; });
        var names = p.map(function (x, j) {
          var st = FALKO.data.stationByCode(x.st);
          var term = j === 0 || j === p.length - 1;
          return { name: st.falko[dir], d: E.dwellOf(t, dir, x.st, term) };
        }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        out.push(['h', LN[i][dir], names.length].concat(names.map(function (n) { return n.name + ' ' + dwellTuple(n.d); })).join(' '));
      });
    });
    var fleet = model.fleet || 9;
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
  function importFpl(text, planName) {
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
    out.push('# หมายเหตุ: ไฟล์ .FPL ไม่ระบุว่า Trip ใช้ Line (h) ไหน จึงจับคู่ตามลำดับ กรุณาตรวจ DWELL');
    out.push('# และไม่มี OFFSET (เวลาออกเที่ยวกลับ) ใช้ค่าอัตโนมัติ ถ้ามีไฟล์ .exp_fpl ให้ดูเวลาบรรทัด _L10 ลบ _L00');
    var pairs = [];
    for (var k = 0; k + 1 < hs.length; k += 2) pairs.push([hs[k], hs[k + 1]]);
    if (hs.length % 2 === 1) pairs.push([hs[hs.length - 1]]);

    trips.forEach(function (t, i) {
      var pair = pairs[i] || [];
      var isExpress = pair.length && pair[0].stations.every(function (s) { return /EXPRESS/.test(s.name); });
      out.push('', '# f ' + t.name + ' ' + t.set + (pair.length ? '  ->  h ' + pair.map(function (p) { return p.line; }).join(', ') : ''));
      out.push('TRIP ' + t.name + ' LINE ' + (isExpress ? 'EXPRESS' : 'CITY'));
      t.slots.forEach(function (s) { out.push('  SLOT ' + clk(s.start) + ' ' + clk(s.end) + ' EVERY ' + s.hws.map(mmss).join(' ')); });
      pair.forEach(function (h, k) {
        var dir = pair.length === 2 ? (k === 0 ? 'EB' : 'WB') : '';
        var common = {};
        h.stations.forEach(function (s) {
          if (s.val === '$') return;
          var code = stationFromFalko(s.name);
          var d = parseInt(s.val.split(',')[0], 10);
          if (!code || isNaN(d)) return;
          var st = FALKO.data.stationByCode(code);
          if (st.terminal) out.push('  DWELL ' + code + ' ' + d);
          else common[d] = (common[d] || 0) + 1;
        });
        var best = Object.keys(common).sort(function (a, b) { return common[b] - common[a]; })[0];
        if (best) out.push('  DWELL ALL ' + best + (dir ? ' ' + dir : ''));
      });
      out.push('END');
    });
    // ลบ DWELL ปลายทางที่ซ้ำ (มีทั้งใน h ฝั่ง EB และ WB)
    var seen = {}, cleaned = [];
    out.forEach(function (l) {
      if (/^TRIP /.test(l)) seen = {};
      if (/^  DWELL (PTH|SVB|MAS) /.test(l)) { var key = l.split(' ')[3]; if (seen[key]) return; seen[key] = 1; }
      cleaned.push(l);
    });
    return cleaned.join('\n') + '\n';
  }

  return { exportFpl: exportFpl, importFpl: importFpl };
})();
