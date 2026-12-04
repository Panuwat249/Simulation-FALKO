/*
 * core/exportPack.js  สร้างชุดไฟล์ Export แบบละเอียด (เหมือนโฟลเดอร์ แผนปัจจุบัน/CHW1510851215_130)
 * ------------------------------------------------------------
 *   var pack = FALKO.core.exportPack.build(R, { simulated: bool });
 *   pack.files = [{ name, data (string | Uint8Array), group, desc }]
 *   var zipBytes = FALKO.core.exportPack.zip(pack);   // ทุกไฟล์อยู่ในโฟลเดอร์ <ชื่อแผน>/
 *
 * ไฟล์ที่สร้าง (ชื่อและรูปแบบตามไฟล์จริงของ FALKO ; ดู docs/FALKO_FILE_FORMATS.md)
 *   <แผน>.FPL / .exp_fpl                ตารางเชิงสัญลักษณ์ / หลัง Expand
 *   <แผน>.hst / .bup                    ตารางปฏิบัติการ (operative timetable) "V 11"
 *   <แผน>.PFD / .exp_pfd                เส้นทาง (path) ของแต่ละ Line บนรางจริง
 *   <แผน>.vicos500_fpl/_stt/_sdt/_tso/_snr   ไฟล์ส่ง VICOS OC 501
 *   <แผน>.par                           พารามิเตอร์
 *   auftraege*.<แผน>, stoerung(en).<แผน>, beschreibung.<แผน>  ข้อมูลภายในของ FALKO
 *   verspaetungs_verlauf.<แผน>, sim_to_gr_versp.<แผน>         ผลจำลอง (เมื่อจำลองแล้ว)
 *   zugdaten/<ชนิดรถ>.zug               ข้อมูลชนิดรถ
 *   <แผน>(1 Raw).xlsx, (2 By Destinations).xlsx, (3 By Services).xlsx, (5 For PR-AERA1).xlsx
 *   <แผน>.falko.txt, README.txt
 *   init/oper/simu_intervalle.<แผน>, sim_to_gr.<แผน>  ช่วงเวลาจองท่อนเส้นทาง + กราฟิกการจำลอง (core/intervalle.js)
 */
