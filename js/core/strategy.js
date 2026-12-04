/*
 * core/strategy.js  กลยุทธ์ FALKO ที่นักวางแผนใส่เอง (.par  Betriebs-Parameter / strategien)
 * ------------------------------------------------------------
 * แผนจริง 3_CHW1510851215_130 แก้ conflict ด้วยการเลื่อนเที่ยวทีละเที่ยว 146 รายการ ถ้าไม่ใช้กลยุทธ์เหล่านี้
 * ตารางดิบจะชนกันที่ PTH (06:09, 06:24, 13:29 ...) แบบเดียวกับที่ FALKO เจอก่อนใส่กลยุทธ์
 *
 * โค้ดแผน:  STRATEGY <ข้อความกลยุทธ์ FALKO โดยใช้ช่องว่างแทน \s>
 *   STRATEGY M ]11,6[ +00:01:00              เลื่อนเที่ยวที่ 6 ของรถ 11 ทั้งเที่ยว +1 นาที (ติดลบ = ออกเร็วขึ้น)
 *   STRATEGY M 11,6,BTC,HUM_CITY +00:00:30   เพิ่มเวลาวิ่งช่วง BTC -> HUM ของเที่ยวนั้น 30 วินาที (สถานีถัดไปช้าลงทั้งหมด)
 *   STRATEGY M 13,34,PTH PTH_WB              เที่ยวนั้นใช้ชานชาลา PTH_WB ที่ PTH (แทนชานชาลาหลัก)
 *   STRATEGY M 15 -00:00:30                  เลื่อนรถ 15 ทั้งวัน (ทุกเที่ยว) เร็วขึ้น 30 วินาที
 *   STRATEGY M 11;13-14,5,8 +0:01            รถ 11, 13, 14 เที่ยวที่ 5 ถึง 8
 *   กลยุทธ์อื่น (o, i, st ...) เก็บไว้เขียนกลับลง .par ตอน Export แต่ไม่มีผลกับการคำนวณในเว็ป
 *
 * การอ้างเที่ยวแบบ FALKO (คู่มือ 9.3.2 Addressing Trips):
 *   <รถ>                       ทั้งวันของรถ       <รถ>,<k>                เที่ยว k
 *   <รถ>,<k>,<สถานี>           จุดจอดสถานีนั้น      <รถ>,<k>,<m>            เที่ยว k ถึง m
 *   <รถ>,<k>,<A>,<B>           สถานี A ถึง B ในเที่ยว k (เว็ป: = เพิ่มเวลาวิ่งเข้า B, สถานีหลังจากนั้นเลื่อนตาม)
 *   <รถ>,<k>,<A>,<m> / <รถ>,<k>,<m>,<B> / <รถ>,<k>,<A>,<m>,<B>
 *   รายการรถ "1;3;7" และช่วง "2-4" ; เที่ยว "$" หรือ -1 = เที่ยวสุดท้าย
 *   "[" / "]" หน้า-ท้ายที่อยู่ = เลื่อน/ไม่เลื่อนเวลาถึงของจุดแรก, เวลาออกของจุดสุดท้าย
 *
 * เวลาเขียนแบบ FALKO h:m:s นับจากซ้าย: "+00:02" = 2 นาที, "-0:0:10" = 10 วินาที
 *   ** "-30" (ตัวเลขเดียว) = 30 ชั่วโมง ** (FALKO จริงทำแบบนี้: ตรวจจาก .bup ของ Mawin_Test_1
 *   "M 15 -30" ย้ายรถ 15 ทั้งวันไป -108000 วินาที = หายออกจากตาราง conflict จึงหายแบบหลอก ๆ) -> เว็ปทำเหมือนกันแต่เตือน
 *
 * เลขเที่ยวนับแบบ FALKO (.hst): ทุกเที่ยวของรถคันนั้นเรียงตามเวลา โดยเที่ยวออก depot นับเป็น 2 เที่ยว
 * (FALKO แยกเป็น DP1->L0 ถึง MAS แล้ว L1 MAS->PTH) ; เลขรถ = 10 + ลำดับรถ (11, 12 ...)
 */
