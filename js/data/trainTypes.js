/*
 * data/trainTypes.js
 * ------------------------------------------------------------
 * ชนิดขบวนรถ คัดค่าหลักจากไฟล์ .zug ใน
 *   Falko Train data_Timetable/Falko_Train data/*.zug
 *
 * ชื่อ field ในไฟล์ .zug (ภาษาเยอรมัน) -> ที่นี่
 *   wendedauer               -> turnSec   เวลากลับหัวรถขั้นต่ำ (วินาที)
 *   zug_laenge               -> lengthM   ความยาวขบวน (เมตร)
 *   wagenanzahl              -> cars      จำนวนตู้
 *   max_zug_geschwindigkeit  -> vmaxMs    ความเร็วสูงสุด (m/s)
 *   zug_kapazitaet           -> capacity  ความจุผู้โดยสาร
 *
 * เวลาวิ่งในไฟล์ runtimes.js วัดจาก city_line_130 (vmax 36.11 m/s)
 * ชนิดรถอื่นจะได้ "ตัวคูณเวลาวิ่ง" แบบประมาณจาก vmax (ดู runFactorOf)
 * ไม่ใช่การคำนวณพลศาสตร์รถไฟเต็มรูปแบบแบบ FALKO (schmidtke)
 */
(function () {
  function t(vmax) { return { cars: 6, lengthM: 204, vmaxMs: vmax, capacity: 920, turnSec: 20 }; }
  FALKO.data.trainTypes = {
    city_line: t(44.45), city_line_60: t(16.67), city_line_80: t(27), city_line_100: t(29.09),
    city_line_110: t(30.56), city_line_120: t(31.02), city_line_130: t(36.11), city_line_140: t(31.96),
    express: t(45), express_60: t(16.666), express_110: t(30.56), express_120: t(31.02),
    express_140: t(31.96), express_140_Express: t(31.96)
  };
  FALKO.data.defaultTrainType = 'city_line_130';
  var REF_VMAX = 36.11;

  /* ตัวคูณเวลาวิ่ง: รถช้ากว่าค่าอ้างอิงจะใช้เวลานานขึ้นราว 60% ของสัดส่วนความเร็วที่หายไป
   * รถเร็วกว่าค่าอ้างอิงได้ประโยชน์น้อย (ลดได้สูงสุด 5%) เพราะช่วงสถานีสั้น */
  FALKO.data.runFactorOf = function (typeId) {
    var tt = FALKO.data.trainTypes[typeId];
    if (!tt) return 1;
    var r = REF_VMAX / tt.vmaxMs;
    if (r >= 1) return 1 + 0.6 * (r - 1);
    return Math.max(0.95, 1 - 0.2 * (1 - r));
  };
})();
