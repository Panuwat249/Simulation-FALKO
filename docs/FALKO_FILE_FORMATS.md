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
- ในไฟล์ .FPL ไม่ได้บอกว่า Line set M1 ใช้ Line L0/L1 คู่ไหน ข้อมูลนี้อยู่ในบรรทัด `M` ของ `.PFD` (ดูด้านล่าง)
- ตัวเลขท้ายบรรทัด f / F / u / c (และ l / M / d ใน .PFD) = ตำแหน่งแนวตั้งในกราฟเชิงสัญลักษณ์ของ FALKO 0..1 (มาก = อยู่บน)
  ถ้าเท่ากันหมด วัตถุจะซ้อนกันในจุดเดียว ; เว็ปใช้ 1-(ลำดับ+1)/(จำนวน+1) ให้เรียงเหมือนหน้า Track Topology + Timetable
- `h` ใส่ทุกสถานีในช่วงของ Line เรียงตามตัวอักษร สถานีที่วิ่งผ่าน (ไม่จอด) = `$` ; ช่อง 6 ของ `f` = active (1/0)
- slot ที่ต่อกันเขียนเวลาสิ้นสุดของ slot ก่อนให้เท่ากับเวลาเริ่มของ slot ถัดไปได้ (เช่น `23:08 23:08`)

## .PFD โครงข่ายเส้นทาง (Paths) "V 4"  (สร้างโดย `js/core/falkoNet.js`)

ถอดจาก `แผนปัจจุบัน/CHW12_120/CHW12_120.PFD` (เปิดใน FALKO ได้) **ถ้าไม่มีบรรทัด `M` ที่ .FPL อ้างถึง FALKO จะขึ้น `Fatal Error: Path 'M0' unknown`**

```
V 4
r 6-12-1 0 0 rot 0            route: <node ต้น>-<node ปลาย>-<ลำดับ> ; ชื่อจะตั้งเป็นอะไรก็ได้ (แผน CHW15.. ใช้ R4, R5)
 26                            จำนวน node
 6 4 1785 844 ... 12           node 10 ตัวต่อบรรทัด (route มีการกลับหัวในตัวได้ เช่น 206 2027 2101 1636 207)
d DP1 1 20 3600 278 278 0 0 0.469782                       depot (node 278 = ทางเข้า/ออก)
l L2 schwarz 7 6-12-1 12-221-1 221-344-0                   Line: สี, จำนวน route, route... (บรรทัดต่อไป 4 ตัว/บรรทัด)
 344-106-1 106-131-1 131-137-0 137-206-1
 0 0 0 SARL $ 0.544350
v L2->L3 L2 L3 1 1 206-207-0   การต่อ Line->Line / DP1<->Line ; ช่องที่ 4 = 1 เมื่อกลับหัวที่สถานีเดียวกัน
M M1 L2;L3 1 1875 1 0 2 L2 L3 0.456201                     Set: "La+Lb" (ช่อง 4 = 0, ช่อง 6 = เวลากลับหัว วินาที)
M M0 L0+L1 1 0 1 296 2 L0 L1 0.775589                      หรือ "La;Lb" (ช่อง 4 = offset วินาที ของเที่ยวกลับ, ช่อง 6 = 0)
```

- route ของ Line ต่อกันระหว่าง **จุดจอด** ของแต่ละสถานี = node ที่สองนับจากปลายชานชาลาด้านทิศที่วิ่ง
  (PTH_EB: EB 6, WB 1280 ; RPR_EB 12 ; MAS_CITY_EB 221 ; SVB_CITY_WB: EB 206, WB 207 ; LKB_WB 141 ; MAS_CITY_WB 230 ; RPR_WB 15)
- ไฟล์จริงใช้ชานชาลา SVB_CITY_WB (รางกลาง) สำหรับ EB สาย City และ PTH_EB สำหรับ WB ที่มาถึง PTH
- `.exp_pfd` = เฉพาะ route ของ Line + `d` + `l` (ไม่มี `v`, `M`)
- เว็ปเขียน Set ไป-กลับเป็น `La;Lb <offset>` เสมอ (offset = เวลาเที่ยวกลับออกปลายทาง - เที่ยวไปออกต้นทาง ตรงกับ .exp_fpl)
  ถ้าเขียน `La+Lb` FALKO คำนวณเวลาเที่ยวกลับเอง ช้ากว่าเว็ป 3-4 นาที -> รถกลับไม่ทันเที่ยวถัดไป FALKO ใช้รถที่รออยู่แทน
  -> 2 ขบวนชนกันที่ชานชาลา PTH_EB (วงแดงใน Time Distance Diagram ของ FALKO) ; FALKO เองกลับหัวได้สั้นสุด PTH 60 วิ, SVB 120 วิ
