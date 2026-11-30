# รูปแบบไฟล์ FALKO ที่ถอดได้

ถอดจากไฟล์จริงใน `แผนปัจจุบัน/`, `Falko Train data_Timetable/` และ `Vicos/sarl/FALKO/FALKO-OFFLINE/ARL_Mainline/`
ส่วนที่ยังไม่แน่ใจความหมายจะเขียนว่า **(ไม่แน่ใจ)**

## .FPL ตารางเชิงสัญลักษณ์ (Symbolic Timetable) "V 2"

```
V 2
f HW15101215_130 M1 0 -1 1 0 0 8 04:15 1 900 05:45 06:00 1 540 06:45 ... 0.803408
h L0 8 BTC_EB 30,25,30,45,0,0 HUM_CITY_EB 30,25,30,45,0,0 ... SVB_CITY_WB 180,180,180,180,0,0
F FZ1 city_line_130 6 1 11-17 1 DP1 1 DP1 1 DP1 0.547260
u U1 1 FZ1 3 HW15101215_130 HW855_130_79 HW855_130_1820 0.555649
c SARL 1 0.567580
```

| บรรทัด | ความหมาย |
|---|---|
| `f` | **Trip**: ชื่อ, Line set (M0, M1, ...), `0 -1 1 0 0` (ไม่แน่ใจ), จำนวน slot, แล้วทีละ slot: `เริ่ม 1 headway(วินาที) สิ้นสุด` ตัวเลขท้ายสุด = ตำแหน่งในหน้าจอ (ไม่แน่ใจ) |
| `h` | **เวลาจอดของ Line**: ชื่อ Line (L0, L1, ...), จำนวนชานชาลา, แล้วทีละชานชาลา `ชื่อ ค่า1,ค่า2,ค่า3,ค่า4,0,0` หรือ `$` = ใช้ค่าเริ่มต้น ค่าแรกคือเวลาจอดที่ใช้ ค่าที่ 2 และ 4 ดูเป็นต่ำสุด/สูงสุด (ไม่แน่ใจลำดับ) |
| `F` | **Vehicles**: รหัสกลุ่ม, ชนิดรถ (.zug), จำนวนรถ, `1`, ช่วงเลขรถ (11-17), depot ออก/ระหว่างวัน/เข้า |
| `u` | **Circulation**: เชื่อมกลุ่มรถ (FZ) กับ Trip ที่ระบุ |
| `c` | ชื่อเครือข่าย (SARL) |

ข้อสังเกต:
- ในไฟล์ .FPL ไม่ได้บอกว่า Line set M1 ใช้ Line L0/L1 คู่ไหน ข้อมูลนี้อยู่ใน `.PFD` และเห็นผลชัดใน `.exp_fpl`
- slot ที่ต่อกันเขียนเวลาสิ้นสุดของ slot ก่อนให้เท่ากับเวลาเริ่มของ slot ถัดไปได้ (เช่น `23:08 23:08`)

## .exp_fpl ตารางหลัง Expand

เหมือน .FPL แต่แยก Trip ตาม Line และเวลาเป็นวินาทีนับจากเที่ยงคืน

```
f HW15101215_130_L00 L0 ... 11 15300 1 900 21600 21600 1 540 24300 ...
f HW15101215_130_L10 L1 ... 11 17052 1 900 23352 ...
```

`_L10` เริ่ม 17052 ส่วน `_L00` เริ่ม 15300 จึงได้ OFFSET = 1752 วินาที = 29:12
(เวลาที่เที่ยว WB ออกจาก SVB หลังเที่ยว EB ออกจาก PTH) ค่านี้ใช้ใน `OFFSET` ของโค้ดแผน

## vicos500_stt เวลาวิ่งระหว่าง node

```
<ชื่อแผน> 1 <จำนวนบรรทัด>
2 <ระดับ 1-4> <node ต้น> <node ปลาย> <min> <max> <nominal>
```
เว็ปนี้ใช้ค่า nominal (ดู `js/data/runtimes.js`) ระดับ 1 ตรงกับเวลาในตาราง Excel ของแผนจริง

## vicos500_sdt เวลาจอดต่อสถานี

```
<node> <ทิศ 1|2> <min> <max> <nominal>
```

## ARL_Mainline.geo แผนผังรางจริง (Track Topology)

อยู่ที่ `Vicos/sarl/FALKO/FALKO-OFFLINE/ARL_Mainline/` แปลงเป็น `js/data/topology.js` ด้วย `tools/build-topology.ps1`

