# คู่มือโค้ดแผน (DSL Reference)

โค้ดแผนคือข้อความธรรมดาที่บอกระบบว่าจะเดินรถอย่างไร เทียบได้กับตารางเชิงสัญลักษณ์ของ FALKO
ไม่ต้องเขียนเองก็ได้: หน้าต่าง Input (ดับเบิลคลิกวัตถุใน Track Topology + Timetable), เมนู Settings
และหน้า ตัวช่วยปรับความถี่ จะเขียนโค้ดนี้ให้อัตโนมัติ ดู/แก้โค้ดได้ที่ Window > Timetable Script

## เทียบช่องในหน้าต่าง FALKO กับคำสั่ง

| หน้าต่าง FALKO | ช่อง | คำสั่ง |
|---|---|---|
| Timetable > Insert Line (คลิกบนราง) | Name, Color, Stops | `LINEDEF R1 CITY PTH RPR MAS COLOR #2a78d6` |
| Input: Trip | Name, Line/Set | `TRIP ชื่อ LINE CITY [DIR EB\|WB]` |
| Input: Trip | Slot `7-9:30 600` | `SLOT 07:00 09:30 EVERY 10:00` |
| Input: Trip | Slot `8:10 5:20` | `DEPART 08:10 05:20` |
| Input: Trip | active / Gap | `ACTIVE NO` / `GAP 30` |
| Input: Line | Stops / modify Times | `DWELL สถานี วินาที EB\|WB` |
| Input: Set | Ser. Gap | `OFFSET m:s` |
| Input: Vehicles | Train Type, Numbers `11-16` | `TRAINTYPE ...`, `FLEET 6` |
| Train Type > Insert Train Type (.zug) | ความเร็ว, ตู้, ความยาว, ความจุ, กลับหัว, เร่ง, เบรก | `TRAINTYPEDEF city_fast VMAX 160 CARS 6 ...` |
| Input: Depot | Capacity, Minimum Dwell Time | `DEPOT DP1 CAPACITY n`, `IDLE m:s` |
| Settings > Construction | Pull-Out/Pull-In, Runtime Reserve, Turn Time | `PULLINOUT`, `RUNFACTOR`, `MINTURN`, `RUNLEVEL` |
| Settings > Operational Planning | Min/Max headway | `MINHEADWAY`, `MAXHEADWAY` |
| Simulation > Insert Initial Delay | ขบวน, สถานี, เวลา | `DELAY EB 07:30 RKH 4:00` |
| Simulation > Speed Restrictions (Slow speed sections) | ช่วง chainage, ความเร็ว, ทิศ | `TSR 24+900 25+500 60 EB` |

## กติกาทั่วไป

- 1 บรรทัด = 1 คำสั่ง ตัวพิมพ์เล็กหรือใหญ่ก็ได้ (ยกเว้นชื่อ TRIP และชื่อชนิดรถ)
- ข้อความหลัง `#` คือคอมเมนต์
- **เวลา (clock)**: `HH:MM` หรือ `HH:MM:SS` เกิน 24:00 ได้ เช่น `24:10` = 00:10 ของคืนนั้น
- **ระยะเวลา (duration)**: `8:55` (นาที:วินาที), `535s` หรือ `535` (วินาที), `9m` (นาที), `1h`
- ช่วงเวลาเขียน `07:00 09:00` หรือ `07:00-09:00` ก็ได้
- บรรทัดที่ผิด ระบบจะบอกเลขบรรทัดและเหตุผล (แถบเลขบรรทัดเป็นสีแดง)

## โครงสร้างไฟล์

```
PLAN <ชื่อแผน>
<คำสั่งระดับแผน ...>

TRIP <ชื่อ> [LINE <สาย>] [DIR <ทิศ>]
  SLOT ...
  DWELL ...
  OFFSET ...
END

DELAY ...          (ไม่บังคับ, ใช้ตอนจำลอง)
```

## คำสั่งระดับแผน