- ปลายทางกลับหัวบนชานชาลาเดียวกัน: City SVB = SVB_CITY_WB (206 -> 207), PTH = PTH_EB (1280 -> 6) ; Express SVB_EXPRESS_EB, MAS_EXPRESS_EB
  (เว็ปใช้ค่าเหล่านี้เป็นค่าเริ่มต้นใน `topology.platformName`) ; ถ้าใช้ชานชาลาต่างกัน route การต่อต้องกลับหัวกลางทาง -> FALKO จำลองไม่ได้
- route ต้องวิ่งตามทิศราง (ราง EB y=150000 ไปตะวันออก, ราง WB y=200000 ไปตะวันตก) วิ่งสวนทิศผ่านประแจ (เช่น node 34 ทางตะวันออกของ MAS)
  -> Simulation: "Node 34: There is no overlap at the stopping point" ; falkoNet ใช้ `wrongWayCost`
- เที่ยว depot <-> SVB ในไฟล์จริงกลับหัวที่ node 318 (สัญญาณ H6041) หน้า depot: `278-207-0`, `206-278-0` ; depot <-> PTH วิ่งตรง
- .par `Weg-Zeit-Parameter startzeit/endzeit` = หน้าต่าง Time Distance Diagram (แม่แบบเป็น 24:00-25:00 -> จอว่าง) เว็ปตั้งเป็น 3 ชม.แรกที่มีเที่ยว
- ไฟล์ FALKO ทุกไฟล์ขึ้นบรรทัดแบบ CRLF

## .par ที่ Export (แม่แบบ `js/data/parTemplate.js` = `แผนปัจจุบัน/3_CHW1510851215_130/3_CHW1510851215_130.par` แผนที่ใช้งานจริง)

- หาส่วนด้วยหัวที่ต้นบรรทัด: แม่แบบมี `Topologie+Fahrplan-Parameter {` อยู่ก่อน `Fahrplan-Parameter {` (`exportPack.secStart`)
- แผนจริงมีกลยุทธ์ `M` 139 ข้อ (= ผู้วางแผนเลื่อนเที่ยวเองทีละเที่ยวเพื่อแก้ conflict) ; ตารางดิบของแผนนี้ใน FALKO จึงชนที่ PTH
  เว็ปจำลองกติกาเดียวกัน (ปลายทางมีชานชาลากลับหัวเดียว PTH_EB / SVB_CITY_WB, รถต้องออกก่อนคันถัดไปเข้า 60 วินาที)
  แล้วได้ conflict ดิบที่ PTH ตรงกับเที่ยวที่แผนจริงเลื่อน ; ใส่กลยุทธ์ทั้ง 146 ข้อ (`STRATEGY`) แล้วเหลือ 0 เหมือน FALKO (ล็อกไว้ใน tests/core-test.html)
- รูปแบบกลยุทธ์ M (ช่องว่าง = `\s`, เวลา hh:mm:ss หรือ hh:mm):
  `M\s]v,k[\s+00:01:00` เลื่อนทั้งเที่ยว (พบ `]v,k]` ด้วย) ; `M\sv,k,A,B\s+00:00:30` เพิ่มเวลาวิ่งช่วง A->B ; `M\sv,k,PTH\sPTH_WB` ใช้ชานชาลานั้น
  v = เลขรถ, k = เที่ยวที่ k ของรถใน .hst (เรียงเวลา ; ออก depot = 2 เที่ยว `DP1->L0` ถึง MAS แล้ว `L1` MAS->PTH ; เข้า depot = 1)
  ที่อยู่ครบตามคู่มือ 9.3.2: `v` (ทั้งวัน), `v,k`, `v,k,ST`, `v,k,m`, `v,k,A,B` ... ; รายการรถ `1;3-5` ; `$`/-1 = เที่ยวสุดท้าย
  **เวลาอ่านจากซ้าย h:m:s**: `M\s15\s-30` = -30 **ชั่วโมง** (ยืนยันจาก `Mawin_Test_1.bup`: รถ 11,12,14,15 ถูกย้าย -108000 วินาที
  ออกนอกวัน -> FALKO แสดง conflict 0 แบบหลอก) ; 30 วินาทีต้องเขียน `-00:00:30`
- `.bup` = ตารางหลังใช้กลยุทธ์ (ต่างจาก .hst ที่เป็นก่อนกลยุทธ์) ใช้ตรวจว่ากลยุทธ์ทำอะไรจริง
- .hst = ตารางที่ FALKO จัดรถแล้ว (ก่อนกลยุทธ์) ; .PFD `M M0 L2+L3 1 0 1 30` = Set ไป-กลับ เวลากลับหัว 30 วิ (เว็ป: `TURN 0:30`)