| ระเบียน | ตัวอย่าง | ความหมาย |
|---|---|---|
| `coord` | `coord 132 599203 200000 0` | node 132 อยู่ที่ x=599203, y=200000 (หน่วยวาดของ FALKO, x 0..1,000,000) |
| `connected` | `connected 2151 252 weiche 59 10 12.5 12.5 0 0 0 1` | ขอบ node 2151-252 ชนิด weiche (ประแจ) id 59 ยาว 10 ม. ความเร็ว 12.5 m/s |
| | ชนิด | `gleis` ราง, `weiche` ประแจ, `signal` สัญญาณ (ยาว 3 ม.), `kreuzung` ทางข้าม |
| `weiche` | `weiche w_59 59 2151 252 2152` | ประแจ 59 ปลายแหลมที่ node 2151 ขาไป 252 และ 2152 |
| `signal` | `signal s_82 82 2142 132 0` | สัญญาณ 82 ที่ node 2142 |
| `bhf` / `bstg` / `bhfgl` | `bhfgl PTH_EB 14 gleis 3 signal 0 gleis 608 ...` | สถานี / ชานชาลา / รางชานชาลา (รายการ element) |
| `kilo3` | `kilo3 97 1 12117 2 0` | หลักกิโลเมตร: node 97 = 12.117 กม. (ใช้คำนวณ km ของสถานี) |
| `fstr` | `fstr f_0 0 2142 132 1989 ...` | Fahrstraße (route) ระหว่างสัญญาณ รายการ node (ยังไม่ได้ใช้) |
| `dweg`, `dweg2`, `gfm`, `tunnel`, `istoss`, `haltepunkt` | | ข้อมูลระบบอาณัติสัญญาณ/จุดจอด (ยังไม่ได้ใช้) |

รางหลัก: y=150000 = ทิศ EB, y=200000 = ทิศ WB ; ชานชาลา MAS_EXPRESS เป็นรางแยก, HUM_CITY เป็นลูปนอกรางหลัก,
DP1 (depot) แยกออกจากรางหลักระหว่าง MAS กับ RKH ; ทั้งเส้น 1,332 node, 1,342 ขอบ, ประแจ 30 ตัว, สัญญาณ 81 ตัว

## vicos500_geo / .stationen แผนที่ node กับสถานี

| node | สถานี |
|---|---|
| 101 | PTH Phaya Thai |
| 102 | RPR Ratchaprarop |
| 2103 / 1103 | MAS Makkasan City / Express platform |
| 150 / 151 | DP1 depot ฝั่ง EB / WB |
| 104 | RKH Ramkhamhaeng |
| 2105 / 1105 | HUM Hua Mak City / Express |
| 106 | BTC Ban Thap Chang |
| 107 | LKB Lat Krabang |
| 2108 / 1108 | SVB Suvarnabhumi City / Express |

## .zug ข้อมูลชนิดรถ

| field | ความหมาย |
|---|---|
| `wendedauer` | เวลากลับหัวรถ (วินาที) |
| `zug_laenge` | ความยาวขบวน (ม.) |
| `wagenanzahl` | จำนวนตู้ |
| `max_zug_geschwindigkeit` | ความเร็วสูงสุด (m/s) |
| `beschleunigung` | ตารางความเร่งตามความเร็ว |
| `zug_kapazitaet` | ความจุผู้โดยสาร |
| `komfortbeschleunigung` / `komfortbremsung` | ความเร่ง/หน่วงที่สบาย |

## .par พารามิเตอร์ (ภาษาเยอรมัน)

มีค่าควบคุมการ regulation เช่น `regler_default_minimale_zugfolgezeit { 60 }` (headway ขั้นต่ำ 60 วินาที),
`regler_schwellwert_verspaetungsregelung { 20 }` (เริ่มควบคุมความล่าช้าเมื่อเกิน 20 วินาที),
และค่าการจำลอง `Animations-Parameter`, `Konstruktion+Simulation-Parameter` (ระบบอาณัติสัญญาณ LZB700)

## Excel ที่ export ออกมา

- `(1 Raw)` ข้อมูลดิบ
- `(2 By Destinations)` แยกตามปลายทาง
- `(3 By Services)` แผ่นละ 1 รถ (S1..S6) แถวละ 1 ขบวน คอลัมน์ Arrive/Departure ทุกสถานี เวลาเป็นเศษส่วนของวัน
- `(5 For PR-AERA1)` สำหรับประชาสัมพันธ์

เลขขบวน: `10VVSS` EB, `31VVSS` WB, `25VVSS` depot (VV = รถ, SS = ลำดับเที่ยว)
