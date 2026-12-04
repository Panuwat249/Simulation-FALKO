/*
 * ui/reference.js  คู่มือโค้ดแผนฉบับย่อ (เมนู Help > คู่มือโค้ดแผน, F1)
 * ฉบับเต็มอยู่ที่ docs/DSL_REFERENCE.md ถ้าเพิ่มคำสั่งใหม่ ให้แก้ทั้งสองที่
 */
FALKO.ui.reference = (function () {
  var D = FALKO.ui.dom, h = D.h;

  var CMDS = [
    ['ระดับแผน (เขียนนอก TRIP)', [
      ['PLAN ชื่อ', 'ชื่อแผน (ใช้ตั้งชื่อไฟล์ export)', 'PLAN 3_CHW1510851215_130'],
      ['TRAINTYPE ชนิด', 'ชนิดรถจากไฟล์ .zug', 'TRAINTYPE city_line_130'],
      ['FLEET n', 'จำนวนรถที่มีให้ใช้ ถ้าต้องใช้มากกว่านี้จะขึ้น error', 'FLEET 6'],
      ['DEPOT DP1 CAPACITY n', 'depot และความจุ', 'DEPOT DP1 CAPACITY 100'],
      ['RUNLEVEL 1-4', 'ระดับเวลาวิ่งจาก vicos500_stt (1 = ช้าสุด/ตรงแผนจริง, 4 = เร็วสุด)', 'RUNLEVEL 1'],
      ['RUNFACTOR x', 'คูณเวลาวิ่ง เช่น เผื่อ 5%', 'RUNFACTOR 5%'],
      ['MINHEADWAY t', 'ระยะห่างขั้นต่ำระหว่างขบวน ต่ำกว่านี้ = conflict', 'MINHEADWAY 2:00'],
      ['MAXHEADWAY t', 'เตือนเมื่อรถห่างกันเกินนี้', 'MAXHEADWAY 15:00'],
      ['MINTURN t', 'เวลากลับหัวรถขั้นต่ำที่ปลายทาง', 'MINTURN 1:00'],
      ['IDLE t', 'รถว่างที่ปลายทางนานกว่านี้จะถูกส่งเข้า depot', 'IDLE 40:00'],
      ['PASSBONUS t', 'เวลาที่ประหยัดได้เมื่อวิ่งผ่านสถานี (สาย Express)', 'PASSBONUS 20'],
      ['RECOVERY t', 'ตอนจำลอง: รถล่าช้าลดเวลาจอดได้สถานีละเท่านี้', 'RECOVERY 0:10'],
      ['TRAINTYPEDEF ชื่อ VMAX km/h [CARS n] [LENGTH m] [CAPACITY n] [TURN s] [ACCEL m/s²] [DECEL m/s²] [RUNFACTOR x]', 'ชนิดรถที่สร้างเอง (Train Type > Insert Train Type) แล้วใช้ด้วย TRAINTYPE ชื่อ', 'TRAINTYPEDEF city_fast VMAX 160 ACCEL 1.4'],
      ['LINEDEF ชื่อ CITY|EXPRESS สถานี1 สถานี2 ... [COLOR #hex] [VIA node..] [VIAWB node..]', 'Line ที่ลากเองบนราง (Timetable > Insert Line) ใช้ใน TRIP ... LINE ชื่อ ; สถานีที่ไม่ได้ระบุในช่วงนั้น = วิ่งผ่าน ; VIA/VIAWB = จุดที่คลิกบนราง (ทิศ EB/WB) ให้วิ่งบนรางนั้นจริง แก้ได้ที่ ดับเบิลคลิกเส้นทาง > แก้เส้นทางบนราง', 'LINEDEF R1 CITY MAS RKH HUM'],
      ['TSR จาก ถึง km/h [EB|WB|BOTH] [NOTE ข้อความ]', 'Temporary Speed Restriction ตาม chainage (24+900 หรือ 24.9 กม.) มีผลกับเวลาวิ่งตาม Speed Profile และแสดงกรอบแดงบนราง (Simulation > Speed Restrictions)', 'TSR 24+900 25+500 60 EB NOTE Train swaying area'],
      ['PULLINOUT ALL|NONE', 'สร้างเที่ยว Pull-Out/Pull-In เข้าออก depot หรือไม่ (Settings > Construction)', 'PULLINOUT ALL'],
      ['EDIT คำสั่ง EB@เวลา ...', 'แก้ไขเส้นรายเที่ยว (คลิกเส้นใน Time Distance Diagram จะเขียนให้เอง): SHIFT, SHIFTNEXT, ARR, DEP, PLATFORM, COPY, DELETE, CUT, FROMDEPOT, LINK, TODEPOT', 'EDIT SHIFT EB@07:00:00 -0:30'],
      ['STRATEGY M ที่อยู่ เวลา', 'กลยุทธ์ M ของ FALKO (.par) ; เวลานับ ชม.:นาที:วินาที จากซ้าย "-30" = 30 ชั่วโมง ต้องเขียน -00:00:30', 'STRATEGY M ]11,6[ +00:01:00'],
      ['DELAY ทิศ เวลา สถานี t', 'จำลองเหตุขัดข้อง: ขบวนแรกที่ออกหลังเวลานั้นค้างที่สถานี', 'DELAY EB 07:30 RKH 4:00'],
      ['DELAY เลขขบวน สถานี t', 'จำลองเหตุขัดข้องกับขบวนที่ระบุ', 'DELAY 100104 RKH 2:00']
    ]],
    ['ในบล็อก TRIP ชื่อ ... END', [
      ['TRIP ชื่อ LINE สาย DIR ทิศ', 'เปิดบล็อกเที่ยวรถ สาย: CITY, EXPRESS, EXPRESS_PTH ทิศ: BOTH (ค่าเริ่มต้น), EB, WB', 'TRIP DAY LINE CITY'],
      ['SLOT เริ่ม สิ้นสุด EVERY ความถี่ [ความถี่2 ...]', 'ช่วงเวลาและความถี่ (= Slot ใน FALKO "7-9 420") เวลาออกจาก PTH ; ใส่หลายค่าได้ จะวนซ้ำเป็นรอบ', 'SLOT 07:00 09:00 EVERY 7:00'],
      ['DEPART เวลา1 เวลา2 ...', 'เที่ยวเดี่ยวตามเวลาที่ระบุ (= Slot แบบรายการเวลา "8:10 5:20")', 'DEPART 05:20 23:55'],
      ['GAP t', 'เลื่อนเวลาทุกเที่ยวของ Trip นี้ (= Gap ใน Input: Trip)', 'GAP 0:30'],
      ['ACTIVE YES|NO', 'NO = ไม่ใช้ Trip นี้ (= ช่อง active ใน Input: Trip)', 'ACTIVE NO'],
      ['DWELL สถานี t [EB|WB]', 'เวลาจอด ALL = ทุกสถานีระหว่างทาง, PTH/SVB = เวลาจอดกลับหัว', 'DWELL ALL 30'],
      ['OFFSET t', 'เที่ยว WB ออก SVB หลังเที่ยว EB ออก PTH เท่านี้ (ไม่ใส่ = คำนวณเอง)', 'OFFSET 29:12'],
      ['END', 'ปิดบล็อก', 'END']
    ]]
  ];

  var RECIPES = [
    ['อยากให้ช่วง 07:00-09:00 รถมาทุก 7 นาที', 'แก้ SLOT ในบล็อก TRIP ให้ครอบช่วงนั้น หรือดับเบิลคลิก Trip ในหน้าต่าง Track Topology + Timetable แล้วใส่ Slot "7-9 420" หรือใช้หน้า ตัวช่วยปรับความถี่', '  SLOT 07:00 09:00 EVERY 7:00'],
    ['รถไม่พอ (error FLEET)', 'เพิ่มจำนวนรถ หรือทำความถี่ให้ห่างขึ้น หรือลดเวลาจอดปลายทาง', 'FLEET 8'],
    ['อยากลดเวลาจอดทุกสถานีเหลือ 25 วินาที', 'ในบล็อก TRIP', '  DWELL ALL 25'],
    ['อยากให้รถจอดที่ RKH นานขึ้นเฉพาะขาเข้าเมือง', 'ในบล็อก TRIP', '  DWELL RKH 45 WB'],
    ['เพิ่มรถ Express MAS-SVB ทุก 15 นาที', 'สร้างบล็อก TRIP ใหม่', 'TRIP EXP LINE EXPRESS\n  SLOT 06:00 22:00 EVERY 15:00\n  DWELL MAS 240\n  DWELL SVB 240\nEND'],
    ['อยากเดินรถช่วงสั้น MAS - HUM (short turn)', 'Timetable > Insert Line แล้วคลิกบนรางที่ MAS และ HUM คลิกขวาเพื่อจบ หรือเขียนเอง', 'LINEDEF R1 CITY MAS RKH HUM\nTRIP SHORT LINE R1\n  SLOT 07:00 09:00 EVERY 10:00\nEND'],
    ['ทดสอบว่ารถค้าง 5 นาทีแล้วกระทบกี่ขบวน', 'Simulation > Insert Initial Delay หรือเพิ่มบรรทัด DELAY แล้วกด F6 ดู Window > Delay Curve / Animation', 'DELAY EB 08:00 MAS 5:00']
  ];

  function mount(el) {
    var body = [];
    body.push(h('h3', { text: 'หลักการ' }));
    body.push(h('p', { text: '1 บรรทัด = 1 คำสั่ง, ตัวพิมพ์เล็กหรือใหญ่ก็ได้, ข้อความหลัง # คือคอมเมนต์ เวลาเขียน HH:MM หรือ HH:MM:SS (เกิน 24:00 ได้) ระยะเวลาเขียน นาที:วินาที เช่น 8:55 หรือ 535s หรือ 9m' }));
    body.push(h('p', { text: 'ลำดับเหมือน FALKO: เขียนตารางเชิงสัญลักษณ์ (TRIP/SLOT/DWELL) แล้วกด F5 ระบบจะทำ Expand, Vehicle Scheduling, Operational Planning และ Routing ; กด F6 เพื่อ Simulation' }));
    body.push(h('p', { text: 'คีย์ลัด: F1 คู่มือ, F2 Settings, F3 Vehicle Schedules, F5 Generate, F6 Simulation, Ctrl+Z/Y Undo/Redo, Del ลบ Trip ที่เลือก, Page Up/Down เลื่อน Time Distance Diagram' }));
    CMDS.forEach(function (group) {
      body.push(h('h3', { text: group[0] }));
      body.push(h('table', {}, [h('tbody', {}, group[1].map(function (c) {
        return h('tr', {}, [h('td', {}, [h('code', { text: c[0] })]), h('td', {}, [c[1], h('br'), h('span', { class: 'muted' }, ['ตัวอย่าง ', h('code', { text: c[2] })])])]);
      }))]));
    });
    body.push(h('h3', { text: 'อยากทำแบบนี้ ต้องเขียนอย่างไร' }));
    RECIPES.forEach(function (r) {
      body.push(h('p', { style: 'margin-top:12px;color:var(--c-text);font-weight:500', text: r[0] }));
      body.push(h('p', { text: r[1] }));
      body.push(h('div', { class: 'codebox' }, [h('pre', { text: r[2] }), h('button', { class: 'btn', type: 'button', onclick: function () { D.copy(r[2]); } }, [D.icon('copy'), 'คัดลอก'])]));
    });
    body.push(h('h3', { text: 'รหัสสถานี' }));
    body.push(h('p', { text: FALKO.data.stations.map(function (s) { return s.code + ' ' + s.nameTh; }).join(', ') }));
    body.forEach(function (b) { el.appendChild(b); });
  }

  return { mount: mount };
})();