- `Fahrplan-Parameter / default_slot_anzahl` = จำนวนช่อง Slot ที่หน้าต่าง Input: Trip ของ FALKO แสดง
  ไม่มีค่านี้ FALKO ใช้ค่าเริ่มต้น 3 ช่อง (คู่มือ Operating Handbook 6.4) ; เว็ปตั้ง = จำนวน Slot มากสุดของแผน และหน้า Input: Trip ของเว็ปแสดงเท่ากัน
- ค่าที่แก้ตามแผน: zugtyp, fahrzeit_reserve, nom_haltezeit, spez_nom_haltezeiten, mit_depot_fahrten, leerfahrt->nutzfahrt (อ้างชื่อ Line), linienfarbe, langsam_fahrstellen
- ไฟล์เป็น Windows-1252 (มีส่วน `Störungs-Parameter`) ค่าที่มีช่องว่างในตัวเขียน `\s`
- อย่าเพิ่มส่วน (section) ที่ FALKO ไม่รู้จัก
- `Betriebs-Parameter / strategien`: ต้องตัดกลยุทธ์ที่อ้างเลขขบวน (`M 22,4[ +00:00:30` = Buffer reducing modification, `m/c/d/cr`)
  ของแผนต้นแบบออก ไม่งั้น FALKO: "Buffer reducing modification Strategy in line 29: Train '22' does not exist" แล้วใช้เมนูไม่ได้
  ; `zugnummern` (Standzeiten / Verspaetungsverlauf) ใช้เลขรถของแผน

## เวลาแก้ไขไฟล์ (สำคัญ)

FALKO ตรวจว่าไฟล์ผลลัพธ์ใหม่กว่าไฟล์ต้นทาง ไม่งั้นถาม "Data Object 'Expanded Timetable' (...exp_pfd) is not up-to-date ! Proceed with re-generation"
ลำดับในไฟล์จริง: .FPL/.PFD -> .exp_fpl/.exp_pfd (+2 วิ) -> stoerung -> .hst (+6) -> auftraege*, init_intervalle, .bup (+8) -> oper_intervalle (+16) -> .par (+18)
เว็ปตั้งเวลาใน .zip ตามลำดับนี้ (`exportPack.stageOf`) ; แตก zip ด้วย Windows Extract All / 7-Zip จะคงเวลาไว้

## init_intervalle / oper_intervalle / simu_intervalle / sim_to_gr  (สร้างโดย `js/core/intervalle.js`)

```
P T 17293 90514                         เวลาออก depot ครั้งแรก .. เข้า depot ครั้งสุดท้าย (simu = ช่วงเวลาจำลอง)
T 683 67 491 490                        ตารางท่อนเส้นทาง (Teilfahrstrasse) 840 แถว เหมือนกันทุกแผน (js/data/intervalleRef.js)
F                                       เริ่มช่วงตาราง 600 วินาที (Routing-Parameter teilfahrplan_laenge)
N 1 0 21 2449 683 17300 17305 17305 17323 0 491 490 21
   ลำดับ, คำสั่ง, รถ, route id, T id, เวลาขอ (= เวลาเข้าท่อนก่อนหน้า), เวลาเข้า x2, เวลาปล่อย (= เข้า + ความยาวขบวน/ความเร็ว), 0, node ต้น, node ปลาย, รถ
k 0 2333                                ช่วงลำดับที่ (N-1) จอง resource 2333 (ขึ้นกับ T id)
```
- ลำดับ N นับต่อกันทีละรถตามเวลา ; simu_intervalle ของจริงมีแค่ P + ตาราง T
- `route id` และ `resource` ต่อ T id ถอดจากไฟล์ init_intervalle ของ 3 แผนจริง (`tools/build-intervalle.ps1`) ครอบคลุม 243/840 ท่อน
- sim_to_gr: `E <เวลา>`, `CA <node> <node> g` (ท่อนที่จองแล้ว), `C <รถ>` (รถเข้าระบบ), `z2 <รถ> <รถ> <ระยะ> <node> <node> <ค่า> 0 0` (ตำแหน่ง),
  `S` (สัญญาณเปลี่ยนสี), `G`, `T2`, `H2` ; ไฟล์จริงบันทึกแค่ช่วงสั้น ๆ ตอนเริ่มจำลอง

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

### ทิศของสัญญาณใน .geo

