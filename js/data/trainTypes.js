/*
 * data/trainTypes.js
 * ------------------------------------------------------------
 * ชนิดขบวนรถมาตรฐาน คัดค่าหลักจากไฟล์ .zug ใน
 *   Falko Train data_Timetable/Falko_Train data/*.zug
 * ชนิดรถที่ผู้ใช้สร้างเองอยู่ในโค้ดแผน (คำสั่ง TRAINTYPEDEF) -> model.trainTypeDefs
 *
 * ชื่อ field ในไฟล์ .zug (ภาษาเยอรมัน) -> ที่นี่
 *   wendedauer               -> turnSec   เวลากลับหัวรถขั้นต่ำ (วินาที)
 *   zug_laenge               -> lengthM   ความยาวขบวน (เมตร)
 *   wagenanzahl              -> cars      จำนวนตู้
 *   max_zug_geschwindigkeit  -> vmaxMs    ความเร็วสูงสุด (m/s)
 *   zug_kapazitaet           -> capacity  ความจุผู้โดยสาร
 *   beschleunigung (ค่าแรก)  -> accel     ความเร่งช่วงออกตัว (m/s²)
 *   komfortbremsung          -> decel     ความหน่วงเบรก (m/s²)
 *
 * เวลาวิ่งในไฟล์ runtimes.js วัดจาก city_line_130 (vmax 36.11 m/s, accel 1.255, decel 0.7)
 * ชนิดรถอื่นได้ "ตัวคูณเวลาวิ่ง" แบบประมาณ (ดู runFactorFor) ไม่ใช่พลศาสตร์รถไฟเต็มรูปแบบแบบ FALKO
 */
(function () {
  function t(vmax) { return { cars: 6, lengthM: 204, vmaxMs: vmax, capacity: 920, turnSec: 20, accel: 1.255, decel: 0.7 }; }
  FALKO.data.trainTypes = {
    city_line: t(44.45), city_line_60: t(16.67), city_line_80: t(27), city_line_100: t(29.09),
    city_line_110: t(30.56), city_line_120: t(31.02), city_line_130: t(36.11), city_line_140: t(31.96),
    express: t(45), express_60: t(16.666), express_110: t(30.56), express_120: t(31.02),
    express_140: t(31.96), express_140_Express: t(31.96)
  };
  FALKO.data.defaultTrainType = 'city_line_130';
  var REF_VMAX = 36.11;
  FALKO.data.refAccel = 1.255;
  FALKO.data.refDecel = 0.7;

  /* ตัวคูณเวลาวิ่งจากคุณสมบัติรถ
   *  - vmax: ช้ากว่าค่าอ้างอิง -> นานขึ้น ~60% ของสัดส่วนที่หายไป ; เร็วกว่า -> ลดได้สูงสุด 5% (ช่วงสถานีสั้น)
   *  - accel / decel: ออกตัว/เบรกช้ากว่าอ้างอิง -> นานขึ้นเล็กน้อย (12% / 8% ของสัดส่วน)
   *  - ถ้าระบุ runFactor ตรง ๆ ใช้ค่านั้นเลย */
  FALKO.data.runFactorFor = function (tt) {
    if (!tt) return 1;
    if (tt.runFactor) return tt.runFactor;
    var r = REF_VMAX / tt.vmaxMs;
    var f = r >= 1 ? 1 + 0.6 * (r - 1) : Math.max(0.95, 1 - 0.2 * (1 - r));
    if (tt.accel) f *= 1 + 0.12 * (FALKO.data.refAccel / tt.accel - 1);
    if (tt.decel) f *= 1 + 0.08 * (FALKO.data.refDecel / tt.decel - 1);
    return Math.max(0.5, f);
  };
  /* เดิม: เรียกด้วยชื่อชนิดรถมาตรฐาน */
  FALKO.data.runFactorOf = function (typeId) { return FALKO.data.runFactorFor(FALKO.data.trainTypes[typeId]); };
})();
