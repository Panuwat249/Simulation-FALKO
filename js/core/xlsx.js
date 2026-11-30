/*
 * core/xlsx.js  สร้างไฟล์ Excel (.xlsx) แบบง่าย (ใช้ core/zip.js)
 * ------------------------------------------------------------
 *   var bytes = FALKO.core.xlsx.build([
 *     { name: 'S1', rows: [['Train ID', 'Arrive'], ['100102', { t: 16200 }]], widths: [12, 10], freeze: 3 }
 *   ]);
 * ค่าในเซลล์:
 *   string            -> ข้อความ
 *   number            -> ตัวเลข
 *   { t: วินาที }      -> เวลา (เก็บเป็นเศษส่วนของวันเหมือนไฟล์ Excel ของ FALKO, แสดง h:mm:ss)
 *   { v: n, b: true } -> ตัวเลข/ข้อความตัวหนา (ใช้หัวตาราง)
 *   null / ''         -> ว่าง
 */
FALKO.core.xlsx = (function () {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function col(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  function sheetXml(sh) {
    var rows = sh.rows.map(function (r, ri) {
      var cells = [];
      r.forEach(function (v, ci) {
        if (v == null || v === '') return;
        var ref = col(ci) + (ri + 1), bold = v && v.b, val = v && typeof v === 'object' && 'v' in v ? v.v : v;
        if (v && typeof v === 'object' && 't' in v) {
          if (v.t == null || isNaN(v.t)) return;
          cells.push('<c r="' + ref + '" s="1"><v>' + (v.t / 86400) + '</v></c>');
        } else if (typeof val === 'number' && isFinite(val)) {
          cells.push('<c r="' + ref + '"' + (bold ? ' s="2"' : '') + '><v>' + val + '</v></c>');
        } else {
          cells.push('<c r="' + ref + '" t="inlineStr"' + (bold ? ' s="2"' : '') + '><is><t xml:space="preserve">' + esc(val) + '</t></is></c>');
        }
      });
      return '<row r="' + (ri + 1) + '">' + cells.join('') + '</row>';
    });
    var pane = sh.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    var cols = sh.widths ? '<cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      pane + cols + '<sheetData>' + rows.join('') + '</sheetData></worksheet>';
  }

  function build(sheets) {
    var Z = FALKO.core.zip, files = [];
    var names = sheets.map(function (s, i) { return esc(String(s.name || 'Sheet' + (i + 1)).replace(/[\\\/\?\*\[\]:]/g, '_').slice(0, 31)); });
    files.push({ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' });
    files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map(function (n, i) { return '<sheet name="' + n + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    // style 0 = ปกติ, 1 = เวลา h:mm:ss (numFmt 21), 2 = ตัวหนา
    files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="21" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '</styleSheet>' });
    sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s) }); });
    return Z.build(files);
  }

  return { build: build, col: col };
})();
