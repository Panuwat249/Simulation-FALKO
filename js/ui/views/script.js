/*
 * ui/views/script.js  Window > Timetable Script (โค้ดแผน)
 * ------------------------------------------------------------
 * ส่วนที่ FALKO ตัวจริงไม่มี: เขียนตารางเชิงสัญลักษณ์เป็นข้อความได้โดยตรง
 * ทุกหน้าต่าง Input (Trip/Vehicles/Settings ...) สุดท้ายจะเขียนลงโค้ดนี้
 * ซ้าย = editor (เลขบรรทัด + ไฮไลต์บรรทัดผิด), ขวา = ข้อความตรวจ + คู่มือย่อ
 */
FALKO.ui.views = FALKO.ui.views || {};
FALKO.ui.views.script = (function () {
  var D = FALKO.ui.dom, h = D.h;
  var app, msgs;

  function mount(el, appApi) {
    app = appApi;
    var editor = h('div', { class: 'editor' }, [
      h('div', { class: 'gutter', id: 'gutter', 'aria-hidden': 'true' }),
      h('textarea', { id: 'code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'โค้ดแผนตารางเดินรถ' })
    ]);
    msgs = h('ul', { class: 'msgs', id: 'codeMsgs', 'aria-live': 'polite' });
    var right = h('div', { style: 'display:grid;gap:12px;align-content:start' }, [
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
        h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { app.action('generate'); } }, [D.icon('gen'), 'Generate operative Timetable', h('kbd', { text: 'F5' })]),
        h('button', { class: 'btn', type: 'button', onclick: function () { app.action('reference'); } }, [D.icon('info'), 'คู่มือโค้ด'])
      ]),
      msgs,
      h('p', { class: 'editor-hint', text: 'ทุกการแก้ในหน้าต่าง Input (ดับเบิลคลิกวัตถุใน Track Topology + Timetable) จะถูกเขียนลงโค้ดนี้อัตโนมัติ  Ctrl+Enter = สร้างตาราง' })
    ]);
    el.appendChild(h('div', { class: 'script' }, [h('div', {}, [editor]), right]));
    FALKO.ui.editor.init({ onRun: function () { app.action('generate'); } });
  }

  function render(R) {
    msgs.innerHTML = '';
    R.errors.slice(0, 10).forEach(function (e) {
      msgs.appendChild(D.msgItem('error', (e.line ? 'บรรทัด ' + e.line + ': ' : '') + e.msg, e.line ? { label: 'ไปที่บรรทัด', fn: function () { FALKO.ui.editor.goToLine(e.line); } } : null));
    });
    if (R.errors.length > 10) msgs.appendChild(D.msgItem('error', 'และอีก ' + (R.errors.length - 10) + ' รายการ (List > Messages)'));
    R.warnings.forEach(function (w) { msgs.appendChild(D.msgItem('warning', (w.line ? 'บรรทัด ' + w.line + ': ' : '') + w.msg)); });
    if (!R.errors.length && R.ok) msgs.appendChild(D.msgItem('ok', 'โค้ดถูกต้อง: ' + R.ops.stats.services + ' เที่ยว ใช้รถ ' + R.ops.stats.vehicles + ' ขบวน'));
  }

  function head(R) { return '<b>View:</b> Timetable Script (โค้ดแผน) &nbsp; <b>Scenario:</b> ' + D.esc(R && R.model ? R.model.plan : '<undefined>') + '<br>ไวยากรณ์ทั้งหมด: Help > คู่มือโค้ด'; }

  return { ids: ['script'], mount: mount, render: render, show: function () {}, head: head };
})();
