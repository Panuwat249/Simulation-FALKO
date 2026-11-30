/*
 * ui/editor.js  ช่องเขียนโค้ดแผน (textarea + เลขบรรทัด + ไฮไลต์บรรทัดที่ผิด)
 * ไม่ใช้ library ภายนอก เพื่อให้ใช้งานออฟไลน์ได้
 */
FALKO.ui.editor = (function () {
  var D = FALKO.ui.dom;
  var ta, gutter, errLines = {}, onRun;
  var STORE_KEY = 'falko-sim.code.v1';

  function renderGutter() {
    var n = ta.value.split('\n').length;
    var frag = document.createDocumentFragment();
    for (var i = 1; i <= n; i++) {
      var d = document.createElement('div');
      d.textContent = i;
      if (errLines[i]) { d.className = 'err'; d.title = errLines[i]; }
      frag.appendChild(d);
    }
    gutter.innerHTML = ''; gutter.appendChild(frag);
    gutter.scrollTop = ta.scrollTop;
  }

  function init(opts) {
    ta = D.$('code'); gutter = D.$('gutter'); onRun = opts.onRun;
    ta.addEventListener('input', function () { renderGutter(); save(); });
    ta.addEventListener('scroll', function () { gutter.scrollTop = ta.scrollTop; });
    ta.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab') {
        ev.preventDefault();
        var s = ta.selectionStart, e = ta.selectionEnd;
        ta.setRangeText('  ', s, e, 'end'); renderGutter(); save();
      }
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); onRun(); }
    });
  }

  function save() { try { localStorage.setItem(STORE_KEY, ta.value); } catch (e) { /* โหมดส่วนตัว: ข้ามได้ */ } }
  function loadSaved() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }

  function setValue(text) { ta.value = text; errLines = {}; renderGutter(); save(); }
  function getValue() { return ta.value; }

  function setErrors(list) {
    errLines = {};
    (list || []).forEach(function (e) { if (e.line > 0) errLines[e.line] = e.msg; });
    renderGutter();
  }

  /* เลื่อนไปยังบรรทัดและเลือกข้อความบรรทัดนั้น */
  function goToLine(n) {
    var lines = ta.value.split('\n'), pos = 0;
    for (var i = 0; i < n - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos + (lines[n - 1] || '').length);
    var lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    ta.scrollTop = Math.max(0, (n - 4) * lh);
  }

  /* แทรกข้อความต่อท้าย (ใช้จากตัวช่วยปรับความถี่) */
  function append(text) {
    var v = ta.value.replace(/\s*$/, '');
    setValue(v + '\n\n' + text.trim() + '\n');
    ta.scrollTop = ta.scrollHeight;
  }

  return { init: init, setValue: setValue, getValue: getValue, setErrors: setErrors, goToLine: goToLine, loadSaved: loadSaved, append: append };
})();
