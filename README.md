# Simulation FALKO

เว็ปจำลองโปรแกรม **FALKO** (ในโฟลเดอร์ `Vicos/sarl/FALKO`) สำหรับสร้างตารางเดินรถ Airport Rail Link (ARL)
หน้าตาและลำดับการทำงานเลียนแบบ FALKO ตามคู่มือ `benutzerhandbuch` แต่ปรับ UI ให้ทันสมัย ขอบมน ใช้บนมือถือได้

มี 2 หน้า ใช้แผนเดียวกัน (แก้หน้าหนึ่ง อีกหน้าเห็นด้วย):

| หน้า | ไฟล์ | ใช้ทำอะไร |
|---|---|---|
| **FALKO** | `index.html` | หน้าต่างโปรแกรมแบบ FALKO: เมนู, toolbar, Track Topology + Timetable, Time Distance Diagram, Animation, Simulation |
| **ตัวช่วยปรับความถี่** | `frequency.html` | ปรับช่วงเวลา/ความถี่ เห็นทันทีว่าต้องใช้รถกี่ขบวน และได้ค่าที่ต้องกรอกในช่อง Slot ของ FALKO จริง |

## วิธีเปิด

ดับเบิลคลิก `index.html` ได้เลย ไม่ต้องติดตั้งโปรแกรมและไม่ต้องต่ออินเทอร์เน็ต
(ถ้าต้องการเปิดผ่าน `http://` ให้รัน `tools/serve.ps1` แล้วเข้า http://localhost:8765)

## หน้า FALKO (index.html)

โครงหน้าต่างเหมือน FALKO: title bar `FALKO --- SARL : <Scenario>` > menu bar > tool bar > graphical window > status bar

**เมนู** (ครบ 12 เมนูตาม FALKO)

| เมนู | สิ่งที่ทำได้ |
|---|---|
| File | New Scenario, Open Scenario (แผนตัวอย่าง), Open Script / Import FALKO `.FPL`, Save Script, Print |
| Edit | Undo/Redo, Cut/Copy/Paste Trip, Remove Object, Edit Selected Object |
| View | Show Full Window, Zoom/Unzoom Window, เลือกช่วงเวลา (ใช้กับ Time Distance Diagram) |
| Topology | Show Track Topology, Search Station |
| Train Type | รายการชนิดรถจากไฟล์ `.zug` |
| Timetable | Insert Trip / Circulation / Vehicles / Depot, Export |
| Construction | Expand Timetable, Vehicle Scheduling (F3), Operational Planning, Routing, **Generate operative Timetable (F5)** |
| Simulation | **Start (F6)**, Reset, Insert Initial Delay, List of Disturbances |
| List | Timetable, Vehicle Schedules, Operative Timetable, Headways, Simulation Results, Messages |
| Settings | Scenario, Construction (F2), Vehicle Scheduling, Operational Planning, Simulation |
| Window | Track Topology, Track Topology + Timetable, Time Distance Diagram, Animation, Delay Curve, Timetable Script |
| Help | คู่มือโค้ดแผน (F1), About |

**แผนผังรางละเอียด (เอกสารประกอบ):** วาดจาก `ARL_Mainline.geo` + ข้อมูลจาก `Visio-Overall System Layout`, `Speed Profile.pdf`, `SIG0108`
- ไม้บรรทัด chainage ด้านบน (Starting point CH. 0+000 ... Ending point CH. 28+810.823) และ CH ของทุกสถานี (PTH 0+179.000, RPR 0+982.144, MAS 3+214.642, RKH 7+398.908, HUM 12+304.946, BTC 17+266.618, LKB 23+498.369, SVB 28+647.646)
- **สัญญาณแยกตามทิศ**: สีน้ำเงิน ▶ = ทิศ EB (PTH → SVB) วางเหนือราง EB, สีส้ม ◀ = ทิศ WB (SVB → PTH) วางใต้ราง WB, ไฟกลวง = สัญญาณทิศสวน ; ชื่อ H60xx/F9xxx จากแบบ Visio ; ป้าย "EB ▶" / "◀ WB" บนรางหลัก
- ประแจ T80xx, ป้าย block LZB F9xxx (เมื่อซูม), แถบความเร็วจำกัดจาก Speed Profile, กรอบ TSR สีแดง
- ปุ่ม "ซูมไปที่" สถานี/Depot ; ซูมเฉพาะแนวยาวแบบ FALKO (รางทั้งสองทิศอยู่ในจอเสมอ) ; เปิด/ปิดแต่ละชั้นได้ที่เมนู View

**Speed Profile (สมจริง):** เวลาวิ่งคำนวณด้วยฟิสิกส์ตาม VG ทุกช่วง chainage (รวม siding HUM/SVB/MAS Express และทางเข้า depot), ความเร่งตามกราฟ, เบรก 0.7 m/s², ความยาวขบวน 204 m
แผนจริงยังได้เวลาเดิมทุกวินาที (ใช้เวลา FALKO × อัตราส่วนจากฟิสิกส์) แต่เมื่อเปลี่ยนชนิดรถหรือใส่ TSR เวลาจะเปลี่ยนตามจริง
- Window > **Speed Distance Diagram**: กราฟความเร็ว-ระยะทางแบบ FALKO (เขียว = ความเร็วจำกัด, ดำ = ความเร็วรถ, แดง = TSR) + ตารางเวลาวิ่งเทียบ FALKO
- Simulation > **Speed Restrictions (TSR)**: เพิ่ม/ลบ TSR ตาม chainage (เช่น 24+900 - 25+500 60 km/h)

**แผนผังรางจริง:** หน้าต่าง Track Topology / Track Topology + Timetable / Animation วาดจากไฟล์ของ FALKO
`ARL_Mainline.geo` โดยตรง (ราง ประแจ 30 ตัว ทางข้าม สัญญาณ 81 ตัว ชานชาลา ลูป HUM ชานชาลา Express ที่ MAS และทางเข้า depot DP1)
ล้อเมาส์ = ซูม, ลาก = เลื่อน, View > Show Full Window = ดูทั้งเส้น

**สร้างเส้นทางใหม่ด้วยการคลิกบนราง (Timetable > Insert Line หรือปุ่มบน toolbar):**
คลิกซ้ายบนรางทีละจุด (ต้นทาง > จุดผ่าน > ปลายทาง) ระบบลากเส้นทางตามรางและประแจจริงให้ (ไม่เลี้ยวผิดทางที่ประแจ)
คลิกจุดล่าสุดซ้ำ = ย้อน, คลิกขวาหรือ Finish = จบ แล้วหน้าต่าง Input: Line ให้ตั้งชื่อ สี เลือกสถานีที่จอด
และสร้าง Trip ให้ Line นั้นได้ทันที (บันทึกเป็นคำสั่ง `LINEDEF ... VIA <node>` เส้นทางวิ่งบนรางที่ลากจริง เช่น รางกลางที่ SVB)
**คลิกที่เส้นทาง (Line) บนราง** = เลือก route นั้น, ดับเบิลคลิก = แก้เวลาจอดของ Line
**แก้เส้นทางที่ลากผิด / เปลี่ยนราง:** ดับเบิลคลิกเส้นทาง > ปุ่ม "แก้เส้นทางบนราง" แล้ว คลิกที่จุดเดิม = ลบจุด,
คลิกบนราง = เพิ่มจุดต่อท้าย, Shift+คลิก = แทรกจุดกลางเส้น, Undo / Clear, Finish = บันทึก
(สายมาตรฐาน CITY/EXPRESS จะถูกแปลงเป็น LINEDEF ใหม่ให้ Trip นั้น)

**File > New Scenario** = แผนว่าง ไม่มี Trip เลย ให้สร้างเองด้วย Insert Line / Insert Trip

**Time Distance Diagram:** สลับแกนได้ (ปุ่มบน toolbar, View > สลับแกน หรือปุ่มในหน้าต่าง)
เวลาแนวตั้งแบบ FALKO หรือเวลาแนวนอน และตั้งช่วงเวลา / ช่วงสถานีได้ที่ View > ตั้งค่าแกน

**ชนิดรถ (Train Type):** เมนู Train Type > List of Train Types แสดงชนิดรถทั้งหมดพร้อมเวลาวิ่ง PTH-SVB โดยประมาณ
กด "เพิ่มชนิดรถใหม่" หรือ "คัดลอก" จากชนิดมาตรฐาน แล้วกำหนดความเร็วสูงสุด จำนวนตู้ ความยาว ความจุ เวลากลับหัว
ความเร่ง ความหน่วงเบรก (หรือกำหนดตัวคูณเวลาวิ่งเอง) ระบบแสดงทันทีว่าเวลาวิ่งเปลี่ยนไปเท่าไร (บันทึกเป็น `TRAINTYPEDEF`)

**Export ทั้งชุด (.zip):** เมนู Timetable > Export เลือกไฟล์ได้ทีละไฟล์หรือทั้งหมด แล้วดาวน์โหลดเป็น `<แผน>.zip`
ข้างในเป็นโฟลเดอร์รูปแบบเดียวกับ `แผนปัจจุบัน/CHW1510851215_130`:
`.FPL`, `.exp_fpl`, `.hst`/`.bup`, `.PFD`/`.exp_pfd`, `.par`, `.vicos500_fpl/_stt/_sdt/_tso/_snr`, `auftraege*`, `stoerungen`,
`zugdaten/*.zug`, Excel `(1 Raw)`, `(2 By Destinations)`, `(3 By Services)`, `(5 For PR-AERA1)` และ `README.txt` อธิบายทุกไฟล์
(ถ้ากด F6 จำลองแล้ว เลือกได้ว่าจะใช้เวลา Operative หรือ Simulated) ; ไฟล์ `*_intervalle` และ `sim_to_gr` ไม่ได้สร้าง เพราะต้องใช้แบบจำลองอาณัติสัญญาณจริง

**แก้ตารางแบบ FALKO:** Window > Track Topology + Timetable แล้ว **ดับเบิลคลิกวัตถุ** ในกราฟ
(Lines / Sets / Trips / Circulations / Vehicles / Depots) จะเปิดหน้าต่าง `Input: ...` แบบเดียวกับ FALKO
เช่นหน้าต่าง **Input: Trip** มีช่อง Slot ที่กรอกแบบ FALKO ได้เลย:

```
7-9:30 600        ช่วง 07:00-09:30 ทุก 600 วินาที (10 นาที)
7-9 600 300       headway หลายค่าวนซ้ำ (10 นาที, 5 นาที, 10, 5, ...)
8:10 5:20         เที่ยวเดี่ยวที่เวลา 08:10 และ 05:20
```

กด OK แล้วระบบสร้างตารางใหม่ทันที (เหมือนกด F5)

**คีย์ลัดเหมือน FALKO:** F1 คู่มือ, F2 Settings, F3 Vehicle Schedules, F5 Generate operative Timetable,
F6 Start Simulation, Ctrl+Z/Y, Ctrl+X/C/V (Trip ที่เลือก), Del, Page Up/Down (เลื่อน Time Distance Diagram)

## หน้า ตัวช่วยปรับความถี่ (frequency.html)

เปิดจากปุ่ม **ตัวช่วยปรับความถี่** บน title bar หรือเมนู File / Help

- **รถที่มีให้ใช้ (FLEET)** ปุ่ม + / - และปุ่ม "ตั้งให้พอดีกับที่ต้องใช้"
- **ปรับความถี่ด่วน** เลือก Trip, กรอกช่วงเวลาและความถี่ แล้วกด "ใช้" ระบบตัด Slot เดิมที่ทับช่วงนั้นให้เอง (รวมถึง Trip peak อื่น)
- **ตาราง Slot ของทุก Trip** แก้เวลาเริ่ม/สิ้นสุด/ความถี่ได้ตรง ๆ เห็นจำนวนเที่ยวและรถที่ต้องใช้ต่อช่วง
  และปุ่ม `7-9 420` ที่คัดลอกไปวางในช่อง Slot ของ FALKO จริงได้
- **ผลลัพธ์ทันที** รถที่ต้องใช้เทียบกับที่มี, กราฟความถี่ตลอดวัน, กราฟจำนวนรถบนสายทาง, ผลตรวจ conflict
- ปุ่ม **นำไปใช้ในหน้า FALKO** กลับไปหน้าหลักพร้อมแผนที่แก้

สูตร: **รถที่ต้องใช้ ≈ ปัดขึ้น( รอบวิ่งไป-กลับรวมกลับหัว / ความถี่ )**
เช่น รอบวิ่ง 57:42 นาที ความถี่ 7 นาที ต้องใช้ประมาณ 9 ขบวน (ตัวเลขจริงคำนวณจาก Vehicle Scheduling ทั้งวัน)

## แผนตัวอย่าง (File > Open Scenario)

- **วันธรรมดา 3_CHW1510851215_130** ถอดจากไฟล์ใน `แผนปัจจุบัน/` ผลตรงกับ Excel "3 By Services" ของแผนจริง
  (EB ออก PTH 04:30:00 ถึง SVB 04:55:12, WB แรกออก SVB 04:44:12, ใช้รถ 6 ขบวน)
- **วันหยุด CHW151215_130** (เฉพาะ City Line)
- **ตัวอย่างทดลอง peak ทุก 7 นาที** พร้อม Initial Delay

## ข้อจำกัด (สำคัญ)

- เวลาวิ่งใช้ค่าจากไฟล์ `vicos500_stt` ของ FALKO (ตรงกับแผนจริงที่ Run Level 1) ไม่ได้คำนวณพลศาสตร์รถไฟเต็มรูปแบบ
- ชนิดรถอื่นที่ไม่ใช่ city_line_130 ใช้ตัวคูณเวลาวิ่งโดยประมาณจากความเร็วสูงสุด
- ระยะ km ของสถานีคำนวณจากตำแหน่งชานชาลาเทียบหลักกิโลในไฟล์ .geo (ใช้วาดแผนภาพเท่านั้น)
- Line ที่ลากเอง: เวลาวิ่งยังคิดจากตาราง vicos500_stt รายสถานี (ไม่ได้คิดจากความยาว/ความเร็วของแต่ละท่อนราง) และเลือกราง city/express ได้แบบเดียวทั้งเส้น
- การตรวจ conflict ทำระดับสถานีและทิศทาง ไม่ได้ลงถึงระดับประแจ/route segment แบบ FALKO
- เมนูบางรายการของ FALKO จริงยังไม่รองรับ (Connection Trip, Global Optimization, Speed Distance, Power/Energy) จะแสดงเป็นสีจาง
- ผลจากเว็ปนี้ใช้ประกอบการวางแผน ตารางที่จะใช้จริงต้องสร้างและตรวจใน FALKO ก่อน export เข้า VICOS OC 501

## โครงสร้างไฟล์

```
Simulation FALKO/
├─ index.html              หน้า FALKO (หน้าต่างโปรแกรม)
├─ frequency.html          หน้า ตัวช่วยปรับความถี่
├─ README.md               ไฟล์นี้ (คู่มือผู้ใช้)
├─ AI_GUIDE.md / AGENTS.md คู่มือสำหรับนักพัฒนา/AI ที่มาทำต่อ
├─ css/
│  ├─ tokens.css           สี ขนาด ฟอนต์ (แก้ธีมที่นี่ที่เดียว)
│  ├─ base.css             ปุ่ม ช่องกรอก เมนู dialog ตาราง (ใช้ทั้งสองหน้า)
│  ├─ falko.css            หน้าต่างแบบ FALKO
│  └─ frequency.css        หน้า ตัวช่วยปรับความถี่
├─ js/
│  ├─ namespace.js         object กลาง window.FALKO
│  ├─ data/                ข้อมูลสายทาง (สถานี, เวลาวิ่ง, ชนิดรถ, แผนตัวอย่าง)
│  ├─ core/                ตรรกะล้วน ไม่แตะหน้าจอ (parser, expand, scheduling, operational, simulation, fpl, codeGen, codeEdit)
│  ├─ ui/                  ส่วนกลางของหน้าจอ (dom, store, dialog, menubar, toolbar, editor, charts, reference)
│  │  ├─ views/            หน้าต่างกราฟิก (topology, tdd, animation, delay, script)
│  │  └─ dialogs/          หน้าต่าง Input / Settings / List / File
│  ├─ pages/frequency.js   ตรรกะหน้า ตัวช่วยปรับความถี่
│  └─ app.js               ผูกหน้า FALKO ทั้งหมด (เมนู, toolbar, คีย์ลัด, สถานะ)
├─ docs/
│  ├─ DSL_REFERENCE.md     ไวยากรณ์โค้ดแผนทั้งหมด
│  └─ FALKO_FILE_FORMATS.md  รูปแบบไฟล์ FALKO ที่ถอดได้
├─ tests/core-test.html    เปิดในเบราว์เซอร์เพื่อทดสอบตรรกะ (ต้องขึ้น ALL PASS)
└─ tools/
   ├─ serve.ps1            เว็ปเซิร์ฟเวอร์ภายในเครื่อง (ไม่บังคับ)
   └─ build-topology.ps1   แปลง ARL_Mainline.geo -> js/data/topology.js (รันใหม่เมื่อแผนผังรางเปลี่ยน)
```
