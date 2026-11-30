/*
 * data/stations.js
 * ------------------------------------------------------------
 * สถานีของ Airport Rail Link (SARL) เรียงจาก PTH (ต้นทาง EB) ไป SVB
 *
 * ที่มา: Vicos/sarl/FALKO/FALKO-OFFLINE/ARL_Mainline/ARL_Mainline.stationen
 *        และ ARL_Mainline.vicos500_geo (รหัส node 101..2108)
 *
 *  code   : รหัสที่ใช้ในโค้ดแผน (DWELL PTH 180 ฯลฯ)
 *  falko  : ชื่อชานชาลาใน FALKO ต่อทิศ (ใช้ตอน export ไฟล์ .FPL)
 *  nodes  : รหัส node VICOS 500 ของรางสาย City / Express
 *  km     : ระยะทาง (กม.) คำนวณจากตำแหน่งชานชาลาในแผนผังราง ARL_Mainline.geo
 *           เทียบกับหลักกิโลเมตร (ระเบียน kilo3: 0 / 2.700 / 3.420 / 12.117 / 28.370 กม.)
 *           ใช้วาดแกนแผนภาพเท่านั้น ไม่มีผลต่อเวลาวิ่ง
 *  platforms : จำนวนรางจอดที่ใช้กลับรถได้ (เฉพาะสถานีปลายทาง)
 *
 *  EB = Eastbound (PTH -> SVB),  WB = Westbound (SVB -> PTH)
 */
FALKO.data.stations = [
  { code: 'PTH', name: 'Phaya Thai',     nameTh: 'พญาไท',        km: 0.17, nodes: { city: 101,  express: 101  }, terminal: true, platforms: 2,
    falko: { EB: 'PTH_EB', WB: 'PTH_EB' } },
  { code: 'RPR', name: 'Ratchaprarop',   nameTh: 'ราชปรารภ',      km: 0.95, nodes: { city: 102,  express: 102  },
    falko: { EB: 'RPR_EB', WB: 'RPR_WB' } },
  { code: 'MAS', name: 'Makkasan',       nameTh: 'มักกะสัน',       km: 3.23, nodes: { city: 2103, express: 1103 },
    falko: { EB: 'MAS_CITY_EB', WB: 'MAS_CITY_WB' } },
  { code: 'RKH', name: 'Ramkhamhaeng',   nameTh: 'รามคำแหง',      km: 7.41, nodes: { city: 104,  express: 104  },
    falko: { EB: 'RKH_EB', WB: 'RKH_WB' } },
  { code: 'HUM', name: 'Hua Mak',        nameTh: 'หัวหมาก',       km: 12.29, nodes: { city: 2105, express: 1105 },
    falko: { EB: 'HUM_CITY_EB', WB: 'HUM_CITY_WB' } },
  { code: 'BTC', name: 'Ban Thap Chang', nameTh: 'บ้านทับช้าง',    km: 17.24, nodes: { city: 106,  express: 106  },
    falko: { EB: 'BTC_EB', WB: 'BTC_WB' } },
  { code: 'LKB', name: 'Lat Krabang',    nameTh: 'ลาดกระบัง',     km: 23.44, nodes: { city: 107,  express: 107  },
    falko: { EB: 'LKB_EB', WB: 'LKB_WB' } },
  { code: 'SVB', name: 'Suvarnabhumi',   nameTh: 'สุวรรณภูมิ',     km: 28.59, nodes: { city: 2108, express: 1108 }, terminal: true, platforms: 2,
    falko: { EB: 'SVB_CITY_WB', WB: 'SVB_CITY_WB' } }
];

/* ศูนย์ซ่อมบำรุง/ที่จอดรถ DP1 อยู่ระหว่าง MAS กับ RKH
 * node 150 = ทางออกฝั่ง EB, 151 = ทางเข้าฝั่ง WB */
FALKO.data.depots = {
  DP1: { code: 'DP1', name: 'Depot DP1 (Makkasan)', km: 6.12, nodeEB: 150, nodeWB: 151, capacity: 100,
         between: ['MAS', 'RKH'] }
};

/* ค้นหาสถานีจากรหัส (ไม่สนตัวพิมพ์เล็ก/ใหญ่) */
FALKO.data.stationByCode = function (code) {
  code = String(code || '').toUpperCase();
  return FALKO.data.stations.find(function (s) { return s.code === code; }) || null;
};
FALKO.data.stationIndex = function (code) {
  code = String(code || '').toUpperCase();
  return FALKO.data.stations.findIndex(function (s) { return s.code === code; });
};