| คำสั่ง | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `PLAN ชื่อ` | UNTITLED | ชื่อแผน ใช้ตั้งชื่อไฟล์ export |
| `TRAINTYPE ชนิด` | city_line_130 | ชนิดรถจากไฟล์ `.zug` (รายชื่อใน `js/data/trainTypes.js`) |
| `FLEET n` | ไม่จำกัด | จำนวนรถที่มี ถ้าตารางต้องใช้มากกว่านี้จะเป็น error |
| `DEPOT DP1 CAPACITY n` | DP1, 100 | depot และความจุ |
| `RUNLEVEL 1-4` | 1 | ระดับเวลาวิ่งจากไฟล์ `vicos500_stt` (1 = ตรงกับแผนจริง, 4 = เร็วสุด) |
| `RUNFACTOR x` | 1 | คูณเวลาวิ่ง เช่น `1.05` หรือ `5%` = เผื่อเวลาวิ่ง 5% |
| `MINHEADWAY t` | 2:00 | ระยะห่างขั้นต่ำระหว่างขบวนทิศเดียวกันที่สถานีเดียวกัน ต่ำกว่า = conflict ; เที่ยวเข้า/ออก depot และวิ่งเปล่าถูกเลื่อนเวลาอัตโนมัติให้ห่างอย่างน้อยเท่านี้และไม่แซงกัน (แซงได้เฉพาะในสถานี MAS, HUM ที่มีรางหลีก ; ระหว่างสถานีแซงไม่ได้ = conflict OVERTAKE) ; นอกจากนี้ตรวจ ROUTE = จองท่อนเส้นทาง/ประแจเดียวกันห่างกันไม่ถึง 60 วินาที แบบ Routing ของ FALKO (เช่น ทางข้ามหน้า SVB) ; หน้า "ตัวช่วยปรับความถี่" มีปุ่มหาเวลาเริ่มที่ไม่ conflict ให้อัตโนมัติ |
| `MAXHEADWAY t` | ไม่ตรวจ | เตือนเมื่อรถห่างกันเกินค่านี้ |
| `MINTURN t` | 1:00 | เวลากลับหัวรถขั้นต่ำที่ปลายทาง |
| `IDLE t` | 40:00 | รถว่างที่ปลายทางนานเกินนี้จะถูกส่งเข้า depot |
| `PASSBONUS t` | 20 | วินาทีที่ประหยัดได้เมื่อวิ่งผ่านสถานีโดยไม่จอด (สาย Express) |
| `RECOVERY t` | 0 | ตอนจำลอง: รถล่าช้าลดเวลาจอดได้สถานีละเท่านี้ |
| `TRAINTYPEDEF ชื่อ VMAX km/h [CARS n] [LENGTH m] [CAPACITY n] [TURN s] [ACCEL m/s²] [DECEL m/s²] [RUNFACTOR x]` | - | ชนิดรถที่สร้างเอง (Train Type > Insert Train Type) ใช้ด้วย `TRAINTYPE ชื่อ` ; ตัวคูณเวลาวิ่งคำนวณจาก VMAX/ACCEL/DECEL เทียบ city_line_130 หรือกำหนดตรงด้วย RUNFACTOR |
| `LINEDEF ชื่อ CITY\|EXPRESS สถานี1 สถานี2 ... [COLOR #hex] [VIA n1 n2 ...] [VIAWB n1 n2 ...]` | - | Line ที่สร้างจากการคลิกบนราง (Timetable > Insert Line) สถานีที่ระบุ = จอด, สถานีในช่วงที่ไม่ระบุ = วิ่งผ่าน ; ใช้ใน `TRIP ... LINE ชื่อ`. `VIA` / `VIAWB` = หมายเลข node (ARL_Mainline.geo) ที่คลิกบนรางของทิศ EB / WB ตามลำดับ: เส้นทาง, ชานชาลา (เช่น รางกลางที่ SVB = `SVB_CITY_WB`), animation, export และความเร็วจำกัด (siding ใน Speed Profile) ใช้รางที่ลากจริง ; ไม่ใส่ = ใช้ชานชาลาตามชนิดสาย. แก้ได้ที่ ดับเบิลคลิกเส้นทาง > แก้เส้นทางบนราง |
| `TSR จาก ถึง km/h [EB\|WB\|BOTH] [NOTE ข้อความ]` | - | Temporary Speed Restriction ตาม chainage (`24+900`, `24.9` กม. หรือ `24900` ม.) ; เวลาวิ่งช่วงนั้นคำนวณใหม่ตาม Speed Profile + ความเร่ง/เบรกของรถ ; แสดงกรอบแดงบนแผนผัง |
| `PULLINOUT ALL\|NONE` | ALL | สร้างเที่ยว Pull-Out/Pull-In เข้าออก depot หรือไม่ (= Settings > Construction > Generate Pull-Out/Pull-In Trips) |

