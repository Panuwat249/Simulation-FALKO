/*
 * ui/store.js  ที่เก็บข้อมูลในเบราว์เซอร์ ใช้ร่วมกันระหว่าง index.html กับ frequency.html
 * ------------------------------------------------------------
 * โค้ดแผนปัจจุบันเก็บใน localStorage key เดียว ทั้งสองหน้าจึงเห็นแผนเดียวกัน
 * (เปิดแบบ file:// ใน Chrome/Edge ก็ใช้ร่วมกันได้)
 * ทุกการอ่าน/เขียนห่อด้วย try/catch เพราะโหมดส่วนตัวอาจปิด storage
 */
FALKO.ui.store = (function () {
  var KEYS = { code: 'falko-sim.code.v1', theme: 'falko-sim.theme', view: 'falko-sim.view' };
  function get(k) { try { return localStorage.getItem(KEYS[k] || k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(KEYS[k] || k, v); } catch (e) { /* ข้าม */ } }

  function getCode() { return get('code') || FALKO.data.presets[0].code; }
  function setCode(text) { set('code', text); }

  function applyTheme() {
    var t = get('theme');
    if (t) document.documentElement.setAttribute('data-theme', t);
  }
  function toggleTheme() {
    // ค่าเริ่มต้น = สว่าง (ไม่ตามธีมของ Windows) ; จะเป็นมืดเฉพาะเมื่อผู้ใช้กดสลับเอง
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    set('theme', next);
    return next;
  }
  applyTheme();
  return { get: get, set: set, getCode: getCode, setCode: setCode, toggleTheme: toggleTheme };
})();