ระเบียน `connected <a> <b> signal <id> 3 <v> <v> 0 0 <flag> <ลำดับ>` : รถที่ผ่านสัญญาณวิ่งจาก node a ไป b
(x ของ b มากกว่า a = ทิศ EB ไป SVB, น้อยกว่า = ทิศ WB ไป PTH)
flag: `1` = ทิศปกติของรางนั้น, `-1` = ทิศสวน, `0` = ราง siding, `2` = สัญญาณปลายทาง (ใช้ได้สองทิศ)
บนรางหลัก y=150000 (ราง EB) มีสัญญาณทิศ EB 12 ตัว + ทิศสวน 14 ตัว ; y=200000 (ราง WB) ทิศ WB 16 ตัว + ทิศสวน 12 ตัว

## เอกสารประกอบแผนผัง (PDF ในโฟลเดอร์ Falko)

| เอกสาร | ข้อมูลที่ใช้ |
|---|---|
| `Speed Profile.pdf` | ตาราง No./Start/End/Gradient/VG/Vy/Vz/Vmax_train ทุกช่วง chainage ของราง EB/WB (normal/opposite), siding MAS Express, HUM East/West, SVB East/West, ทางเข้า depot track 11/12, test track ; ความเร็วผ่านประแจทางเลี้ยว 50 km/h (T8141-T8144 = 40) |
| `SIG0108_Specification ATP Speed Profile FALKO` | รถ: decel 0.7 m/s², jerk 0.75, ยาว 204 m, turn 20 s ; dwell city 30 s / ปลายทาง 180 s ; ระยะ/เวลาวิ่ง city line PTH-SVB 28,600 m |
| `Visio-Overall System Layout (Thai 2007-08-09)` | ชื่อสัญญาณ F90xx-F94xx (เลขคี่ราง EB, เลขคู่ราง WB), H60xx, S70xx, ประแจ T80xx, chainage ; ข้อความหมุน 90° (Tm `0 4.08 -4.08 0 x y`) แนวยาวเส้นทาง = แกน y ของหน้า |
| `SIG0101_C_Double Rail Track Layout` | ภาพเวกเตอร์ (ไม่มีข้อความให้ดึง) |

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

## ไฟล์ปฏิบัติการ / VICOS (สร้างได้จาก Timetable > Export .zip)

| ไฟล์ | รูปแบบบรรทัด (ถอดจากไฟล์จริง) |
|---|---|
| `.hst` / `.bup` | `V 11` ; `f <line> <รถ> <รถ> 0 0 1 <ตู้> 1 <ชนิดรถ> <L0 / DP1->L0> SARL $ <ทิศ 0=EB 1=WB>` ; `h <สถานี> <ถึง> <ออก> <ชานชาลา> <ระยะจากจุดก่อน m> 1 $ <dwell>` |
| `.vicos500_fpl` | หัว `<แผน> 1 <จำนวนบรรทัด>` ; `<เลขขบวน> 2 <R/E> 999 <node> <node ต้นทาง> <ทิศ 2=EB 1=WB> 1 <จอด 1/ผ่าน 0> <ถึง> <ออก หรือ -1> <ขบวนก่อน/ถัดไป หรือ ------>` |
| `.vicos500_tso` | `<รถ> <ลำดับ> <node> <เวลา> <node> <เวลา>` (ความหมายยังไม่ยืนยัน) |
| `.vicos500_snr` | `<เลขรถ> <ลำดับ>` |
| `auftraege.*` | `<id> <รถ> <รถ> <line> <ชื่อ line> g_<ราง> g_<ราง> <ออก> <ถึง> <ยาว> <vmax m/s>  <กลับหัว> <กลับหัว> <ชนิดรถ> <ตู้> 1 1 <ชนิด> SARL 0 1 $ $ <ทิศ>` |
| `auftraege_halte.*` | `<id> <รถ> <line> <line> <ชานชาลา> <ออก> <ปลายทาง 0/1> <ทิศ> <dwell> <ถึง> 0 1 $` |
| `stoerungen.*` | `tuer_stoerung <ชื่อ> <เวลา> <รถ> <สถานี> <วินาที>` |

ตัวอย่างที่ตรวจแล้ว: ระยะทางในคอลัมน์ `h` ที่เว็ปคำนวณจากแผนผังราง (RPR 828 m, MAS 2178 m, RKH 4225 m) ใกล้กับไฟล์จริง (802, 2232, 4184 m)

## Excel ที่ export ออกมา

- `(1 Raw)` ข้อมูลดิบ
- `(2 By Destinations)` แยกตามปลายทาง
- `(3 By Services)` แผ่นละ 1 รถ (S1..S6) แถวละ 1 ขบวน คอลัมน์ Arrive/Departure ทุกสถานี เวลาเป็นเศษส่วนของวัน
- `(5 For PR-AERA1)` สำหรับประชาสัมพันธ์

เลขขบวน: `10VVSS` EB, `31VVSS` WB, `25VVSS` depot (VV = รถ, SS = ลำดับเที่ยว)