## บล็อก TRIP (= Trip ใน FALKO)

```
TRIP <ชื่อ> LINE <CITY|EXPRESS|EXPRESS_PTH> DIR <BOTH|EB|WB>
```

- `LINE` ค่าเริ่มต้น CITY (จอดทุกสถานี PTH-SVB) ดูรายการใน `FALKO.data.lines`
- `DIR` ค่าเริ่มต้น BOTH: ทุกเวลาใน SLOT จะได้ 1 เที่ยว EB (ออก PTH) + 1 เที่ยว WB (ออก SVB ตาม OFFSET)

คำสั่งในบล็อก:

| คำสั่ง | ความหมาย |
|---|---|
| `SLOT เริ่ม สิ้นสุด EVERY ความถี่ [ความถี่2 ...]` | ออกจากต้นทางที่ เริ่ม, เริ่ม+ความถี่, ... ไม่เกิน สิ้นสุด (= ช่อง Slot ใน FALKO `7-9 540`) ถ้าใส่หลายค่าจะวนซ้ำเป็นรอบ (`7-9 600 300`) |
| `DEPART เวลา1 เวลา2 ...` | เที่ยวเดี่ยวตามเวลาที่ระบุ (= Slot แบบรายการเวลา `8:10 5:20`) |
| `GAP t` | เลื่อนเวลาทุกเที่ยวของ Trip นี้ (= Gap ใน Input: Trip) |
| `ACTIVE YES\|NO` | NO = ไม่นำ Trip นี้ไปสร้างตาราง (= ช่อง active) |
| `DWELL ALL t [EB\|WB]` | เวลาจอดทุกสถานีระหว่างทาง (ไม่รวมต้น/ปลายทาง) |
| `DWELL สถานี t [EB\|WB]` | เวลาจอดเฉพาะสถานี ถ้าเป็น PTH/SVB คือเวลาจอดกลับหัวรถ (ค่าเริ่มต้น 180) |
| `OFFSET t` | เที่ยว WB ออก SVB หลังเที่ยว EB ออก PTH เท่านี้ ไม่ใส่ = เวลาวิ่ง EB + DWELL ที่ SVB + TURN |
| `TURN t` | เวลากลับหัวของ Set นี้ (.PFD `M M0 L2+L3 1 0 1 30` = 30 วิ) ใช้คิด OFFSET อัตโนมัติ ไม่ใส่ = MINTURN |
| `END` | ปิดบล็อก |

ลำดับการเลือกเวลาจอด: `DWELL สถานี ทิศ` > `DWELL สถานี` > `DWELL ALL ทิศ` > `DWELL ALL` > 30 วินาที

> SLOT ที่ต่อกัน ถ้าเวลาออกซ้ำกันห่างไม่ถึง 30 วินาที ระบบนับเป็นเที่ยวเดียว
> (เหมือนไฟล์ FALKO ที่เขียน `23:08 23:08` ต่อกัน)

## DELAY (จำลองเหตุขัดข้อง)

```
DELAY EB 07:30 RKH 4:00        # ขบวน EB ขบวนแรกที่ออกต้นทาง ณ/หลัง 07:30 ค้างที่ RKH เพิ่ม 4 นาที
DELAY 100104 MAS 2:00          # ระบุเลขขบวนตรง ๆ (ดูเลขในแท็บ By Services)
```

