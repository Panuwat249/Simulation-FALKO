/*
 * core/speedProfile.js  คำนวณการวิ่งของรถตาม Speed Profile (ไม่แตะ DOM)
 * ------------------------------------------------------------
 *   limitAt(ch, dir, ctx)                 ความเร็วจำกัด (km/h) ณ chainage ch (รวม siding และ TSR)
 *   run(fromCh, toCh, dir, opts)          จำลองวิ่งจากจอดถึงจอด -> { time s, pts:[{ch, v km/h, lim km/h, t}] }
 *       opts = { tt: ชนิดรถ, nodeType, stopFrom, stopTo (รหัสสถานี), tsrs: [...], dx }
 *   factor(model, from, to, dir, nodeType)  สัดส่วนเวลาวิ่ง (รถ/TSR ปัจจุบัน) / (city_line_130 ไม่มี TSR)
 *       ใช้คูณเวลาวิ่งจาก vicos500_stt -> แผนจริงยังได้เวลาเดิมทุกวินาที แต่เปลี่ยนรถ/ใส่ TSR แล้วเวลาเปลี่ยนตามฟิสิกส์
 *
 * แบบจำลอง (เหมือนหลักการ ATP / LZB):
 *   - ความเร็วจำกัดมีผลกับทั้งขบวน: ความเร็วสูงขึ้นได้เมื่อท้ายขบวน (204 m) พ้นช่วงจำกัดแล้ว
 *   - เร่งตามกราฟความเร่ง (ลดลงตามความเร็ว) และความชัน (g × ‰)
 *   - เบรกล่วงหน้าด้วยความหน่วงคงที่ (0.7 m/s²) ให้ถึงช่วงจำกัด/จุดจอดพอดี
 */