FALKO.core.strategy = (function () {
  var T = FALKO.core.time;

  function code(name) { return String(name || '').replace(/_(CITY|EXPRESS)$/i, '').toUpperCase(); }
  /* เวลาในกลยุทธ์ FALKO = h:m:s นับจากซ้าย ("+00:02" = 2 นาที, "-30" = 30 ชั่วโมง) */
  function secs(v) {
    var s = String(v), neg = /^-/.test(s), p = s.replace(/^[+-]/, '').split(':').map(Number);
    if (!p.length || p.some(isNaN) || p.length > 3) return NaN;
    var d = p[0] * 3600 + (p[1] || 0) * 60 + (p[2] || 0);
    return neg ? -d : d;
  }
  function isTime(v) { return /^[+-]?\d+(:\d+){0,2}$/.test(String(v)); }
  function trainList(s) {
    var out = [];
    String(s).split(';').forEach(function (x) {
      var m = /^(\d+)-(\d+)$/.exec(x);
      if (m) { for (var i = +m[1]; i <= +m[2]; i++) out.push(i); }
      else if (/^\d+$/.test(x)) out.push(+x);
    });
    return out;
  }

  /* ข้อความ -> { kind, trains[], veh, k, ... }
   *   kind: SHIFT (เลื่อนทั้งเที่ยว/ช่วงเที่ยว), SEG (เวลาวิ่งช่วง A->B), PLAT (ชานชาลา), SET (เวลาออกจุดแรก), DWELL (dw=), OTHER */
  function parseOne(text) {
    var tk = String(text).trim().split(/\s+/);
    if (!/^[Mm]$/.test(tk[0]) || tk.length < 2) return { kind: 'OTHER' };
    var addr = tk[1], open = addr[0] !== ']', close = addr[addr.length - 1] !== '[';
    addr = addr.replace(/^[\[\]]/, '').replace(/[\[\]]$/, '');
    var p = addr.split(','), trains = trainList(p[0]);
    if (!trains.length) return { kind: 'OTHER' };
    function tripNo(x) { return x === '$' ? -1 : /^-?\d+$/.test(x) ? +x : null; }
    var rest = p.slice(1), a = { trains: trains, veh: trains[0], open: open, close: close, M: tk[0] === 'M' };
    // รูปแบบที่อยู่ 1-8
    if (!rest.length) a.whole = true;
    else {
      a.k = tripNo(rest[0]);
      if (a.k == null) return { kind: 'OTHER' };
      var r1 = rest[1], r2 = rest[2], r3 = rest[3];
      if (r1 == null) { a.k2 = a.k; }
      else if (tripNo(r1) != null) { a.k2 = tripNo(r1); if (r2 != null) a.stB = code(r2); }
      else {
        a.stA = code(r1);
        if (r2 == null) { a.k2 = a.k; a.single = true; }
        else if (tripNo(r2) != null) { a.k2 = tripNo(r2); if (r3 != null) a.stB = code(r3); }
        else { a.k2 = a.k; a.stB = code(r2); }
      }
    }
    a.args = tk.slice(2);
    var t = a.args.filter(isTime)[0], plat = a.args.filter(function (x) { return /^[A-Za-z]/.test(x) && !/^dw=/i.test(x); })[0];
    var dw = a.args.filter(function (x) { return /^dw=/i.test(x); })[0];
    if (t != null) {
      a.sec = secs(t); a.rel = /^[+-]/.test(t);
      a.kind = !a.rel ? 'SET' : (a.stA && a.stB && a.k === a.k2 ? 'SEG' : 'SHIFT');
    } else if (plat && a.single) { a.kind = 'PLAT'; a.st = a.stA; a.plat = plat; }
    else if (dw) { a.kind = 'DWELL'; a.dw = parseInt(dw.slice(3), 10); }
    else return { kind: 'OTHER' };
    if (a.kind === 'PLAT' && t != null) a.plat = plat;
    if (a.single) a.st = a.stA;
    a.a = a.stA; a.b = a.stB;
    return a;
  }

  /* รายการเที่ยวของรถแบบนับเลข FALKO (index 1..n) */
  function falkoRuns(v) {
    var out = [null];
    v.runs.forEach(function (r) {
      out.push(r);
      if (r.type === 'PULL_OUT' && r.stops[0] && r.stops[0].depot) out.push(r);
    });
    return out;
  }

  function shiftStops(r, from, sec, to, keepFirstArr, keepLastDep) {
    to = to == null ? r.stops.length - 1 : to;
    for (var i = from; i <= to; i++) {
      var s = r.stops[i];
      if (s.arr != null && !(i === from && keepFirstArr)) s.arr += sec;
      if (s.dep != null && !(i === to && keepLastDep)) s.dep += sec;
    }
    if (r.stops[0].dep != null) r.dep = r.stops[0].dep;
    var last = r.stops[r.stops.length - 1];
    if (last.arr != null) r.arr = last.arr;
  }
  function idxOf(r, st, after) {
    for (var i = after || 0; i < r.stops.length; i++) if (r.stops[i].st === st) return i;
    return -1;
  }

  /* ช่วงจุดจอดที่ถูกอ้าง -> [{ r, i, j }] (ไม่ซ้ำ run) */
  function resolve(list, a) {
    var n = list.length - 1, out = [], seen = [];
    if (a.whole) { list.forEach(function (r) { if (r && seen.indexOf(r) < 0) { seen.push(r); out.push({ r: r, i: 0, j: r.stops.length - 1 }); } }); return out; }
    var k1 = a.k < 0 ? n + 1 + a.k : a.k, k2 = a.k2 < 0 ? n + 1 + a.k2 : a.k2;
    if (!list[k1] || !list[k2] || k2 < k1) return null;
    for (var k = k1; k <= k2; k++) {
      var r = list[k]; if (seen.indexOf(r) >= 0) continue; seen.push(r);
      var i = 0, j = r.stops.length - 1;
      if (k === k1 && a.stA) { i = idxOf(r, a.stA); if (i < 0) return null; }
      if (k === k2 && a.stB) { j = idxOf(r, a.stB, k === k1 ? i : 0); if (j < 0) return null; }
      if (a.single) j = i;
      out.push({ r: r, i: i, j: j });
    }
    return out;
  }

  /* ใช้กลยุทธ์กับตารางหลัง Vehicle Scheduling ; คืน { applied, warnings } */
  function apply(model, sched) {
    var res = { applied: 0, warnings: [] };
    if (!model.strategies || !model.strategies.length || !sched) return res;
    var byVeh = {};
    sched.vehicles.forEach(function (v) { byVeh[10 + v.idx] = falkoRuns(v); });
    var touched = [];
    model.strategies.forEach(function (s) {
      var st = parseOne(s.text);
      if (st.kind === 'OTHER') return;
      if ((st.kind === 'SHIFT' || st.kind === 'SEG' || st.kind === 'SET') && isNaN(st.sec)) { res.warnings.push({ line: s.line, msg: 'STRATEGY ' + s.text + ': อ่านเวลาไม่ได้' }); return; }
      if ((st.kind === 'SHIFT' || st.kind === 'SEG') && Math.abs(st.sec) >= 3600 && !/:/.test(st.args.filter(isTime)[0])) {
        res.warnings.push({ line: s.line, kind: 'STRATEGY_HOURS', msg: 'STRATEGY ' + s.text + ': FALKO อ่านเวลา "' + st.args.filter(isTime)[0] + '" เป็น ' + (st.sec / 3600) +
          ' ชั่วโมง (เวลานับ ชั่วโมง:นาที:วินาที จากซ้าย) รถ ' + st.trains.join(', ') + ' จึงถูกย้ายออกนอกวันและหายจากการตรวจ conflict (FALKO จริงก็เป็นแบบนี้)' +
          ' -> ถ้าต้องการ ' + Math.abs(st.sec / 3600) + ' วินาที ให้เขียน ' + (st.sec < 0 ? '-' : '+') + '00:00:' + T.pad(Math.abs(st.sec / 3600)) });
      }
      var ok = false;
      st.trains.forEach(function (veh) {
        var list = byVeh[veh], parts = list && resolve(list, st);
        if (!parts || !parts.length) {
          res.warnings.push({ line: s.line, msg: 'STRATEGY ' + s.text + ': ไม่มีรถ ' + veh + (st.whole ? '' : ' เที่ยวที่ ' + st.k + (st.stA ? ' สถานี ' + st.stA : '') + (st.stB ? ' / ' + st.stB : '')) + ' ในตารางนี้ (เลขเที่ยวนับแบบ FALKO) จึงไม่ได้ใช้' });
          return;
        }
        parts.forEach(function (x, n) {
          var r = x.r;
          if (st.kind === 'SHIFT') shiftStops(r, x.i, st.sec, x.j, n === 0 && !st.open && x.i > 0, n === parts.length - 1 && !st.close);
          else if (st.kind === 'SEG') shiftStops(r, x.j, st.sec);   // เพิ่มเวลาวิ่งเข้า B: B และสถานีหลังจากนั้นเลื่อนตาม (คาลิเบรตกับแผนจริง)
          else if (st.kind === 'SET') {
            if (n > 0) return;
            var s0 = r.stops[x.i], cur = s0.dep != null ? s0.dep : s0.arr;
            shiftStops(r, x.i, st.sec - cur);
          } else if (st.kind === 'DWELL') {
            var sp = r.stops[x.i]; if (sp.arr == null || sp.dep == null || isNaN(st.dw)) return;
            var d = st.dw - (sp.dep - sp.arr); sp.dep += d; if (x.i + 1 < r.stops.length) shiftStops(r, x.i + 1, d);
          } else if (st.kind === 'PLAT') { r.platAt = r.platAt || {}; r.platAt[st.st] = st.plat; }
          if (st.plat && st.kind !== 'PLAT' && st.single) { r.platAt = r.platAt || {}; r.platAt[st.st] = st.plat; }
          r.strategy = (r.strategy || []).concat([s.text]);
          if (touched.indexOf(r) < 0) touched.push(r);
        });
        ok = true;
      });
      if (ok) res.applied++;
    });
    if (touched.length) {
      sched.vehicles.forEach(function (v) { if (v.runs.length) { v.firstOut = v.runs[0].dep; v.lastIn = v.runs[v.runs.length - 1].arr; } });
      if (sched.allRuns) sched.allRuns.sort(function (a, b) { return a.dep - b.dep; });
    }
    return res;
  }

  /* ข้อความ strategien ของ .par -> บรรทัด STRATEGY (เฉพาะ M/m ; ตัด comment "\#...") */
  function fromPar(parText) {
    var m = /\nstrategien \{ ([^\r\n]*)\}/.exec(String(parText));
    if (!m) return [];
    return m[1].split(' ').filter(function (x) { return /^[Mm]\\s/.test(x); }).map(function (x) { return x.replace(/\\s/g, ' ').trim(); });
  }

  return { apply: apply, parseOne: parseOne, falkoRuns: falkoRuns, fromPar: fromPar, secs: secs };
})();