เขียนได้หลายบรรทัด ผลดูที่แท็บ **จำลองการเดินรถ** (เลือก "จำลองจริง"), แผนภาพ (เส้นประแดง) และแท็บ **ปัญหา**

## STRATEGY (กลยุทธ์ M ของ FALKO = เลื่อนเที่ยวทีละเที่ยวเพื่อแก้ conflict)

```
STRATEGY M ]11,6[ +00:01:00              # รถ 11 เที่ยวที่ 6 เลื่อนทั้งเที่ยว +1 นาที (ติดลบ = เร็วขึ้น ; +00:02 = 2 นาที)
STRATEGY M 11,6,BTC,HUM_CITY +00:00:30   # เพิ่มเวลาวิ่งช่วง BTC -> HUM ของเที่ยวนั้น
STRATEGY M 13,34,PTH PTH_WB              # เที่ยวนั้นกลับหัวที่ชานชาลา PTH_WB
```

- เหมือนบรรทัดใน `.par` (Betriebs-Parameter / strategien) ที่เปลี่ยน `\s` เป็นช่องว่าง ; ใช้หลังจัดรถ (Vehicle Scheduling)
- เลขเที่ยวนับแบบ FALKO: ทุกเที่ยวของรถคันนั้นเรียงตามเวลา เที่ยวออก depot นับ 2 (DP1 -> MAS, MAS -> PTH) ; เลขรถ 11, 12 ...
- เปิดไฟล์ FALKO โดยเลือก .FPL + .PFD + .par พร้อมกัน ระบบใส่ STRATEGY ให้เอง และ Export เขียนกลับลง .par
- กลยุทธ์อ้าง "รถ/เที่ยวที่" จึงผูกกับตารางเดิม ถ้าเปลี่ยนความถี่แล้วเลขเที่ยวเลื่อน ต้องลบ/แก้ STRATEGY ใหม่ (FALKO ก็เป็นแบบนี้)

## รหัสสถานี

`PTH` พญาไท, `RPR` ราชปรารภ, `MAS` มักกะสัน, `RKH` รามคำแหง, `HUM` หัวหมาก,
`BTC` บ้านทับช้าง, `LKB` ลาดกระบัง, `SVB` สุวรรณภูมิ

## เลขขบวนที่ระบบสร้าง

รูปแบบเดียวกับไฟล์ Excel ของแผนจริง: `10VVSS` = EB, `31VVSS` = WB, `25VVSS` = เข้า/ออก depot
(VV = ลำดับรถ, SS = ลำดับเที่ยวของรถคันนั้น)

## สูตรที่ใช้ (ไว้ตรวจมือ)

- เวลาวิ่งต่อเที่ยว = ผลรวมเวลาวิ่งระหว่าง node (`vicos500_stt`) x RUNFACTOR x ตัวคูณชนิดรถ + เวลาจอดระหว่างทาง
- เวลากลับหัว = max(MINTURN, เวลากลับหัวของชนิดรถ, DWELL ที่ปลายทางของเที่ยวนั้น)
- รอบวิ่ง = EB + กลับหัว SVB + WB + กลับหัว PTH
- รถที่ต้องใช้โดยประมาณ = ceil(รอบวิ่ง / ความถี่)

## ตัวอย่างงานที่พบบ่อย

**เพิ่มความถี่ช่วงเย็น 17:00-20:00 เป็นทุก 8 นาที**
```
  SLOT 17:00 20:00 EVERY 8:00
```
(อย่าลืมแก้ SLOT เดิมไม่ให้ทับช่วงนี้ หรือใช้แท็บ ตัวช่วยปรับความถี่)

**ลดเวลาจอดกลับหัวที่ปลายทางเพื่อประหยัดรถ**
```
  DWELL PTH 60
  DWELL SVB 90
```

**เพิ่ม Express MAS-SVB**
```
TRIP EXP LINE EXPRESS
  SLOT 06:00 22:00 EVERY 15:00
  DWELL MAS 240
  DWELL SVB 240
END
```

**ทดสอบผลกระทบถ้ารถค้าง 5 นาทีช่วง peak**
```
DELAY EB 08:00 MAS 5:00
RECOVERY 0:05
```
