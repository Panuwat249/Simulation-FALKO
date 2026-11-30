/*
 * ui/dialogs/trainTypes.js  เมนู Train Type (เทียบไฟล์ .zug ของ FALKO)
 * ------------------------------------------------------------
 *   list()        ตารางชนิดรถทั้งหมด (มาตรฐาน + ที่สร้างเอง) ใช้ / แก้ / คัดลอก / ลบ
 *   edit(name)    หน้าต่าง Input: Train Type  (ชื่อ, ความเร็วสูงสุด, จำนวนตู้, ความยาว, ความจุ,
 *                 เวลากลับหัว, ความเร่ง, ความหน่วง, ตัวคูณเวลาวิ่ง) พร้อมดูผลเวลาวิ่งทันที
 * บันทึกเป็นคำสั่งในโค้ดแผน:
 *   TRAINTYPEDEF <ชื่อ> VMAX <km/h> CARS n LENGTH m CAPACITY n TURN s ACCEL a DECEL d [RUNFACTOR x]
 */
FALKO.ui.dialogs = FALKO.ui.dialogs || {};
FALKO.ui.dialogs.trainTypes = (function () {
  var D = FALKO.ui.dom, h = D.h, T = FALKO.core.time, E = FALKO.core.codeEdit;
  var app;
  function init(a) { app = a; }
  function model() { return app.getResult().model; }

  /* เวลาวิ่ง EB PTH -> SVB (City, จอดสถานีละ 30 วินาที) โดยประมาณ สำหรับเทียบชนิดรถ */
  var baseEB = null;
  function estEB(tt) {
    var m = model();
    if (baseEB == null) {
      var lv = FALKO.data.runTimes[1], nodes = FALKO.data.stations.map(function (s) { return s.nodes.city; });
      baseEB = 0; for (var i = 1; i < nodes.length; i++) baseEB += lv[nodes[i - 1] + '-' + nodes[i]] || 0;
    }
    var lvRatio = 1;
    if (m && m.runLevel !== 1) {
      var L = FALKO.data.runTimes[m.runLevel], ns = FALKO.data.stations.map(function (s) { return s.nodes.city; }), sum = 0;
      for (var j = 1; j < ns.length; j++) sum += L[ns[j - 1] + '-' + ns[j]] || 0;
      lvRatio = sum / baseEB;
    }
    // มี Speed Profile: คิดรายช่วงสถานีด้วยฟิสิกส์ (ความเร็ว/ความเร่ง/เบรก ตามความเร็วจำกัดจริง)
    var f = FALKO.data.runFactorFor(tt);
    if (FALKO.core.speedProfile && !tt.runFactor) {
      var fake = { trainType: '__tt', trainTypeDefs: { __tt: tt }, tsrs: (m && m.tsrs) || [] }, codes = FALKO.data.stations.map(function (s) { return s.code; }), sumF = 0, sumB = 0;
      var lv1 = FALKO.data.runTimes[1];
      for (var i = 1; i < codes.length; i++) {
        var bt = lv1[FALKO.data.stations[i - 1].nodes.city + '-' + FALKO.data.stations[i].nodes.city] || 0;
        sumB += bt; sumF += bt * FALKO.core.speedProfile.factor(fake, codes[i - 1], codes[i], 'EB', 'city');
      }
      f = sumF / sumB;
    }
    return baseEB * lvRatio * (m ? m.runFactor : 1) * f + 6 * 30;
  }

  /* ตัวคูณเวลาวิ่งเทียบ city_line_130 (จาก Speed Profile ถ้ามี) */
  function rfOf(tt) { return (estEB(tt) - 180) / (estEB(FALKO.data.trainTypes.city_line_130) - 180); }

  function list() {
    var M = model(); if (!M) return;
    var all = FALKO.core.expand.allTrainTypes(M), dlg;
    var rows = Object.keys(all).map(function (k) {
      var t = all[k], used = k === M.trainType;
      var acts = [h('button', { class: 'btn btn-sm', type: 'button', disabled: used, title: 'ใช้ชนิดรถนี้กับแผน (TRAINTYPE)', onclick: function () { dlg.close(); app.applyCode(E.setTopLevel(app.getCode(), 'TRAINTYPE', k), 'ใช้ชนิดรถ ' + k); } }, [used ? 'ใช้อยู่' : 'ใช้'])];
      if (t.custom) {
        acts.push(h('button', { class: 'btn btn-sm', type: 'button', onclick: function () { dlg.close(); edit(k); } }, ['แก้']));
        acts.push(h('button', { class: 'btn btn-sm btn-danger', type: 'button', disabled: used, title: used ? 'กำลังใช้อยู่ เปลี่ยนชนิดรถก่อนจึงลบได้' : 'ลบ', onclick: function () { dlg.close(); app.applyCode(E.removeNamed(app.getCode(), 'TRAINTYPEDEF', k), 'ลบชนิดรถ ' + k); } }, [D.icon('trash')]));
      } else acts.push(h('button', { class: 'btn btn-sm', type: 'button', title: 'คัดลอกเป็นชนิดรถใหม่แล้วแก้ค่า', onclick: function () { dlg.close(); edit(null, k); } }, ['คัดลอก']));
      return h('tr', {}, [
        h('td', {}, [used ? h('b', { text: k }) : k, t.custom ? h('span', { class: 'badge', style: 'margin-left:6px', text: 'สร้างเอง' }) : null]),
        h('td', { text: Math.round(t.vmaxMs * 3.6) }), h('td', { text: t.cars }), h('td', { text: t.lengthM }), h('td', { text: t.capacity }),
        h('td', { text: t.turnSec }), h('td', { text: (t.accel || FALKO.data.refAccel).toFixed(2) }), h('td', { text: (t.decel || FALKO.data.refDecel).toFixed(2) }),
        h('td', { text: rfOf(t).toFixed(3) + (t.runFactor ? ' (กำหนดเอง)' : '') }), h('td', { class: 'mono', text: T.fmtDur(estEB(t)) }),
        h('td', { class: 'left' }, [h('div', { style: 'display:flex;gap:4px' }, acts)])
      ]);
    });
    var heads = ['Train Type', 'Vmax km/h', 'ตู้', 'ยาว m', 'ความจุ', 'กลับหัว s', 'เร่ง m/s²', 'เบรก m/s²', 'ตัวคูณเวลาวิ่ง', 'EB PTH-SVB', ''];
    dlg = FALKO.ui.dialog.open({ title: 'Train Types (.zug)', width: '1000px', body: h('div', { style: 'display:grid;gap:10px' }, [
      h('p', { class: 'muted', style: 'margin:0;font-size:12px', text: 'ชนิดรถมาตรฐานมาจากไฟล์ .zug ของ FALKO (แก้ไม่ได้ แต่คัดลอกไปแก้ได้) ; ชนิดที่สร้างเองถูกบันทึกในโค้ดแผนเป็น TRAINTYPEDEF ; EB PTH-SVB = เวลาวิ่งโดยประมาณ (จอดสถานีละ 30 วินาที)' }),
      h('div', { class: 'table-wrap' }, [h('table', { class: 'data' }, [h('thead', {}, [h('tr', {}, heads.map(function (x, i) { return h('th', { class: i === heads.length - 1 ? 'left' : '', text: x }); }))]), h('tbody', {}, rows)])])
    ]), buttons: [{ label: 'เพิ่มชนิดรถใหม่ (Insert Train Type)', action: function () { setTimeout(function () { edit(null); }, 0); } }, { label: 'OK', primary: true }] });
  }

  /* name = แก้ชนิดที่สร้างเอง ; base = คัดลอกจากชนิดนี้ (สร้างใหม่) */
  function edit(name, base) {
    var M = model(); if (!M) return;
    var all = FALKO.core.expand.allTrainTypes(M);
    var src = name ? all[name] : all[base || M.trainType] || FALKO.data.trainTypes.city_line_130;
    var newName = name || (function () { var b = (base || 'train_type') + '_custom', k = 1, n = b; while (all[n]) n = b + (++k); return n; })();
    function input(v, attrs) { return h('input', Object.assign({ class: 'input', value: v == null ? '' : v, inputmode: 'decimal' }, attrs || {})); }
    var f = {
      name: input(newName, { inputmode: null, readonly: name ? true : null }),
      vmax: input(Math.round(src.vmaxMs * 3.6 * 10) / 10), cars: input(src.cars), len: input(src.lengthM), cap: input(src.capacity), turn: input(src.turnSec),
      acc: input(src.accel || FALKO.data.refAccel), dec: input(src.decel || FALKO.data.refDecel), rf: input(src.runFactor || '', { placeholder: 'ว่าง = คำนวณจากความเร็ว/ความเร่ง' })
    };
    var useC = h('input', { type: 'checkbox' }); useC.checked = !name || M.trainType === name;
    var preview = h('div', { class: 'msg ok' }), err = h('div');
    function read() {
      var v = { vmax: +f.vmax.value, cars: +f.cars.value, len: +f.len.value, cap: +f.cap.value, turn: +f.turn.value, acc: +f.acc.value, dec: +f.dec.value, rf: f.rf.value.trim() ? +f.rf.value : null };
      var bad = [];
      if (!(v.vmax >= 20 && v.vmax <= 400)) bad.push('ความเร็วสูงสุด 20-400 km/h');
      if (!(v.cars >= 1 && v.cars <= 20)) bad.push('จำนวนตู้ 1-20');
      if (!(v.len >= 10 && v.len <= 1000)) bad.push('ความยาว 10-1000 m');
      if (!(v.cap >= 1)) bad.push('ความจุต้องมากกว่า 0');
      if (!(v.turn >= 0 && v.turn <= 3600)) bad.push('เวลากลับหัว 0-3600 s');
      if (!(v.acc >= 0.1 && v.acc <= 3)) bad.push('ความเร่ง 0.1-3 m/s²');
      if (!(v.dec >= 0.1 && v.dec <= 3)) bad.push('ความหน่วง 0.1-3 m/s²');
      if (v.rf != null && !(v.rf >= 0.5 && v.rf <= 3)) bad.push('ตัวคูณเวลาวิ่ง 0.5-3');
      return { v: v, bad: bad };
    }
    function update() {
      var r = read(), v = r.v;
      Object.keys(f).forEach(function (k) { f[k].removeAttribute('aria-invalid'); });
      preview.innerHTML = '';
      if (r.bad.length) { preview.className = 'msg warning'; preview.appendChild(D.icon('warn')); preview.appendChild(h('span', { text: r.bad.join(', ') })); return; }
      var tt = { vmaxMs: v.vmax / 3.6, accel: v.acc, decel: v.dec, runFactor: v.rf };
      var rf = rfOf(tt), est = estEB(tt), ref = estEB(FALKO.core.expand.trainType(M));
      preview.className = 'msg ok'; preview.appendChild(D.icon('info'));
      preview.appendChild(h('span', { text: 'ตัวคูณเวลาวิ่ง ' + rf.toFixed(3) + ' -> EB PTH-SVB ประมาณ ' + T.fmtDur(est) + ' นาที (ชนิดรถปัจจุบัน ' + T.fmtDur(ref) + ', ต่างกัน ' + (est >= ref ? '+' : '-') + T.fmtDur(Math.abs(est - ref)) + ')' }));
    }
    Object.keys(f).forEach(function (k) { f[k].addEventListener('input', update); });
    function row(l, c, help) { return h('div', { class: 'dlg-grid two' }, [h('label', { style: 'font-size:13px;font-weight:500', text: l }), h('div', { class: 'field' }, [c, help ? h('div', { class: 'help', text: help }) : null])]); }
    var body = h('div', { style: 'display:grid;gap:10px' }, [
      row('Name (ชื่อชนิดรถ)', f.name, 'อังกฤษ/ตัวเลข/_ ห้ามซ้ำกับชนิดมาตรฐาน'),
      row('ความเร็วสูงสุด Vmax [km/h]', f.vmax, '.zug: max_zug_geschwindigkeit (city_line_130 = 130 km/h)'),
      row('จำนวนตู้', f.cars), row('ความยาวขบวน [m]', f.len), row('ความจุผู้โดยสาร', f.cap),
      row('เวลากลับหัวรถ [s]', f.turn, '.zug: wendedauer ; ใช้เป็นเวลากลับหัวขั้นต่ำร่วมกับ MINTURN'),
      row('ความเร่งออกตัว [m/s²]', f.acc, '.zug: beschleunigung ค่าแรก (มาตรฐาน 1.255)'),
      row('ความหน่วงเบรก [m/s²]', f.dec, '.zug: komfortbremsung (มาตรฐาน 0.7)'),
      row('ตัวคูณเวลาวิ่ง (ไม่บังคับ)', f.rf, 'ใส่เมื่อรู้เวลาวิ่งจริง เช่น 1.10 = ช้ากว่า city_line_130 10% (ถ้าใส่ จะไม่ใช้ค่าความเร็ว/ความเร่งในการคำนวณ)'),
      row('ใช้กับแผน', h('label', { class: 'check' }, [useC, 'ตั้งเป็นชนิดรถของแผน (TRAINTYPE)'])),
      preview, err
    ]);
    update();
    FALKO.ui.dialog.open({ title: 'Input: Train Type' + (name ? " '" + name + "'" : ''), width: '720px', body: body, buttons: [{ label: 'OK', primary: true, action: function () {
      err.innerHTML = '';
      var r = read(), nm = f.name.value.trim();
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(nm)) r.bad.unshift('ชื่อต้องขึ้นต้นด้วยอักษรอังกฤษ และมีเฉพาะ อังกฤษ/ตัวเลข/_');
      if (!name && all[nm]) r.bad.unshift('ชื่อ ' + nm + ' มีอยู่แล้ว');
      if (r.bad.length) { r.bad.forEach(function (b) { err.appendChild(D.msgItem('error', b)); }); return false; }
      var v = r.v;
      var line = 'TRAINTYPEDEF ' + nm + ' VMAX ' + v.vmax + ' CARS ' + v.cars + ' LENGTH ' + v.len + ' CAPACITY ' + v.cap + ' TURN ' + v.turn + ' ACCEL ' + v.acc + ' DECEL ' + v.dec + (v.rf != null ? ' RUNFACTOR ' + v.rf : '');
      var code = E.upsertNamed(app.getCode(), 'TRAINTYPEDEF', nm, line, 'ชนิดรถที่สร้างเอง (Train Type > Insert Train Type)');
      if (useC.checked) code = E.setTopLevel(code, 'TRAINTYPE', nm);
      app.applyCode(code, (name ? 'แก้' : 'เพิ่ม') + 'ชนิดรถ ' + nm);
    } }, { label: 'Cancel' }] });
  }

  return { init: init, list: list, edit: edit };
})();
