/*
 * ui/dialogs/tsr.js  Simulation > Speed Restrictions (TSR)  (= Slow speed sections ใน FALKO)
 * ------------------------------------------------------------
 * รายการ TSR ในแผน + เพิ่ม/ลบ ; บันทึกเป็นคำสั่งในโค้ดแผน:
 *   TSR <chainage จาก> <chainage ถึง> <km/h> [EB|WB|BOTH] [NOTE ข้อความ]
 * TSR มีผลกับเวลาวิ่ง (คำนวณตาม Speed Profile) และแสดงเป็นกรอบแดงบนแผนผังราง
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.tsr = (function () {
  var D = FALKO.ui.dom, h = D.h, SP = function () { return FALKO.core.speedProfile; };
  var app;
  function init(a) { app = a; }

  function removeLine(text, n) { var l = text.split(/\r?\n/); l.splice(n - 1, 1); return l.join('\n'); }

  function open() {
    var m = app.getResult().model; if (!m) return;
    var list = h('div', { style: 'display:grid;gap:6px' });
    if (!m.tsrs.length) list.appendChild(D.msgItem('ok', 'ยังไม่มี TSR ในแผนนี้'));
    m.tsrs.slice().sort(function (a, b) { return b.srcLine - a.srcLine; }).forEach(function (t) {
      list.appendChild(h('div', { class: 'msg warning' }, [D.icon('warn'),
        h('span', { style: 'flex:1', text: 'CH ' + SP().fmtCh(t.from) + ' - ' + SP().fmtCh(t.to) + '  ' + t.speed + ' km/h  ทิศ ' + t.dir + (t.note ? '  (' + t.note + ')' : '') + '  [บรรทัด ' + t.srcLine + ']' }),
        h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: function () { dlg.close(); app.applyCode(removeLine(app.getCode(), t.srcLine), 'ลบ TSR'); } }, [D.icon('trash'), 'ลบ'])]));
    });
    var fromI = h('input', { class: 'input', placeholder: '24+900' }), toI = h('input', { class: 'input', placeholder: '25+500' }), spI = h('input', { class: 'input', value: '60', inputmode: 'numeric' });
    var noteI = h('input', { class: 'input', placeholder: 'เช่น Train swaying area' }), dir = 'BOTH';
    var stSeg = h('div', { style: 'display:flex;gap:4px;flex-wrap:wrap' });
    Object.keys(FALKO.data.speedProfile.stations).forEach(function (code) {
      stSeg.appendChild(h('button', { class: 'btn btn-sm', type: 'button', title: 'ใส่ช่วง ±250 m รอบสถานี', onclick: function () {
        var c = FALKO.data.speedProfile.stations[code]; fromI.value = SP().fmtCh(Math.max(0, c - 250)); toI.value = SP().fmtCh(c + 250); upd();
      } }, [code]));
    });
    var prev = h('div', { class: 'muted', style: 'font-size:12px' }), err = h('div');
    function upd() {
      var a = SP().parseCh(fromI.value), b = SP().parseCh(toI.value), s = +spI.value;
      if (isNaN(a) || isNaN(b) || !(s > 0)) { prev.textContent = ''; return; }
      var lo = Math.min(a, b), hi = Math.max(a, b), segs = FALKO.data.speedProfile.main[dir === 'WB' ? 'WB' : 'EB'].filter(function (r) { return r[1] > lo && r[0] < hi; });
      var vg = segs.length ? Math.min.apply(null, segs.map(function (r) { return r[3]; })) : 160;
      prev.textContent = 'ช่วงยาว ' + Math.round(hi - lo) + ' m ; Speed Profile ปกติช่วงนี้ VG ต่ำสุด ' + vg + ' km/h' + (s >= vg ? ' (TSR ไม่ต่ำกว่าปกติ จะไม่มีผล)' : '');
    }
    [fromI, toI, spI].forEach(function (i) { i.addEventListener('input', upd); });
    function row(l, c, help) { return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: l }), h('div', { class: 'field' }, [c, help ? h('div', { class: 'help', text: help }) : null])]); }
    var dlg = FALKO.ui.dialog.open({ title: 'Speed Restrictions (TSR)', width: '760px', body: h('div', { style: 'display:grid;gap:12px' }, [
      list,
      h('fieldset', {}, [h('legend', { text: 'เพิ่ม TSR ใหม่' }),
        row('ใกล้สถานี', stSeg, 'กดเพื่อใส่ช่วงรอบสถานี หรือพิมพ์ chainage เอง'),
        row('จาก chainage', fromI, 'เขียน 24+900 หรือ 24.9 (กม.) หรือ 24900 (ม.)'), row('ถึง chainage', toI),
        row('ความเร็ว [km/h]', spI),
        row('ทิศ', D.segmented([{ value: 'BOTH', label: 'ทั้งสองราง' }, { value: 'EB', label: 'EB' }, { value: 'WB', label: 'WB' }], dir, function (v) { dir = v; upd(); }, 'ทิศ')),
        row('หมายเหตุ', noteI), prev]),
      err
    ]), buttons: [{ label: 'เพิ่ม TSR', primary: true, action: function () {
      err.innerHTML = '';
      var a = SP().parseCh(fromI.value), b = SP().parseCh(toI.value), s = +spI.value;
      if (isNaN(a) || isNaN(b) || Math.abs(b - a) < 1) { err.appendChild(D.msgItem('error', 'chainage ไม่ถูกต้อง')); return false; }
      if (!(s >= 5 && s <= 160)) { err.appendChild(D.msgItem('error', 'ความเร็ว 5 - 160 km/h')); return false; }
      var line = 'TSR ' + SP().fmtCh(Math.min(a, b)) + ' ' + SP().fmtCh(Math.max(a, b)) + ' ' + s + ' ' + dir + (noteI.value.trim() ? ' NOTE ' + noteI.value.trim().replace(/#/g, '') : '');
      app.applyCode(FALKO.core.codeEdit.appendLine(app.getCode(), line), 'เพิ่ม TSR');
    } }, { label: 'ปิด' }] });
    upd();
  }

  return { init: init, open: open };
})();
