/*
 * core/time.js
 * ------------------------------------------------------------
 * เวลาทั้งหมดในระบบเก็บเป็น "วินาทีนับจากเที่ยงคืน" (เหมือนไฟล์ .exp_fpl ของ FALKO)
 * เกิน 24:00 ได้ เช่น 24:10 = 87000 (เที่ยวรถหลังเที่ยงคืน)
 */
FALKO.core.time = (function () {
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* "HH:MM" | "HH:MM:SS" | "H:MM" -> วินาที  (คืน NaN ถ้ารูปแบบผิด) */
  function parseClock(str) {
    var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(str).trim());
    if (!m) return NaN;
    var h = +m[1], mi = +m[2], s = m[3] ? +m[3] : 0;
    if (mi > 59 || s > 59 || h > 30) return NaN;
    return h * 3600 + mi * 60 + s;
  }

  /* ระยะเวลา: "9:00" (นาที:วินาที) | "9m" | "540s" | "540" (วินาที) | "1h" -> วินาที */
  function parseDuration(str) {
    str = String(str).trim().toLowerCase();
    var m;
    if ((m = /^(\d+):(\d{2})$/.exec(str))) return +m[1] * 60 + +m[2];
    if ((m = /^(\d+(?:\.\d+)?)\s*(min|m)$/.exec(str))) return Math.round(+m[1] * 60);
    if ((m = /^(\d+(?:\.\d+)?)\s*h$/.exec(str))) return Math.round(+m[1] * 3600);
    if ((m = /^(\d+(?:\.\d+)?)\s*s?$/.exec(str))) return Math.round(+m[1]);
    return NaN;
  }

  /* วินาที -> "HH:MM:SS" */
  function fmt(sec, withSec) {
    if (sec == null || isNaN(sec)) return '';
    sec = Math.round(sec);
    var neg = sec < 0; if (neg) sec = -sec;
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var out = pad(h) + ':' + pad(m) + (withSec === false ? '' : ':' + pad(s));
    return (neg ? '-' : '') + out;
  }

  /* วินาที -> "M:SS" (สำหรับ headway/ระยะเวลา) */
  function fmtDur(sec) {
    if (sec == null || isNaN(sec)) return '';
    sec = Math.round(sec);
    var neg = sec < 0; if (neg) sec = -sec;
    return (neg ? '-' : '') + Math.floor(sec / 60) + ':' + pad(sec % 60);
  }

  /* เวลาแบบที่กรอกในหน้าต่าง FALKO "Input: Trip": "7" | "9:30" | "7:40:30" -> วินาที */
  function parseFalkoClock(str) {
    str = String(str).trim();
    if (/^\d{1,2}$/.test(str)) return +str * 3600;
    if (/^\d{1,2}:\d{2}$/.test(str) || /^\d{1,2}:\d{2}:\d{2}$/.test(str)) return parseClock(str);
    return NaN;
  }
  /* วินาที -> "7" | "9:30" | "7:40:30" (รูปแบบสั้นแบบ FALKO) */
  function fmtFalkoClock(sec) {
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (!m && !s) return String(h);
    return h + ':' + pad(m) + (s ? ':' + pad(s) : '');
  }

  return { parseClock: parseClock, parseDuration: parseDuration, fmt: fmt, fmtDur: fmtDur, pad: pad,
           parseFalkoClock: parseFalkoClock, fmtFalkoClock: fmtFalkoClock };
})();
