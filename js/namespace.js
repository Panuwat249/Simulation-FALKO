/*
 * namespace.js  (โหลดเป็นไฟล์แรกเสมอ)
 * ------------------------------------------------------------
 * โปรเจกต์นี้ไม่ใช้ build tool / ES module เพื่อให้เปิด index.html
 * ด้วยการดับเบิลคลิก (file://) ได้ทันทีบนเครื่องที่ไม่มีอินเทอร์เน็ต
 * ทุกไฟล์จึงแขวนของไว้ใต้ object กลาง window.FALKO
 *
 *   FALKO.data  : ข้อมูลคงที่ของสายทาง (สถานี, เวลาวิ่ง, ชนิดรถ, ตัวอย่างแผน)
 *   FALKO.core  : ตรรกะล้วน ไม่แตะ DOM (parser, expand, scheduling, ...)
 *   FALKO.ui    : ส่วนแสดงผล แตะ DOM ได้
 */
window.FALKO = window.FALKO || { data: {}, core: {}, ui: {}, version: '1.0.0' };