FALKO.core.speedProfile = (function () {
  var SP = function () { return FALKO.data.speedProfile; };
  var G = 9.81;

  function segAt(table, ch) {
    for (var i = 0; i < table.length; i++) if (ch >= table[i][0] && ch < table[i][1]) return table[i];
    return null;
  }
  /* siding ที่ใช้เมื่อเริ่ม/จอดที่สถานีนั้น */
  function sidingFor(code, dir, nodeType) {
    if (code === 'HUM' && nodeType !== 'express') return 'HUM_CITY_' + dir;
    if (code === 'SVB' && nodeType !== 'express') return 'SVB_CITY_' + dir;
    if (code === 'MAS' && nodeType === 'express') return 'MAS_EXPRESS_' + dir;
    return null;
  }
  function limitAt(ch, dir, ctx) {
    var sp = SP(), lim = 160, grad = 0;
    var main = segAt(sp.main[dir], ch);
    if (main) { lim = main[3]; grad = main[2]; }
    (ctx.sidings || []).forEach(function (sd) {
      var s = segAt(sp.sidings[sd] || [], ch); if (s) { lim = s[3]; grad = s[2]; }
    });
    (ctx.tsrs || []).forEach(function (t) {
      if ((t.dir === 'BOTH' || t.dir === dir) && ch >= Math.min(t.from, t.to) && ch <= Math.max(t.from, t.to)) lim = Math.min(lim, t.speed);
    });
    return { lim: lim, grad: grad };
  }

  function accelAt(vKmh, tt) {
    var c = SP().accelCurve, a;
    if (vKmh >= c[c.length - 1][0]) a = c[c.length - 1][1] * c[c.length - 1][0] / Math.max(vKmh, 1);   // ช่วงกำลังคงที่ a ∝ 1/v
    else {
      a = c[0][1];
      for (var i = 1; i < c.length; i++) if (vKmh < c[i][0]) { var p = c[i - 1], q = c[i]; a = p[1] + (q[1] - p[1]) * (vKmh - p[0]) / (q[0] - p[0]); break; }
    }
    var scale = tt && tt.accel ? tt.accel / FALKO.data.refAccel : 1;
    return a * scale;
  }

  /* จำลองวิ่งจาก fromCh ไป toCh (จอดทั้งสองข้าง) */
  function run(fromCh, toCh, dir, opts) {
    opts = opts || {};
    var sp = SP(), tt = opts.tt || FALKO.data.trainTypes.city_line_130;
    var dx = opts.dx || 2, L = Math.abs(toCh - fromCh), n = Math.max(1, Math.ceil(L / dx)), step = L / n, sgn = toCh >= fromCh ? 1 : -1;
    var vmaxT = tt.vmaxMs * 3.6, decel = tt.decel || sp.train.decel, len = tt.lengthM || sp.train.length;
    // opts.sidings = [siding ต้นทาง, siding ปลายทาง] จากชานชาลาที่ลากจริง (null = รางหลัก) ; ไม่ระบุ = ตามชนิดสาย
    var sds = opts.sidings || [sidingFor(opts.stopFrom, dir, opts.nodeType), sidingFor(opts.stopTo, dir, opts.nodeType)];
    var ctx = { sidings: sds.filter(Boolean), tsrs: opts.tsrs || [] };
    var ch = new Float64Array(n + 1), lim = new Float64Array(n + 1), grad = new Float64Array(n + 1);
    for (var i = 0; i <= n; i++) { ch[i] = fromCh + sgn * i * step; var l = limitAt(ch[i], dir, ctx); lim[i] = Math.min(l.lim, vmaxT); grad[i] = l.grad; }
    // ท้ายขบวน: ความเร็วจำกัดใช้ค่าต่ำสุดในช่วง [หัว - ความยาวขบวน, หัว]
    var eff = new Float64Array(n + 1), w = Math.round(len / step), dq = [];
    for (i = 0; i <= n; i++) {
      while (dq.length && lim[dq[dq.length - 1]] >= lim[i]) dq.pop();
      dq.push(i);
      while (dq[0] < i - w) dq.shift();
      eff[i] = lim[dq[0]];
    }
    // forward (เร่ง) / backward (เบรก) ในหน่วย m/s
    var v = new Float64Array(n + 1); v[0] = 0;
    for (i = 0; i < n; i++) {
      var vk = v[i] * 3.6, a = accelAt(vk, tt) - G * grad[i] / 1000;
      var nv = Math.sqrt(Math.max(0, v[i] * v[i] + 2 * a * step));
      v[i + 1] = Math.min(nv, eff[i + 1] / 3.6);
    }
    v[n] = 0;
    for (i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * decel * step));
    // เวลา
    var t = 0, pts = opts.withPts ? [] : null, every = Math.max(1, Math.round(20 / step));
    for (i = 0; i < n; i++) {
      var avg = (v[i] + v[i + 1]) / 2;
      t += avg > 0.05 ? step / avg : Math.sqrt(2 * step / Math.max(0.1, accelAt(0, tt)));
      if (pts && i % every === 0) pts.push({ ch: ch[i], v: v[i] * 3.6, lim: eff[i], t: t });
    }
    if (pts) pts.push({ ch: ch[n], v: 0, lim: eff[n], t: t });
    return { time: t * (1 + sp.train.reservePct / 100), pts: pts, length: L };
  }

  /* ---------- ตัวคูณเวลาวิ่งสำหรับ expand.js ---------- */
  var cache = {};
  function chOf(code) { return SP().stations[code]; }
  function tsrList(model) { return (model && model.tsrs) || []; }
  /* sids (ไม่บังคับ) = [siding ต้นทาง, siding ปลายทาง] เมื่อผู้ใช้ลากเส้นทางเอง (LINEDEF VIA)
   * ค่าฐานยังคิดจาก siding ตามชนิดสาย เพื่อให้เวลาเทียบกับ stt ของ FALKO ได้ */
  function factor(model, fromCode, toCode, dir, nodeType, sids) {
    var tt = FALKO.core.expand.trainType(model);
    if (tt.runFactor) return tt.runFactor;
    var a = chOf(fromCode), b = chOf(toCode);
    if (a == null || b == null) return 1;
    var tsrs = tsrList(model).filter(function (t) { return (t.dir === 'BOTH' || t.dir === dir) && Math.max(t.from, t.to) >= Math.min(a, b) && Math.min(t.from, t.to) <= Math.max(a, b); });
    var keyT = [tt.vmaxMs, tt.accel, tt.decel, tt.lengthM].join(',');
    var k0 = [fromCode, toCode, dir, nodeType].join('|');
    var k1 = k0 + '|' + keyT + '|' + tsrs.map(function (t) { return [t.from, t.to, t.speed, t.dir].join(':'); }).join(';') + (sids ? '|S' + sids.join('/') : '');
    if (cache[k1] != null) return cache[k1];
    var base = cache[k0] != null ? cache[k0] : (cache[k0] = run(a, b, dir, { stopFrom: fromCode, stopTo: toCode, nodeType: nodeType }).time);
    var cur = run(a, b, dir, { tt: tt, stopFrom: fromCode, stopTo: toCode, nodeType: nodeType, tsrs: tsrs, sidings: sids || null }).time;
    return (cache[k1] = cur / base);
  }

  /* chainage (m) -> แผนผัง x : ใช้ตำแหน่งชานชาลาจริงเป็นจุดยึด (piecewise linear) */
  function chainageToX(ch) {
    var g = FALKO.core.topology.build(), st = SP().stations, pts = [[0, 0]];
    Object.keys(st).forEach(function (code) {
      var pn = FALKO.core.topology.platformName(code, 'EB', 'main'), p = pn && g.plats[pn];
      if (p) pts.push([st[code], g.nodes[p.mid][0]]);
    });
    pts.sort(function (a, b) { return a[0] - b[0]; });
    pts.push([SP().end, 1000000]);
    for (var i = 1; i < pts.length; i++) if (ch <= pts[i][0]) { var p0 = pts[i - 1], p1 = pts[i]; return p0[1] + (p1[1] - p0[1]) * (ch - p0[0]) / Math.max(1e-6, p1[0] - p0[0]); }
    return 1000000;
  }
  function xToChainage(x) {
    var lo = 0, hi = SP().end;
    for (var k = 0; k < 40; k++) { var mid = (lo + hi) / 2; if (chainageToX(mid) < x) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function fmtCh(m) { m = Math.max(0, m); var km = Math.floor(m / 1000), r = m - km * 1000; return km + '+' + (r < 100 ? (r < 10 ? '00' : '0') : '') + r.toFixed(3); }
  function parseCh(s) {
    s = String(s).trim();
    var m = /^(\d+)\+(\d+(?:\.\d+)?)$/.exec(s); if (m) return +m[1] * 1000 + +m[2];
    if (/^\d+(\.\d+)?$/.test(s)) { var v = +s; return v < 100 ? v * 1000 : v; }   // < 100 ถือเป็น กม.
    return NaN;
  }

  return { limitAt: limitAt, run: run, factor: factor, accelAt: accelAt, sidingFor: sidingFor, chainageToX: chainageToX, xToChainage: xToChainage,
           fmtCh: fmtCh, parseCh: parseCh, clearCache: function () { cache = {}; } };
})();
