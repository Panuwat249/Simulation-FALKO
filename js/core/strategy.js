/*
 * core/strategy.js  กลยุทธ์ FALKO ที่นักวางแผนใส่เอง (.par  Betriebs-Parameter / strategien)
 * ------------------------------------------------------------
 * แผนจริง 3_CHW1510851215_130 แก้ conflict ด้วยการเลื่อนเที่ยวทีละเที่ยว 139 รายการ ถ้าไม่ใช้กลยุทธ์เหล่านี้
 * ตารางดิบจะชนกันที่ PTH (06:09, 06:24, 13:29 ...) แบบเดียวกับที่ FALKO เจอก่อนใส่กลยุทธ์
 *
 * โค้ดแผน:  STRATEGY <ข้อความกลยุทธ์ FALKO โดยใช้ช่องว่างแทน \s>
 *   STRATEGY M ]11,6[ +00:01:00              เลื่อนเที่ยวที่ 6 ของรถ 11 ทั้งเที่ยว +1 นาที (ติดลบ = ออกเร็วขึ้น)
 *   STRATEGY M 11,6,BTC,HUM_CITY +00:00:30   เพิ่มเวลาวิ่งช่วง BTC -> HUM ของเที่ยวนั้น 30 วินาที (สถานีถัดไปช้าลงทั้งหมด)
 *   STRATEGY M 13,34,PTH PTH_WB              เที่ยวนั้นใช้ชานชาลา PTH_WB ที่ PTH (แทนชานชาลาหลัก)
 *   กลยุทธ์อื่น (o, i, st ...) เก็บไว้เขียนกลับลง .par ตอน Export แต่ไม่มีผลกับการคำนวณในเว็ป
 *
 * เลขเที่ยวนับแบบ FALKO (.hst): ทุกเที่ยวของรถคันนั้นเรียงตามเวลา โดยเที่ยวออก depot นับเป็น 2 เที่ยว
 * (FALKO แยกเป็น DP1->L0 ถึง MAS แล้ว L1 MAS->PTH) ; เลขรถ = 10 + ลำดับรถ (11, 12 ...)
 */
FALKO.core.strategy = (function () {
  var T = FALKO.core.time;

  function code(name) { return String(name || '').replace(/_(CITY|EXPRESS)$/i, '').toUpperCase(); }
  /* เวลาในกลยุทธ์ FALKO = hh:mm:ss หรือ hh:mm ("+00:02" = 2 นาที) */
  function secs(v) {
    var neg = /^-/.test(v), p = String(v).replace(/^[+-]/, '').split(':').map(Number);
    if (p.some(isNaN) || p.length < 2 || p.length > 3) return NaN;
    var d = p[0] * 3600 + p[1] * 60 + (p[2] || 0);
    return neg ? -d : d;
  }

  /* ข้อความ -> { kind: 'SHIFT'|'SEG'|'PLAT'|'OTHER', veh, k, ... } */
  function parseOne(text) {
    var tk = String(text).trim().split(/\s+/);
    if (tk[0] !== 'M' || tk.length < 3) return { kind: 'OTHER' };
    var m = /^\](\d+),(\d+)[\[\]]$/.exec(tk[1]);   // ]v,k[ และ ]v,k] (พบในไฟล์จริง) = เลื่อนทั้งเที่ยว
    if (m) return { kind: 'SHIFT', veh: +m[1], k: +m[2], sec: secs(tk[2]) };
    var p = tk[1].split(',');
    if (p.length === 4 && /^\d+$/.test(p[0])) return { kind: 'SEG', veh: +p[0], k: +p[1], a: code(p[2]), b: code(p[3]), sec: secs(tk[2]) };
    if (p.length === 3 && /^\d+$/.test(p[0])) return { kind: 'PLAT', veh: +p[0], k: +p[1], st: code(p[2]), plat: tk[2] };
    return { kind: 'OTHER' };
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

  function shiftStops(r, from, sec) {
    for (var i = from; i < r.stops.length; i++) {
      var s = r.stops[i];
      if (s.arr != null) s.arr += sec;
      if (s.dep != null) s.dep += sec;
    }
    r.arr += sec;
    if (from === 0) r.dep += sec;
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
      var list = byVeh[st.veh], r = list && list[st.k];
      if (!r) { res.warnings.push({ line: s.line, msg: 'STRATEGY ' + s.text + ': ไม่มีรถ ' + st.veh + ' เที่ยวที่ ' + st.k + ' ในตารางนี้ (เลขเที่ยวนับแบบ FALKO) จึงไม่ได้ใช้' }); return; }
      if ((st.kind === 'SHIFT' || st.kind === 'SEG') && isNaN(st.sec)) { res.warnings.push({ line: s.line, msg: 'STRATEGY ' + s.text + ': อ่านเวลาไม่ได้' }); return; }
      if (st.kind === 'SHIFT') shiftStops(r, 0, st.sec);
      else if (st.kind === 'SEG') {
        var ia = -1, ib = -1;
        r.stops.forEach(function (x, i) { if (x.st === st.a && ia < 0) ia = i; if (x.st === st.b && ia >= 0 && ib < 0 && i > ia) ib = i; });
        if (ia < 0 || ib < 0) { res.warnings.push({ line: s.line, msg: 'STRATEGY ' + s.text + ': เที่ยว ' + r.trainId + ' ไม่ได้วิ่ง ' + st.a + ' -> ' + st.b }); return; }
        shiftStops(r, ib, st.sec);
      } else if (st.kind === 'PLAT') {
        r.platAt = r.platAt || {}; r.platAt[st.st] = st.plat;
      }
      r.strategy = (r.strategy || []).concat([s.text]);
      if (touched.indexOf(r) < 0) touched.push(r);
      res.applied++;
    });
    if (touched.length && sched.allRuns) sched.allRuns.sort(function (a, b) { return a.dep - b.dep; });
    return res;
  }

  /* ข้อความ strategien ของ .par -> บรรทัด STRATEGY (เฉพาะ M ; ตัด comment "\#...") */
  function fromPar(parText) {
    var m = /\nstrategien \{ ([^\r\n]*)\}/.exec(String(parText));
    if (!m) return [];
    return m[1].split(' ').filter(function (x) { return /^M\\s/.test(x); }).map(function (x) { return x.replace(/\\s/g, ' ').trim(); });
  }

  return { apply: apply, parseOne: parseOne, falkoRuns: falkoRuns, fromPar: fromPar };
})();
