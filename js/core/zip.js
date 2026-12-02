/*
 * core/zip.js  สร้างไฟล์ .zip ในเบราว์เซอร์ (ไม่ใช้ library ภายนอก, ไม่บีบอัด = STORE)
 * ------------------------------------------------------------
 *   var bytes = FALKO.core.zip.build([{ name: 'folder/a.txt', data: 'ข้อความ' | Uint8Array }]);
 *   -> Uint8Array ของไฟล์ zip (เปิดด้วย Windows Explorer / 7-Zip ได้)
 * ชื่อไฟล์เข้ารหัส UTF-8 (ตั้ง flag bit 11) จึงใช้ชื่อภาษาไทยได้
 * ใช้ทั้งทำ zip ของชุด export และทำไฟล์ .xlsx (xlsx คือ zip ของ XML)
 */
FALKO.core.zip = (function () {
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str)), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  function dosTime(d) {
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
      date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    };
  }

  /* f.time (Date, ไม่บังคับ) = เวลาแก้ไขของไฟล์นั้น ; FALKO ตรวจว่าไฟล์ผลลัพธ์ใหม่กว่าไฟล์ต้นทาง (ความละเอียด zip = 2 วินาที) */
  function build(files, when) {
    var dt0 = dosTime(when || new Date());
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var dt = f.time ? dosTime(f.time) : dt0;
      var name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dt.time, true); lh.setUint16(12, dt.date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dt.time, true); ch.setUint16(14, dt.date, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var total = all.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  /* อ่านรายชื่อไฟล์ใน zip (ใช้ในชุดทดสอบ) */
  function list(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [], p = 0;
    while (p + 30 <= u8.length && dv.getUint32(p, true) === 0x04034b50) {
      var n = dv.getUint16(p + 26, true), x = dv.getUint16(p + 28, true), size = dv.getUint32(p + 18, true);
      var name = new TextDecoder().decode(u8.subarray(p + 30, p + 30 + n));
      // time = ค่า DOS (วันที่ << 16 | เวลา) เทียบลำดับก่อน-หลังได้
      out.push({ name: name, size: size, crc: dv.getUint32(p + 14, true), time: dv.getUint16(p + 12, true) * 65536 + dv.getUint16(p + 10, true), data: u8.subarray(p + 30 + n + x, p + 30 + n + x + size) });
      p += 30 + n + x + size;
    }
    return out;
  }

  return { build: build, list: list, crc32: crc32, utf8: utf8 };
})();