FALKO.core.exportPack = (function () {
  var T = FALKO.core.time, E = FALKO.core.expand, TP = FALKO.core.topology;
  var STATIONS = function () { return FALKO.data.stations; };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hms(t) { return t == null ? '' : T.fmt(t).replace(/^0/, ''); }

  /* ---------- ข้อมูลช่วย ---------- */
  function ctx(R, opts) {
    var m = R.model, c = { R: R, m: m, p: m.plan, sim: opts && opts.simulated && R.sim ? R.sim : null };
    c.tt = E.trainType(m);
    c.lineIdx = {};   // trip name -> index
    m.trips.forEach(function (t, i) { c.lineIdx[t.name] = i; });
    c.lineNames = E.lineNames(m);
    c.runs = R.sched.allRuns.slice().sort(function (a, b) { return a.dep - b.dep; });
    c.byVeh = {};
    R.sched.vehicles.forEach(function (v) { c.byVeh[v.idx] = v; });
    return c;
  }
  function nodeType(c, run) { return run.type === 'SERVICE' ? E.lineDef(run.line, c.m).nodeType : 'city'; }
  function lineName(c, run) {
    if (run.type === 'SERVICE') return c.lineNames[c.lineIdx[run.trip]][run.dir] || 'L0';
    var v = c.byVeh[run.vehicle], i = v.runs.indexOf(run);
    var nb = run.type === 'PULL_OUT' ? v.runs.slice(i + 1).find(isSvc) : v.runs.slice(0, i).reverse().find(isSvc);
    var ln = nb ? lineName(c, nb) : 'L0';
    return run.type === 'PULL_OUT' ? 'DP1->' + ln : ln + '->DP1';
  }
  function isSvc(r) { return r.type === 'SERVICE'; }
  function platOf(c, run, s) {
    if (s.st === c.m.depot.code || s.depot) return 'DP1_' + run.dir;
    if (run.type === 'SERVICE') return TP.stationPlatform(c.m, run.line, run.dir, s.st, s.pass);
    return TP.platformName(s.st, run.dir, s.pass ? 'main' : nodeType(c, run));
  }
  function stationFalko(plat) { return plat ? plat.replace(/_(EB|WB)$/, '') : ''; }
  function nodeOf(c, run, s) { var st = FALKO.data.stationByCode(s.st); return st ? st.nodes[s.pass ? 'city' : nodeType(c, run)] : null; }
  var distCache = {};
  function dist(pa, pb) {
    if (!pa || !pb) return 0;
    var k = pa + '>' + pb; if (distCache[k] != null) return distCache[k];
    var r = TP.routeThrough([pa, pb]);
    return (distCache[k] = r ? Math.round(r.len) : 0);
  }
  function dwellTuple(d, term) { return term ? String(d) : [d, Math.max(d - 5, 0), d, d + 15, 0, 0].join(','); }
  function stopsOf(c, run) { return c.sim ? c.sim.actual[run.trainId].stops : run.stops; }
  function linkPrev(c, run) { var v = c.byVeh[run.vehicle], i = v.runs.indexOf(run); return i > 0 ? v.runs[i - 1] : null; }
  function linkNext(c, run) { var v = c.byVeh[run.vehicle], i = v.runs.indexOf(run); return i < v.runs.length - 1 ? v.runs[i + 1] : null; }

  /* ---------- .exp_fpl ---------- */
  function expFpl(c) {
    var fpl = FALKO.core.fpl.exportFpl(c.m, { vehicles: c.R.sched.vehicles.length }).split('\n'), out = ['V 2'], names = [];
    c.m.trips.forEach(function (t, i) {
      if (t.active === false) return;
      ['EB', 'WB'].forEach(function (dir, k) {
        if (t.dir !== 'BOTH' && t.dir !== dir) return;
        var off = (dir === 'WB' && t.dir === 'BOTH' ? t.effectiveOffset || 0 : 0) + (t.gap || 0);
        var ln = c.lineNames[i][dir], nm = t.name + '_' + ln + '0'; names.push(nm);
        var parts = ['f', nm, ln, '0 -1 1 0 0', t.slots.length];
        // วินาทีเต็มเหมือนไฟล์จริง (OFFSET อัตโนมัติมีเศษทศนิยม)
        t.slots.forEach(function (s) { var hws = s.headways && s.headways.length ? s.headways : [s.headway]; parts.push(Math.round(s.start + off), hws.length); hws.forEach(function (x) { parts.push(Math.round(x)); }); parts.push(Math.round(s.end + off)); });
        parts.push('-1.000000'); out.push(parts.join(' '));
      });
    });
    fpl.forEach(function (l) { if (/^h /.test(l) || /^F /.test(l)) out.push(l); });
    out.push('u U1 1 FZ1 ' + names.length + ' ' + names.join(' ') + ' 0.500000');
    return out.join('\n') + '\n';
  }

  /* ---------- .hst / .bup (operative timetable V 11) ---------- */
  function hst(c) {
    var out = ['V 11'];
    c.runs.forEach(function (run) {
      var ln = lineName(c, run), prev = linkPrev(c, run), next = linkNext(c, run), st = stopsOf(c, run);
      var li = run.type === 'SERVICE' ? 2 * c.lineIdx[run.trip] + (run.dir === 'WB' ? 1 : 0) : (run.type === 'PULL_OUT' ? 3 : 4);
      out.push(['f', li, 10 + run.vehicle, 10 + run.vehicle, 0, 0, 1, c.tt.cars, 1, c.m.trainType, ln, 'SARL', '$', run.dir === 'WB' ? 1 : 0].join(' '));
      var lastPlat = null;
      st.forEach(function (s, i) {
        var ps = run.stops[i]; if (ps.pass) return;
        var pl = platOf(c, run, ps), first = i === 0, last = i === st.length - 1;
        var arr = s.arr != null ? s.arr : (first && prev && prev.dest === run.origin ? stopsOf(c, prev)[stopsOf(c, prev).length - 1].arr : s.dep);
        var dep = s.dep != null ? s.dep : (last && next && next.origin === run.dest ? stopsOf(c, next)[0].dep : s.arr);
        var term = (first || last) && run.type === 'SERVICE';
        var dw = run.type !== 'SERVICE' || ps.depot ? '' : ' ' + dwellTuple(first || last ? run.termDwell || 180 : Math.round((ps.dep - ps.arr) || 30), term);
        out.push(['h', stationFalko(pl), Math.round(arr), Math.round(dep), pl, lastPlat ? dist(lastPlat, pl) : 0, 1, '$'].join(' ') + dw);
        lastPlat = pl;
      });
    });
    return out.join('\n') + '\n';
  }

  /* ---------- .vicos500_fpl ---------- */
  function vicosRows(c) {
    var rows = [];
    c.runs.forEach(function (run) {
      var st = stopsOf(c, run), prev = linkPrev(c, run), next = linkNext(c, run);
      var list = [];
      st.forEach(function (s, i) { var ps = run.stops[i]; if (ps.depot || !FALKO.data.stationByCode(ps.st)) return; list.push({ s: s, ps: ps }); });
      if (!list.length) return;
      var origin = nodeOf(c, run, list[0].ps), originCode = list[0].ps.st;
      list.forEach(function (x, j) {
        var lastRow = j === list.length - 1;
        var arr = x.s.arr != null ? x.s.arr : x.s.dep, dep = lastRow ? -1 : (x.s.dep != null ? x.s.dep : x.s.arr);
        var link = j === 0 ? (prev ? prev.trainId : '------') : lastRow ? (next ? next.trainId : '------') : '------';
        rows.push({ id: run.trainId, type: 2, kind: run.type === 'SERVICE' ? 'R' : 'E', node: nodeOf(c, run, x.ps), origin: origin, station: x.ps.st, originStation: originCode,
                    dir: run.dir === 'EB' ? 2 : 1, stop: x.ps.pass ? 0 : 1, arr: Math.round(arr), dep: dep < 0 ? -1 : Math.round(dep), link: link, run: run, first: j === 0 });
      });
    });
    return rows;
  }
  function vicosFpl(c, rows) {
    return c.p + ' 1 ' + rows.length + '\n' + rows.map(function (r) { return [r.id, r.type, r.kind, 999, r.node, r.origin, r.dir, 1, r.stop, r.arr, r.dep, r.link].join(' '); }).join('\n') + '\n';
  }
  function vicosStt(c) {
    var lines = [];
    var f = c.m.runFactor * FALKO.data.runFactorFor(c.tt);
    [1, 2, 3, 4].forEach(function (lv) {
      Object.keys(FALKO.data.runTimes[lv]).forEach(function (k) {
        var ab = k.split('-'), nom = Math.round(FALKO.data.runTimes[lv][k] * f);
        lines.push(['2', lv, ab[0], ab[1], Math.round(nom * 0.955), Math.round(nom * 1.09), nom].join(' '));
      });
    });
    return c.p + ' 1 ' + lines.length + '\n' + lines.join('\n') + '\n';
  }
  function vicosSdt(c) {
    var t0 = c.m.trips.find(function (t) { return t.active !== false; }) || c.m.trips[0], lines = [];
    STATIONS().forEach(function (s, i) {
      var term = s.terminal;
      [1, 2].forEach(function (d) {
        var dir = d === 2 ? 'EB' : 'WB', dw = t0 ? E.dwellOf(t0, dir, s.code, !!term) : 30;
        var n = s.nodes.city;
        lines.push([n, d, Math.max(dw - 10, 0), term ? dw * 3 : dw, Math.max(dw - 5, 0)].join(' '));
        if (s.nodes.express !== s.nodes.city) lines.push([s.nodes.express, d, Math.max(dw - 10, 0), term ? dw * 3 : dw, Math.max(dw - 5, 0)].join(' '));
      });
    });
    return c.p + ' 1 ' + lines.length + '\n' + lines.join('\n') + '\n';
  }
  function vicosTso(c, rows) {
    var lines = [];
    c.R.sched.vehicles.forEach(function (v) {
      v.runs.forEach(function (run, j) {
        var rr = rows.filter(function (r) { return r.run === run; }); if (!rr.length) return;
        lines.push([pad2(v.idx), pad2(j + 1), rr[0].node, rr[0].arr, rr[rr.length - 1].node, rr[rr.length - 1].arr].join(' '));
      });
    });
    return c.p + ' 1 ' + lines.length + '\n' + lines.join('\n') + '\n';
  }
  function vicosSnr(c) { return c.R.sched.vehicles.map(function (v) { return (10 + v.idx) + ' ' + v.idx + ' '; }).join('\n') + '\n'; }

  /* ---------- .PFD / .exp_pfd (route, depot, Line, การต่อ, Set) ดู core/falkoNet.js ---------- */

  /* ---------- .par ---------- */
  /*
   * .par = ไฟล์จริง CHW12_120.par (data/parTemplate.js) แก้เฉพาะค่าที่ขึ้นกับแผน แล้วเขียนเป็น latin-1 (Windows-1252) แบบไฟล์จริง
   *   default_slot_anzahl     จำนวนช่อง Slot ที่หน้าต่าง Input: Trip ของ FALKO แสดง (= จำนวน Slot มากสุดของแผน)
   *   zugtyp, fahrzeit_reserve (6% = ค่าที่ใช้คาลิเบรต x RUNFACTOR), nom_haltezeit, spez_nom_haltezeiten, mit_depot_fahrten
   *   leerfahrt->nutzfahrt    เที่ยวเปล่าที่ใช้ Line ของแผน (ชื่อ Line ต้องตรงกับ .PFD)
   *   linienfarbe             สี Line ตาม Set
   *   *langsam_fahrstellen    TSR
   * หมายเหตุ: ค่าในวงเล็บที่มีช่องว่างในตัวเขียนเป็น \s (เช่น VICOS\sOC\s500) ; รายการคั่นด้วยช่องว่างปกติ
   */
  function par(c, net) {
    var m = c.m, txt = FALKO.data.parTemplate;
    // หัว section ต้องอยู่ต้นบรรทัด (แม่แบบมี "Topologie+Fahrplan-Parameter {" ก่อน "Fahrplan-Parameter {")
    function secStart(section) {
      if (txt.indexOf(section + ' {') === 0) return 0;
      var s = txt.indexOf('\n' + section + ' {'); return s < 0 ? -1 : s + 1;
    }
    function setKV(section, key, val) {
      var s = secStart(section); if (s < 0) return;
      var e = txt.indexOf('\n} ', s); if (e < 0) e = txt.length;
      var seg = txt.slice(s, e), k = seg.indexOf('\n' + key + ' { '); if (k < 0) return;
      var lineEnd = seg.indexOf('\n', k + 1);
      var line = seg.slice(k + 1, lineEnd), cr = /\r$/.test(line) ? '\r' : '';
      seg = seg.slice(0, k + 1) + key + ' { ' + (val === '' ? '' : val + ' ') + '} ' + cr + seg.slice(lineEnd);
      txt = txt.slice(0, s) + seg + txt.slice(e);
    }
    function getKV(section, key) {
      var s = secStart(section); if (s < 0) return null;
      var e = txt.indexOf('\n} ', s), seg = txt.slice(s, e < 0 ? txt.length : e), k = seg.indexOf('\n' + key + ' { ');
      if (k < 0) return null;
      var line = seg.slice(k + 1, seg.indexOf('\n', k + 1)).replace(/\r$/, '');
      return line.slice(key.length + 3).replace(/ ?\} ?$/, '').trim();
    }
    // กลยุทธ์ที่อ้าง "เลขขบวน" ของแผนต้นแบบ (เช่น M 22,4[ +00:00:30 = Buffer reducing modification ของขบวน 22)
    // ใช้กับแผนอื่นไม่ได้ (FALKO: "Train '22' does not exist") -> เอาออก เหลือเฉพาะกลยุทธ์ของสถานี/depot (st, o, i, #)
    var strat = getKV('Betriebs-Parameter', 'strategien');
    // แล้วเขียนกลยุทธ์ของแผนนี้เอง (STRATEGY ในโค้ดแผน เช่นที่นำเข้าจาก .par จริง) กลับลงไป ช่องว่าง = \s แบบ FALKO
    // + EDIT ที่เขียนเป็นกลยุทธ์ M ได้ (SHIFT / SHIFTNEXT / PLATFORM จากเมนูคลิกเส้น)
    var ef = FALKO.core.edits ? FALKO.core.edits.toFalko(m, c.R.sched) : { strategies: [] };
    var own = (m.strategies || []).map(function (s) { return s.text; }).concat(ef.strategies).map(function (s) { return s.replace(/\s+/g, '\\s'); });
    if (strat != null) setKV('Betriebs-Parameter', 'strategien', strat.split(' ').filter(function (x) { return x && !/^[MmcdC]\\s/.test(x) && !/^cr\\s/.test(x); }).concat(own).join(' '));
    // การแสดงผลที่อ้างเลขขบวน -> ใช้เลขรถของแผนนี้
    var vehNos = c.R.sched.vehicles.map(function (v) { return 10 + v.idx; });
    setKV('Standzeiten/Verspaetung-Parameter', 'zugnummern', vehNos[0] || 11);
    setKV('Verspaetungsverlauf-Szenario-Parameter', 'zugnummern', vehNos.join(' '));
    setKV('Verspaetungsverlauf-Szenario-Parameter', 'farben', vehNos.map(function (n, i) { return 'roygbvs'.charAt(i % 7); }).join(' '));
    // หน้าต่าง Time Distance Diagram ของ FALKO (แม่แบบตั้งไว้ 24:00-25:00 ของแผนต้นแบบ -> แผนอื่นเห็นจอว่าง)
    // = 3 ชั่วโมงแรกที่มีเที่ยว Service ; จำลองเริ่มก่อนรถออก depot คันแรก 10 นาที
    var svcRuns = c.R.sched.allRuns.filter(function (r) { return r.type === 'SERVICE'; });
    var firstSvc = svcRuns.length ? Math.min.apply(null, svcRuns.map(function (r) { return r.dep; })) : 6 * 3600;
    var firstAny = Math.min.apply(null, c.R.sched.allRuns.map(function (r) { return r.dep; }).concat([firstSvc]));
    var wz0 = Math.floor(firstSvc / 3600) * 3600;
    setKV('Weg-Zeit-Parameter', 'startzeit', wz0);
    setKV('Weg-Zeit-Parameter', 'endzeit', wz0 + 3 * 3600);
    setKV('Standzeiten/Verspaetung-Parameter', 'startzeit', wz0);
    setKV('Animations-Parameter', 'simulationsstart', Math.max(0, Math.floor((firstAny - 600) / 60) * 60));
    var t0 = m.trips.find(function (t) { return t.active !== false; }) || m.trips[0];
    function dw(st, term) { var d = t0 ? E.dwellOf(t0, 'EB', st, term) : (term ? 180 : 30); return term ? [d, Math.round(d * 2 / 3), d, Math.round(d * 5 / 3), 0, 0].join(',') : [d, Math.max(d - 5, 0), d, Math.round(d * 1.5), 0, 0].join(','); }
    var slots = Math.max(1, Math.max.apply(null, [0].concat(m.trips.map(function (t) { return t.slots.length + (t.departs && t.departs.length ? 1 : 0); }))));
    setKV('Fahrplan-Parameter', 'default_slot_anzahl', slots);
    setKV('Konstruktions-Parameter', 'zugtyp', m.trainType);
    setKV('Konstruktions-Parameter', 'fahrzeit_reserve', Math.max(0, Math.round(6 + ((m.runFactor || 1) - 1) * 100)));
    setKV('Konstruktions-Parameter', 'nom_haltezeit', dw('RKH', false));
    setKV('Konstruktions-Parameter', 'spez_nom_haltezeiten', 'PTH ' + dw('PTH', true) + ' SVB_CITY ' + dw('SVB', true) + ' MAS_EXPRESS 240,180,240,500,0,0 SVB_EXPRESS 240,180,240,500,0,0');
    setKV('Konstruktions-Parameter', 'mit_depot_fahrten', m.pullInOut === 'NONE' ? 0 : 1);
    // เที่ยวเปล่า depot ใช้ Line ของแผน (รูปแบบเดียวกับไฟล์จริง) ; ไม่มี Line ที่เหมาะ = ไม่ใส่
    function lineWith(dir, a, b) {
      var L = net.lines.find(function (x) { var cs = x.stations.map(function (s) { return s.code; }); return x.dir === dir && cs.indexOf(a) >= 0 && cs.indexOf(b) > cs.indexOf(a) && !/EXPRESS/.test(x.stations[cs.indexOf(b)].plat); });
      return L ? L.name : null;
    }
    var eb = lineWith('EB', 'RKH', 'SVB'), wbPth = lineWith('WB', 'MAS', 'PTH'), wbSvb = lineWith('WB', 'SVB', 'HUM');
    var exWb = (net.lines.find(function (x) { return x.dir === 'WB' && /SVB_EXPRESS/.test(x.firstPlat) && x.stations.some(function (s) { return /MAS_EXPRESS/.test(s.plat); }); }) || {}).name;
    var outs = [], ins = [];
    if (eb) outs.push('DP1,SVB_CITY\\s' + eb + ',RKH,SVB_CITY,0');
    if (wbPth) outs.push('DP1,PTH\\s' + wbPth + ',MAS_CITY,PTH,1');
    if (wbSvb) ins.push('SVB_CITY,DP1\\s' + wbSvb + ',SVB_CITY,HUM_CITY,1');
    if (exWb) ins.push('SVB_EXPRESS,DP1\\s' + exWb + ',SVB_EXPRESS,MAS_EXPRESS,1');
    setKV('Umlaufplanungs-Parameter', 'leerfahrt->nutzfahrt', outs.concat(['\\0'], ins, ['\\0', '\\0']).join(' '));
    // สี Line: Line ใน Set เดียวกันสีเดียวกัน (r g v b o y)
    var cols = ['r', 'g', 'v', 'b', 'o', 'y'];
    setKV('Auftraege-Parameter', 'linienfarbe', net.lines.map(function (L) { return L.name + ' ' + cols[L.tripIdx % cols.length]; }).join(' '));
    // TSR -> Langsamfahrstellen : <จาก m>,<ถึง m>,<km/h>,<ทิศ> (รูปแบบไม่แน่ใจ ; ไม่มี TSR = ว่างแบบไฟล์จริง)
    var lfs = (m.tsrs || []).map(function (t) { return Math.round(t.from) + ',' + Math.round(t.to) + ',' + t.speed + ',' + t.dir; }).join(' ');
    ['Störungs-Parameter', 'Stoerungs-Parameter'].forEach(function (sec) {
      setKV(sec, 'aktive_langsam_fahrstellen', lfs);
      setKV(sec, 'fuer_konstruktion_aktive_langsam_fahrstellen', lfs);
    });
    // latin-1 bytes (ไฟล์จริงเป็น Windows-1252 มีตัว ö)
    var out = new Uint8Array(txt.length);
    for (var i = 0; i < txt.length; i++) out[i] = txt.charCodeAt(i) & 0xFF;
    return out;
  }

  /* ---------- auftraege* ---------- */
  function auftraege(c) {
    var orders = [], halte = [], id = 0;
    c.runs.forEach(function (run) {
      var st = stopsOf(c, run), ln = lineName(c, run), veh = 10 + run.vehicle;
      var lc = run.type === 'SERVICE' ? (2 * c.lineIdx[run.trip] + (run.dir === 'WB' ? 1 : 0)) % 10 : run.type === 'PULL_OUT' ? 3 : 4;
      var kind = run.type === 'SERVICE' ? 3 : run.type === 'PULL_OUT' ? 1 : 2, dirF = run.dir === 'WB' ? 1 : 0;
      var real = []; st.forEach(function (s, i) { if (!run.stops[i].pass) real.push({ s: s, ps: run.stops[i] }); });
      for (var j = 0; j < real.length; j++) {
        var a = real[j], b = real[j + 1], pa = platOf(c, run, a.ps), myId = b ? id : id - 1;
        var term = (j === 0 || j === real.length - 1) && run.type === 'SERVICE';
        var dw = a.ps.depot ? '$' : dwellTuple(term ? run.termDwell || 180 : Math.round((a.ps.dep - a.ps.arr) || 30), term);
        halte.push([Math.max(myId, 0), veh, ln, ln, pa, Math.round(a.s.dep != null ? a.s.dep : a.s.arr), term ? 1 : 0, dirF, dw, Math.round(a.s.arr != null ? a.s.arr : a.s.dep), 0, 1, '$'].join(' '));
        if (!b) continue;
        var pb = platOf(c, run, b.ps), ga = plGleis(pa), gb = plGleis(pb);
        orders.push([id, veh, veh, lc, ln, 'g_' + ga, 'g_' + gb, Math.round(a.s.dep), Math.round(b.s.arr), c.tt.lengthM, c.tt.vmaxMs.toFixed(2), '', c.tt.turnSec, c.tt.turnSec, c.m.trainType, c.tt.cars, 1, 1, kind, 'SARL', 0, 1, '$', '$', dirF].join(' ') + ' ');
        id++;
      }
    });
    var uml = c.R.sched.vehicles.map(function (v) { return 'P ' + (10 + v.idx) + ' SARL,' + c.m.trainType; }).join('\n') + '\n';
    return { auftraege: orders.join('\n') + '\n', halte: halte.join('\n') + '\n', umlaeufe: uml };
  }
  function plGleis(pl) { var p = pl && FALKO.data.topology.platforms[pl]; return p && p.g.length ? p.g[0] : 0; }

  function stoerungen(c) {
    var list = (c.R.sim && c.R.sim.delays) || [];
    return list.map(function (d, k) {
      var run = c.R.sched.allRuns.find(function (r) { return r.trainId === d.trainId; });
      var s = run && run.stops.find(function (x) { return x.st === d.station && !x.pass; });
      var pl = run && s ? stationFalko(platOf(c, run, s)) : d.station;
      return ['tuer_stoerung', 'Lock' + (k + 1), s ? Math.round(s.arr || s.dep) : 0, run ? 10 + run.vehicle : 0, pl, d.sec].join(' ');
    }).join('\n') + (list.length ? '\n' : '');
  }

  function delayCurve(c) {
    var sim = c.R.sim, out = ['begin_diagram_set v', 'begin_diagram 0.05 0.05', 'define empty_string $', 'define node_style 1 black $', 'autoscale l 0 0.0 100 1'];
    var svc = c.R.sched.allRuns.filter(isSvc).sort(function (a, b) { return a.arr - b.arr; });
    out.push('begin_curve', 'define edge_style 1 0 2 r $');
    svc.forEach(function (r) { var a = sim.actual[r.trainId]; out.push('node ' + Math.round(a.stops[a.stops.length - 1].arr) + ' ' + Math.round(Math.max(0, a.delayEnd))); });
    out.push('end_curve', 'end_diagram', 'end_diagram_set');
    var v = svc.filter(function (r) { return sim.actual[r.trainId].delayEnd > 1; }).map(function (r) { return 't2 ' + Math.round(sim.actual[r.trainId].stops[0].dep) + ' ' + (10 + r.vehicle) + ' ' + (10 + r.vehicle) + ' ' + Math.round(sim.actual[r.trainId].delayEnd); });
    return { verlauf: out.join('\n') + '\n', versp: v.join('\n') + (v.length ? '\n' : '') };
  }

  function zug(name, t) {
    var lines = ['', name, '{', '  fahrdynamik { schmidtke }', '  wendedauer { ' + t.turnSec + ' }', '  zug_laenge { ' + t.lengthM + ' }', '  wagenanzahl { ' + t.cars + ' }',
      '  max_zug_geschwindigkeit { ' + (Math.round(t.vmaxMs * 100) / 100) + ' }', '  tuer_oeffne_dauer { 3 }', '  tuer_schliess_dauer { 5 }', '  rotationsmasse { 28.6 }', '  leermasse { 166 }',
      '  beschleunigung { 0 ' + (t.accel || FALKO.data.refAccel) + ' 30 1.251 35 1.066 40 0.927 45 0.818 50 0.73 55 0.657 60 0.596 65 0.544 70 0.498 80 0.35 }',
      '  beschleunigungsleistung { 2861 }', '  zug_kapazitaet { ' + t.capacity + ' }', '  fahrzeug_typ { 2 }', '  fahrzeug_typ_beschreibung { Doppelwagen }', '  kuppel_dauer { 300 }', '  ent_kuppel_dauer { 300 }',
      '  fahrmodus { M }', '  prioritaet { 1 }', '  komfortbeschleunigung { 0.8 }', '  komfortbremsung { ' + (t.decel || FALKO.data.refDecel) + ' }', '  maxruck { 0.75 }', '}', '', ''];
    return lines.join('\n');
  }

  /* ---------- Excel ---------- */
  function stationHeader(c, first) {
    var r1 = [c.p], r2 = [''], r3 = [first || 'Train ID'];
    STATIONS().forEach(function (s) { r2.push(s.code, ''); r3.push('Arrive', 'Departure'); });
    return [r1, r2, r3.map(function (x) { return { v: x, b: true }; })];
  }
  function stationCells(c, run) {
    var st = stopsOf(c, run), map = {}, cells = [];
    st.forEach(function (s, i) { var ps = run.stops[i]; if (!ps.pass && !ps.depot) map[ps.st] = s; });
    STATIONS().forEach(function (s) { var x = map[s.code]; cells.push(x && x.arr != null ? { t: x.arr } : '', x && x.dep != null ? { t: x.dep } : ''); });
    return cells;
  }
  function sheetByServices(c, v) { var rows = stationHeader(c); v.runs.forEach(function (r) { rows.push([r.trainId].concat(stationCells(c, r))); }); return { name: v.sheet, rows: rows, freeze: 3, widths: [10].concat(STATIONS().map(function () { return [10, 10]; }).reduce(function (a, b) { return a.concat(b); }, [])) }; }
  function sheetDest(c, dir, name) {
    var rows = stationHeader(c);
    c.runs.filter(function (r) { return r.dir === dir; }).forEach(function (r) { rows.push([r.trainId].concat(stationCells(c, r))); });
    return { name: name, rows: rows, freeze: 3 };
  }
  function sheetRaw(c, rows) {
    var hdr = ['Train ID', 'Train Type', 'Trip Type', '', '', '', 'Station', 'Terminal Station', 'Direction (2PTH=1, 2SVB=2)', '', '', '', '', '', 'Arrival Time', 'Departure Time', ''];
    var r2 = []; for (var i = 0; i < 17; i++) r2.push('');
    STATIONS().forEach(function (s) { r2.push(s.code, ''); hdr.push('Arrival', 'Departure'); });
    var out = [[c.p], r2, hdr.map(function (x) { return { v: x, b: true }; })];
    rows.forEach(function (r) {
      var row = [r.id, r.type, r.kind, 999, r.node, r.origin, r.station, r.originStation, r.dir, 1, r.stop, r.arr, r.dep, r.link, { t: r.arr }, r.dep < 0 ? -1 / 86400 : { t: r.dep }, ''];
      if (r.first) row = row.concat(stationCells(c, r.run));
      out.push(row);
    });
    return { name: 'Raw Data', rows: out, freeze: 3 };
  }
  function headwayBands(deps) {
    var bands = [];
    for (var i = 1; i < deps.length; i++) {
      var g = Math.round((deps[i] - deps[i - 1]) / 60), last = bands[bands.length - 1];
      if (last && last.g === g) last.to = deps[i]; else bands.push({ from: deps[i - 1], to: deps[i], g: g });
    }
    return bands;
  }
  function sheetPR(c, dir) {
    var svc = c.runs.filter(function (r) { return isSvc(r) && r.dir === dir; });
    var codes = STATIONS().map(function (s) { return s.code; }); if (dir === 'WB') codes.reverse();
    var a = codes[0], b = codes[codes.length - 1];
    var sa = FALKO.data.stationByCode(a), sb = FALKO.data.stationByCode(b);
    var rows = [[{ v: 'Airport Rail Link', b: true }], ['ตารางเดินรถไฟฟ้า ซิตี้ ไลน์: ' + sa.nameTh + ' - ' + sb.nameTh], ['City Line: ' + sa.name + ' - ' + sb.name], [],
      ['ตารางเดินรถ ' + c.p], ['Train Timetable ' + c.p], []];
    headwayBands(svc.map(function (r) { return r.dep; })).forEach(function (bd) {
      rows.push([T.fmt(bd.from, false) + '-' + T.fmt(bd.to, false) + ' ความถี่/Headway ' + bd.g + ' นาที/minutes']);
    });
    rows.push([]);
    rows.push([{ v: 'Train ID', b: true }].concat(codes.map(function (x, i) { return { v: x + (i === codes.length - 1 ? ' (Arrival)' : ''), b: true }; })));
    svc.forEach(function (r) {
      var st = stopsOf(c, r), map = {};
      st.forEach(function (s, i) { if (!r.stops[i].pass) map[r.stops[i].st] = s; });
      rows.push([r.trainId].concat(codes.map(function (code, i) { var x = map[code]; if (!x) return ''; var t = i === codes.length - 1 ? x.arr : (x.dep != null ? x.dep : x.arr); return t == null ? '' : T.fmt(t, false); })));
    });
    return { name: a + '-' + b, rows: rows, widths: [12].concat(codes.map(function () { return 10; })) };
  }

  /* ---------- README ---------- */
  function readme(c, files) {
    var s = c.R.ops.stats;
    var lines = ['ชุดไฟล์ Export จาก Simulation FALKO (เว็ปจำลองโปรแกรม FALKO)', '='.repeat(60),
      'แผน (Scenario) : ' + c.p, 'สร้างเมื่อ      : ' + new Date().toLocaleString('th-TH'),
      'ชนิดของตาราง  : ' + (c.sim ? 'Simulated (รวม Initial Delay)' : 'Operative'),
      'สรุป           : ' + s.services + ' เที่ยว, รถ ' + s.vehicles + ' ขบวน (' + c.m.trainType + '), ' + s.trainKm + ' train-km', '',
      'รายการไฟล์', '-'.repeat(60)];
    files.forEach(function (f) { lines.push(f.name + '\n    ' + f.desc); });
    lines.push('', 'ไฟล์ *_intervalle และ sim_to_gr สร้างจากตารางของเว็ปนี้ โดยใช้ตารางท่อนเส้นทาง T และ resource ที่ถอดจากไฟล์จริง',
      '    (js/data/intervalleRef.js) ท่อนที่ไม่เคยใช้ในแผนจริงจะไม่มี resource ; FALKO คำนวณใหม่ได้เมื่อกด F5 / Simulation',
      '', 'หมายเหตุ: ไฟล์ .FPL/.exp_fpl/.hst/.vicos500_* ใช้รูปแบบเดียวกับไฟล์จริง แต่ค่าบางช่องที่ยังไม่ทราบความหมาย',
      'แน่ชัดเป็นค่าประมาณ ตรวจใน FALKO-OFFLINE ก่อนนำไปใช้กับ VICOS OC 501 (ดู docs/FALKO_FILE_FORMATS.md)');
    var ef = FALKO.core.edits ? FALKO.core.edits.toFalko(c.m, c.R.sched) : { strategies: [], webOnly: [] };
    if (ef.strategies.length) lines.push('', 'แก้ไขเส้นในเว็ป (EDIT) ที่เขียนลง .par เป็นกลยุทธ์ M ให้ FALKO แล้ว ' + ef.strategies.length + ' ข้อ:');
    ef.strategies.forEach(function (x) { lines.push('    ' + x); });
    if (ef.webOnly.length) lines.push('', 'แก้ไขเส้นในเว็ป (EDIT) ที่ยังใช้ได้เฉพาะในเว็ป ' + ef.webOnly.length + ' บรรทัด (ตัด/เชื่อม/คัดลอก/ลบ/แก้เวลาถึง-ออก)',
      '    FALKO จริงจะจัดรถเองจาก .FPL -> ต้องแก้เส้นเหล่านี้ใน FALKO ด้วยมือ:');
    ef.webOnly.forEach(function (x) { lines.push('    ' + x); });
    return lines.join('\r\n') + '\r\n';
  }

  /* ================= รวมทั้งหมด ================= */
  function build(R, opts) {
    if (!R || !R.sched) throw new Error('ยังไม่มีตาราง');
    var c = ctx(R, opts), p = c.p, X = FALKO.core.xlsx, files = [];
    // ไฟล์ของ FALKO/VICOS ใช้ขึ้นบรรทัดแบบ Windows (CRLF) เหมือนไฟล์จริง
    function add(name, data, group, desc) {
      if (typeof data === 'string' && (group === 'FALKO' || group === 'VICOS')) data = data.replace(/\r?\n/g, '\r\n');
      files.push({ name: name, data: data, group: group, desc: desc });
    }
    var rows = vicosRows(c), auf = auftraege(c), h = hst(c), NET = FALKO.core.falkoNet, net = NET.build(c.m);
    add(p + '.FPL', FALKO.core.fpl.exportFpl(c.m, { vehicles: R.sched.vehicles.length }), 'FALKO', 'ตารางเชิงสัญลักษณ์ (Trips/Slots/Lines/Vehicles) รูปแบบ V 2');
    add(p + '.exp_fpl', expFpl(c), 'FALKO', 'ตารางหลัง Expand Timetable (แยกตาม Line, เวลาเป็นวินาที)');
    add(p + '.hst', h, 'FALKO', 'ตารางปฏิบัติการ (operative timetable) ทุกเที่ยว ทุกสถานี พร้อมชานชาลาและระยะทาง (V 11)');
    add(p + '.bup', h, 'FALKO', 'สำรองของ .hst');
    add(p + '.PFD', NET.pfdText(net, c.m), 'FALKO', 'โครงข่ายเส้นทาง: route (node บนรางจริง), depot, Line, การต่อ Line/depot และ Set M0.. ที่ .FPL อ้างถึง');
    add(p + '.exp_pfd', NET.expPfdText(net, c.m), 'FALKO', 'route + Line หลัง Expand');
    add(p + '.par', par(c, net), 'FALKO', 'พารามิเตอร์ (แม่แบบจากไฟล์จริง CHW12_120.par) แก้ชนิดรถ เวลาจอด จำนวนช่อง Slot เที่ยวเปล่า depot สี Line และ TSR ตามแผน');
    add(p + '.vicos500_fpl', vicosFpl(c, rows), 'VICOS', 'ตารางเดินรถสำหรับ VICOS OC 501 (เลขขบวน, node, ทิศ, เวลาถึง/ออก, ขบวนต่อเนื่อง)');
    add(p + '.vicos500_stt', vicosStt(c), 'VICOS', 'เวลาวิ่งระหว่าง node (min/max/nominal) ระดับ 1-4');
    add(p + '.vicos500_sdt', vicosSdt(c), 'VICOS', 'เวลาจอดต่อสถานีต่อทิศ (min/max/nominal)');
    add(p + '.vicos500_tso', vicosTso(c, rows), 'VICOS', 'ช่วงเวลาของแต่ละเที่ยว (รถ, ลำดับ, node ต้น/ปลาย, เวลา)');
    add(p + '.vicos500_snr', vicosSnr(c), 'VICOS', 'เลขรถ -> ลำดับรถ');
    add('auftraege.' + p, auf.auftraege, 'FALKO', 'คำสั่งเดินรถรายช่วงสถานี (Aufträge)');
    add('auftraege_halte.' + p, auf.halte, 'FALKO', 'การจอดแต่ละสถานีของแต่ละคำสั่ง');
    add('auftraege_umlaeufe.' + p, auf.umlaeufe, 'FALKO', 'รถในวงรอบ (circulation)');
    add('auftraege_infos.' + p, 'E p', 'FALKO', 'ข้อมูลประกอบ Aufträge');
    add('auftraege_abh.' + p, '', 'FALKO', 'ความสัมพันธ์ระหว่างคำสั่ง (ว่าง)');
    add('beschreibung.' + p, ' ', 'FALKO', 'คำอธิบาย scenario');
    add('stoerung.' + p, '', 'FALKO', 'เหตุขัดข้องถาวร (ว่าง)');
    add('stoerungen.' + p, stoerungen(c), 'FALKO', 'เหตุขัดข้องที่ใช้จำลอง (DELAY -> tuer_stoerung)');
    // ช่วงเวลาจองเส้นทาง (route occupation) + กราฟิกการจำลอง : core/intervalle.js
    var IV = FALKO.core.intervalle, ivB = IV.build(R, c.sim), ivT = IV.text(ivB);
    add('init_intervalle.' + p, ivT, 'FALKO', 'ช่วงเวลาจองท่อนเส้นทางของทุกขบวน (initial) : เวลาขอ/เข้า/ปล่อยแต่ละท่อน T + resource ที่จอง');
    add('oper_intervalle.' + p, ivT, 'FALKO', 'ช่วงเวลาจองท่อนเส้นทาง (operative timetable)');
    add('simu_intervalle.' + p, IV.simuText(ivB), 'FALKO', 'ช่วงเวลาจำลอง + ตารางท่อนเส้นทาง T');
    add('sim_to_gr.' + p, IV.simToGr(R, ivB, c.sim), 'FALKO', 'สตรีมกราฟิกการจำลอง (ช่วงแรกของขบวนแรก)');
    var dc = c.sim ? delayCurve(c) : null;
    add('sim_to_gr_e.' + p, '', 'FALKO', 'ข้อมูลกราฟิกการจำลอง (ว่าง เหมือนไฟล์จริง)');
    add('sim_to_gr_versp.' + p, dc ? dc.versp : '', 'FALKO', 'ขบวนที่ล่าช้าจากการจำลอง' + (dc ? '' : ' (ว่าง: ยังไม่ได้จำลอง)'));
    if (dc) add('verspaetungs_verlauf.' + p, dc.verlauf, 'SIM', 'กราฟความล่าช้า (Delay Curve)');
    var tts = {}; tts[c.m.trainType] = c.tt; Object.keys(c.m.trainTypeDefs).forEach(function (k) { tts[k] = c.m.trainTypeDefs[k]; });
    Object.keys(tts).forEach(function (k) { add('zugdaten/' + k + '.zug', zug(k, tts[k]), 'WEB', 'ข้อมูลชนิดรถ ' + k + ' (.zug) ถ้าเป็นชนิดรถใหม่ ให้คัดลอกไปโฟลเดอร์ zugdaten ของ FALKO'); });
    var vehSheets = R.sched.vehicles.map(function (v) { return sheetByServices(c, v); });
    var c2pth = sheetDest(c, 'WB', 'C2PTH'), c2svb = sheetDest(c, 'EB', 'C2SVB');
    add(p + '(1 Raw).xlsx', X.build([sheetRaw(c, rows), c2pth, c2svb].concat(vehSheets)), 'EXCEL', 'ข้อมูลดิบ (Raw Data = vicos500_fpl + เวลา), C2PTH, C2SVB, S1..S' + vehSheets.length);
    add(p + '(2 By Destinations).xlsx', X.build([c2pth, c2svb]), 'EXCEL', 'แยกตามปลายทาง C2PTH / C2SVB');
    add(p + '(3 By Services).xlsx', X.build(vehSheets), 'EXCEL', 'แยกตามรถ (แผ่นละ 1 ขบวน S1..S' + vehSheets.length + ')');
    add(p + '(5 For PR-AERA1).xlsx', X.build([sheetPR(c, 'WB'), sheetPR(c, 'EB')]), 'EXCEL', 'ตารางสำหรับประชาสัมพันธ์ (ช่วงความถี่ + เวลาออกทุกสถานี)');
    add(p + '.falko.txt', c.m && R.code ? R.code : '', 'WEB', 'โค้ดแผนของเว็ปนี้ (เปิดกลับด้วย File > Open Script)');
    add('README.txt', '', 'WEB', 'คำอธิบายไฟล์ในชุดนี้');
    files[files.length - 1].data = readme(c, files);
    return { plan: p, files: files };
  }

  /* โฟลเดอร์ใน .zip:
   *   <แผน>/        ไฟล์ scenario ของ FALKO + VICOS (ชื่อ/รูปแบบเหมือน แผนปัจจุบัน/CHW12_120) คัดลอกทั้งโฟลเดอร์ไปใช้ใน FALKO ได้
   *   <แผน>_Excel/  ไฟล์ Excel
   *   <แผน>_Extra/  README, โค้ดแผนของเว็ป, .zug, กราฟความล่าช้า (ไม่ใช่ไฟล์ของ scenario) */
  function folderOf(pack, f) {
    if (f.group === 'EXCEL') return pack.plan + '_Excel/';
    if (f.group === 'WEB' || f.group === 'SIM') return pack.plan + '_Extra/';
    return pack.plan + '/';
  }
  /* เวลาแก้ไขไฟล์เรียงตามลำดับที่ FALKO สร้าง (ไฟล์จริง CHW12_120) ไม่งั้น FALKO ถามว่า
   * "Data Object 'Expanded Timetable' ... is not up-to-date" เพราะไฟล์ผลลัพธ์ต้องใหม่กว่าไฟล์ต้นทาง
   *   0 s  stoerungen, beschreibung, sim_to_gr*, simu_intervalle, vicos500_*   (ไฟล์ที่ไม่ขึ้นกับการสร้างตาราง)
   *   8 s  .FPL .PFD                (ตารางเชิงสัญลักษณ์ = ต้นทาง)
   *  12 s  .exp_fpl .exp_pfd         (Expand)
   *  16 s  stoerung ; 20 s .hst ; 24 s auftraege*, init_intervalle, .bup ; 32 s oper_intervalle ; 36 s .par */
  function stageOf(name) {
    var rules = [[/\.(FPL|PFD)$/, 8], [/\.exp_(fpl|pfd)$/, 12], [/^stoerung\./, 16], [/\.hst$/, 20],
                 [/^auftraege|^init_intervalle\.|\.bup$/, 24], [/^oper_intervalle\./, 32], [/\.par$/, 36]];
    for (var i = 0; i < rules.length; i++) if (rules[i][0].test(name)) return rules[i][1];
    return 0;
  }
  function zip(pack, only) {
    var t0 = Date.now() - 120000;   // เริ่มก่อนเวลาปัจจุบัน 2 นาที ให้ไฟล์ล่าสุดไม่อยู่ในอนาคต
    var list = pack.files.filter(function (f) { return !only || only[f.name]; }).map(function (f) {
      return { name: folderOf(pack, f) + f.name, data: f.data, time: new Date(t0 + stageOf(f.name) * 1000) };
    });
    return FALKO.core.zip.build(list);
  }

  return { build: build, zip: zip, folderOf: folderOf, vicosRows: function (R) { return vicosRows(ctx(R)); } };
})();
