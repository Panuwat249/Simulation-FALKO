# AI_GUIDE: คู่มือสำหรับนักพัฒนาและ AI ที่มาทำงานต่อ

อ่านไฟล์นี้ก่อนแก้โค้ด ใช้เวลาไม่เกิน 5 นาที

## ภาพรวม

เว็ปแบบ static (HTML/CSS/JS ล้วน) ที่จำลองโปรแกรม FALKO (Siemens) สำหรับ Airport Rail Link
- `index.html` = หน้าต่างแบบ FALKO (เมนู 12 เมนู, toolbar, หน้าต่างกราฟิก, dialog "Input: ...", status bar)
- `frequency.html` = หน้า ตัวช่วยปรับความถี่ (การ์ดขอบมน)
ทั้งสองหน้าใช้ **โค้ดแผน (DSL)** ชุดเดียวกันเป็นข้อมูลหลัก เก็บใน localStorage (`js/ui/store.js`)

อ้างอิงหน้าตา FALKO จริง: `Vicos/sarl/FALKO/FALKO/FALKO-OFFLINE/benutzerhandbuch/`
(`gui.htm` = เมนู/toolbar/คีย์ลัด, `fahrplan_editor.htm` = หน้าต่าง Input: Trip/Line/Vehicles/Depot,
รูป `images/gui.gif`, `topo+fpl_fahrten.gif`, `wegzeit.gif`, `animation.gif`, `umlaeufe.gif`, `fpl.gif`)
GIF แปลงเป็น PNG ดูได้ด้วย PowerShell `System.Drawing` (เครื่องนี้ไม่มี Python/Node)

**ข้อจำกัดที่ตั้งใจไว้ (อย่าเปลี่ยนถ้าไม่จำเป็น)**
- ไม่มี build step, ไม่ใช้ npm, ไม่ใช้ ES module: ต้องเปิด `index.html` ด้วยดับเบิลคลิก (file://) ได้
- ไม่โหลด library จาก CDN
- ทุกไฟล์แขวนของไว้ใต้ `window.FALKO` (ดู `js/namespace.js`)

## การไหลของข้อมูล

```
โค้ดแผน (ข้อความ)  <── หน้าต่าง Input/Settings แก้ผ่าน core/codeGen + core/codeEdit
   │  core/parser.js        parse()          -> model  (ตารางเชิงสัญลักษณ์)
   │  core/expand.js        run(model)       -> runs[]  = Construction / Expand Timetable
   │  core/scheduling.js    run(model,runs)  -> {vehicles, allRuns}  = Vehicle Scheduling
   │  core/strategy.js      apply(model,sched) กลยุทธ์ M ของ FALKO (STRATEGY) เลื่อนเที่ยว/ชานชาลารายเที่ยว
   │  core/operational.js   run(model,sched) -> {conflicts, headways, stats} = Operational Planning / Routing
   │  core/simulation.js    run(model,sched) -> {actual, summary}   = Simulation
   ▼
core/pipeline.js generate(text) -> R
   ▼
index.html : js/app.js  -> views/*.render(R, state)  (state.simulated = หลังกด F6)
frequency.html : js/pages/frequency.js
```

กติกา: `js/core/*` และ `js/data/*` **ห้ามแตะ DOM** (ทดสอบได้ใน `tests/core-test.html`)
`js/ui/*` และ `js/pages/*` แตะ DOM ได้ แต่ไม่คำนวณตารางเอง

## หน้า FALKO (index.html) ทำงานอย่างไร

- `js/app.js` เก็บ state `{R, view, simulated, selection, undo, redo, clipboard}` และสร้าง
  `MENUS` (spec ของ 12 เมนู), `TOOLS` (toolbar), `ACTIONS` (คำสั่งที่ใช้ร่วมกัน), คีย์ลัด F1-F6
- โมดูลอื่นคุยกับ app ผ่าน object `api`: `getResult, getState, getCode, applyCode(text,label), select, openObject(kind,id), action(name), status, setView, gotoLine`
- **view** (`js/ui/views/*.js`) ต้องมี `mount(el, api)`, `render(R, state)`, `show(id)`, `head(R, state, id)` (ข้อความบรรทัด "View: ... Project: ... Scenario: ...")
- **dialog** (`js/ui/dialogs/*.js`) ใช้ `FALKO.ui.dialog.open({title, body, buttons})` แล้วแก้ข้อความโค้ด -> `api.applyCode()`
- ชื่อวัตถุแบบ FALKO: Trip ลำดับ i -> Set `M{i}`, Line EB `L{2i}`, Line WB `L{2i+1}`, Circulation `U1`, Vehicles `FZ1`, เลขรถ `11..`
  (ตรงกับที่ `core/fpl.js` export เป็นไฟล์ .FPL)

## แผนผังรางจริง (Track Topology)

- `js/data/topology.js` สร้างอัตโนมัติจาก `ARL_Mainline.geo` ด้วย `tools/build-topology.ps1` (ห้ามแก้มือ) รูปแบบไฟล์ดู `docs/FALKO_FILE_FORMATS.md`
- `js/core/topology.js` (ไม่แตะ DOM): `shortest(from,to)` Dijkstra บน state (node, ขอบที่มา) ห้ามถอยกลับและห้ามเลี้ยวขาประแจ->ขาประแจ,
  `platformsOnPath`, `routeThrough([ชานชาลา...])`, `linePlatforms(lineId, dir, model)` (สถานีที่วิ่งผ่านใช้รางหลัก y=150000 EB / 200000 WB), `pointAlong`
- `js/ui/topoDraw.js` วาดราง/ประแจ/สัญญาณ/ชานชาลาลง SVG + ซูม/เลื่อน ; ขนาดเส้นหาร `scene.k` เพื่อให้คงที่บนจอเมื่อซูม (`onZoom` ให้ view วาดชั้นของตัวเองใหม่)
- `views/topology.js` วาดเส้นทางของ Line ตามรางจริง (คลิก = เลือก, ดับเบิลคลิก = Input: Line) และโหมด Insert Line -> คำสั่ง `LINEDEF ... VIA <node...>`
  - โหมดแก้เส้นทาง `startInsert({ lineId, dir, tripName })`: โหลดจุดเดิม, คลิกที่จุด = ลบ, Shift+คลิก = แทรก, Finish -> `saveEdit`
    (LINEDEF เดิม = อัปเดต VIA ทิศนั้น ; สายมาตรฐาน = สร้าง LINEDEF R# ใหม่แล้วเปลี่ยน LINE ของ Trip นั้น)
  - ชานชาลาของ Line ที่ลากเอง: `core/topology.js` `stationPlatform / linePlatforms / lineRoute / viaStations` (ใช้ทั้ง animation, exportPack)
    และ `expand.pairFactor(..., lineId)` -> `topology.sidingKey` เลือก siding ใน Speed Profile จากตำแหน่ง y ของชานชาลาจริง
- Animation: Service ของ Line ที่ลากเองวิ่งตาม `topology.lineLeg` (ตัดช่วงจากเส้นที่ลาก), เที่ยว depot ใช้ชานชาลาเดียวกับ Service ที่ต่อกัน,
  พื้นหลังวาดเส้นทางของทุก Line ; สีของ Line (`LINEDEF COLOR`) ใช้ทุกหน้าต่างผ่าน `dom.lineColor / dom.runStyle` (TDD, Animation, Input: Line)
- หลังแก้ js/css ทุกครั้ง รัน `tools/bump-version.ps1` (เปลี่ยน `?v=` ใน index.html / frequency.html) ไม่งั้นเบราว์เซอร์ใช้ไฟล์เก่าจาก cache
- ชื่อ Line ใช้ `expand.lineNames(model)` ที่เดียว (L0, L1, ... เรียงตามทิศที่ Trip วิ่งจริง) ทั้งหน้าจอ, FPL, export
- เที่ยว depot (`scheduling.depotRuns`): depot DP1 ต่อกับสายหลักฝั่ง MAS/PTH เท่านั้น (ตามรางจริง ไป RKH ตรง ๆ ไม่ได้)
  ออก/เข้า ทาง SVB (หน้าเว็ป, ผู้ใช้เลือก): DP1 -> PTH (กลับหัวที่ PTH_EB) -> วิ่งเปล่าไป SVB และกลับกัน ; ท่อนวิ่งเปล่ามี `positioning: true`
  (ไฟล์ Export ของ FALKO ใช้ route ของไฟล์จริง กลับหัวที่ node 318 : falkoNet) ; mk() ยังรองรับ stop แบบ node (`rev`, `node`, `km`)
- ห้ามแซงกัน: `scheduling.separateDepotMoves` เลื่อนชุดเที่ยว depot (ออก = เร็วขึ้น, เข้า = ช้าลง ทีละ 30 วิ ไม่เกิน 2 ชม.)
  จนไม่แซงและห่างขบวนอื่นทิศเดียวกัน >= MINHEADWAY ; `operational.overtakeCheck` แจ้ง conflict `OVERTAKE` (ระหว่างสถานี
  และในสถานีที่ไม่มีรางหลีก ; MAS, HUM แซงได้)
  stop ที่กลับหัวมี `plat` (PTH_EB / PTH_WB) ; นับ depot ใช้เฉพาะท่อนที่ปลายเป็น depot
- Export: `core/falkoNet.js` สร้าง .PFD ครบ (route/d/l/v/M) ให้ .FPL อ้าง Set M0.. ได้ (ไม่งั้น FALKO: "Path 'M0' unknown")
  .zip = `<แผน>/` (ไฟล์ scenario FALKO แบบ CRLF เหมือน แผนปัจจุบัน/CHW12_120), `<แผน>_Excel/`, `<แผน>_Extra/` (README, .zug, โค้ดแผน)
  `topology.shortest(..., { reverseCost })` = ยอมกลับหัวกลางทาง ใช้เฉพาะ route การต่อของ FALKO
- Export ครบ 26 ไฟล์เหมือนโฟลเดอร์จริง: `core/intervalle.js` สร้าง init/oper/simu_intervalle + sim_to_gr จากเส้นทาง node ของทุกเที่ยว
  จับคู่กับตารางท่อน T ใน `data/intervalleRef.js` (สร้างด้วย `tools/build-intervalle.ps1` จากไฟล์จริง) ; .par ใช้แม่แบบ `data/parTemplate.js`
- conflict `ROUTE` (`operational.routeCheck`): จองเส้นทางชนกันแบบ Routing ของ FALKO จากช่วงเวลาจองท่อน T + resource (core/intervalle.js)
  ขบวนหลังเข้าท่อนที่ใช้ resource เดียวกันต้องหลังขบวนหน้าปล่อย >= ROUTE_LEAD 60 วิ (คาลิเบรต: แผนจริง CHW1510851215/CHW151215 = 0 ;
  65 วิขึ้นไปแผนจริงติด) ต้องโหลด data/topology.js + data/intervalleRef.js + core/intervalle.js (frequency.html โหลดแล้ว)
- `core/advisor.js suggestStart(code, trip, from, to, headway)`: หาเวลาเริ่ม (เลื่อนทีละ 30 วิ ครบหนึ่ง headway) และ OFFSET (+-10 นาที)
  ที่ conflict น้อยสุด ; ใช้ในหน้า frequency.html ปุ่ม "หาเวลาเริ่มที่ไม่ conflict"
- จัดรถ (`scheduling.run`) แบบ FALKO ตรวจกับ .hst ของ 3_CHW1510851215_130 ตรงทุกเที่ยว: FIFO (คันที่พร้อมก่อนออกก่อน)
  + ปลดรถส่วนเกินเข้า depot ที่ PTH เมื่อมีรถพร้อม >= 2 คันและปลดแล้วไม่ต้องเบิกรถเพิ่ม (Train 13 เข้า depot 20:34)
- แผนจริงไม่มี conflict ใน FALKO เพราะ .par มีกลยุทธ์ M 146 ข้อ -> `STRATEGY` ใน preset weekday ; ตารางดิบ (ตัด STRATEGY) ชนที่ PTH 16 จุด
  นำเข้า: File > Open เลือก .FPL + .PFD (Set -> Line, TURN) + .par (STRATEGY) พร้อมกัน (`fpl.importFpl(text, name, {pfd, par})`)
  import เก็บเวลาจอดรายสถานีรายทิศครบ (`DWELL LKB 240 EB`) ไม่งั้นเวลาวิ่งเพี้ยน (เคยทำให้ Mawin_Test เปิดแล้ว conflict 147 แทน 20)
- `core/strategy.js` รองรับที่อยู่ FALKO ครบ (รถทั้งวัน, รายการรถ, ช่วงเที่ยว) ; เวลาอ่านจากซ้าย h:m:s: "-30" = 30 ชม. (FALKO จริงก็เป็น) -> คำเตือน `STRATEGY_HOURS`
- แก้ไขเส้นรายเที่ยว: `core/edits.js` (คำสั่ง `EDIT`, อ้างเที่ยวด้วย `run.ref` = `EB@hh:mm:ss` ตั้งใน expand) ใช้ 3 จุด:
  `pre` (DELETE/COPY ก่อนจัดรถ, เรียกใน pipeline), `chains` (CUT/FROMDEPOT/LINK/TODEPOT ใน scheduling ก่อนเติม depot),
  `post` (SHIFT/SHIFTNEXT/ARR/DEP/PLATFORM หลัง STRATEGY) + `check` (conflict VEHICLE) ; `toFalko` แปลงเป็นกลยุทธ์ M ตอน Export
  UI: `ui/lineEdit.js` เมนูเมื่อคลิกเส้นใน `views/tdd.js` (คลิกไม่ลาก / คลิกขวา) ; โหมดเชื่อมเส้น = คลิกเส้นปลายทาง, Esc ยกเลิก
- `operational.turnarounds` (แทน terminalOccupancy): การกลับหัว/รอที่ปลายทางของรถแต่ละคัน + ชานชาลา -> `R.ops.turnarounds`
  ปลายทางมีชานชาลากลับหัวเดียวแบบแผนจริง (`TURN_PLATS`: PTH_EB, SVB_CITY_WB) และรถคันก่อนต้องออก `TURN_CLEAR` = 100 วินาที (เดิม 60 ; Mawin_Test_1 ห่าง 62-72 วิ FALKO ขึ้น conflict, แผนจริงชิดสุด 102 วิ)
  ก่อนคันถัดไปเข้า ไม่งั้น conflict PLATFORM ; calibrate กับแผน 3_CHW1510851215_130 (conflict ดิบตรงเที่ยวที่แผนจริงใช้กลยุทธ์ M เลื่อน)
  ช่วงเปลี่ยนความถี่มักชนกัน (รถกลับจากช่วงเดิม vs รถออก depot มารอ) -> ใช้ `advisor.suggestStart` ; Time Distance Diagram วาดเส้นต่อ
  ขาไป-ขากลับ (เส้นหนา) ชี้ดูชานชาลา ; หัวสถานีแสดงชานชาลาหลัก
- OFFSET อัตโนมัติ (`expand.run`) = เวลาวิ่ง EB + จอดปลายทาง + MINTURN (แผนจริง 1512 + 180 + 60 = 1752)
- แผนว่าง (ไม่มี TRIP) ไม่ใช่ error: `pipeline` คืน `R.empty = true` (File > New Scenario เริ่มแบบนี้)
- parser: `#` = คอมเมนต์ ยกเว้น `COLOR #hex`
- `views/animation.js` วางรถตามเส้นทางจริงระหว่างชานชาลา (`routeThrough` + `pointAlong`)
- Line ของแผน: `FALKO.core.expand.lineDef(id, model)` / `allLines(model)` = สายมาตรฐาน (`data/runtimes.js`) + `model.lineDefs` (LINEDEF)

## ข้อมูลอ้างอิงจากเอกสาร (Speed Profile / Visio / SIG0108)

- `js/data/speedProfile.js` ตาราง VG ตาม chainage จาก `Speed Profile.pdf` (main EB/WB normal direction + siding MAS Express, HUM, SVB, depot 11/12),
  chainage สถานี, ข้อมูลรถจาก SIG0108 (เบรก 0.7, ยาว 204 m), กราฟความเร่ง (.zug)
- `js/core/speedProfile.js` `run()` จำลองเร่ง/เบรกตาม VG (ท้ายขบวนพ้นช่วงจำกัดก่อนเร่ง) ; `factor()` = เวลาฟิสิกส์ (รถ/TSR ปัจจุบัน) ÷ เวลาฟิสิกส์ (city_line_130 ไม่มี TSR)
  -> `expand.buildRun` คูณเวลาวิ่ง vicos500_stt ด้วย factor รายช่วงสถานี (แผนจริงจึงไม่เปลี่ยน) ; `chainageToX()` แปลง chainage เป็นพิกัดแผนผัง (ยึดชานชาลา)
- `js/data/layoutRef.js` ชื่อ + chainage ของสัญญาณ (H60xx, S70xx, F9xxx) และประแจ (T80xx) จาก `Visio-Overall System Layout(Thai 2007-08-09).pdf`
  ดึงด้วย `tools/pdf-positions.ps1` (ตำแหน่งข้อความ) แล้วเทียบกับป้าย chainage ข้างเคียง ; คลาดเคลื่อนได้ ±30 m
- `core/topology.signals()` สัญญาณ 81 ตัวจาก .geo (`signals: [id, a, b, flag]` ใน data/topology.js) ทิศ = a->b (x เพิ่ม = EB), flag 1 ปกติ / -1 สวน / 0 siding / 2 ปลายทาง ;
  ตั้งชื่อด้วย layoutRef ที่ฝั่งเดียวกันใกล้สุด (H/S ภายใน 150 m, F ภายใน 60 m)
- `ui/topoDraw.js` ซูม/เลื่อนเฉพาะแกน x (zx0..zx1) วาดใหม่ทุกครั้ง 1 หน่วย = 1 px ; ชั้นที่แสดงอยู่ใน `topoDraw.opts` (เมนู View)
- `SIG0101_C_Double Rail Track Layout` เป็นภาพเวกเตอร์ไม่มีข้อความ ใช้ดูประกอบเท่านั้น
- เครื่องมือดึงข้อความ PDF: `tools/pdf-text.ps1` (ตาราง), `tools/pdf-positions.ps1` (ข้อความ + ตำแหน่ง) ไม่ต้องติดตั้งอะไร

## โครงสร้างข้อมูลหลัก

```js
model = { plan, trainType, fleet, depot:{code,capacity}, runLevel, runFactor, passBonus,
          minHeadway, maxHeadway, minTurn, idlePullIn, recovery, pullInOut:'ALL'|'NONE',
          trips:[{ name, line, dir, active, gap, departs:[sec],
                   slots:[{start,end,headway,headways:[...],srcLine}],
                   dwell:{EB:{},WB:{},ANY:{}}, offset, effectiveOffset, srcLine }],
          delays:[{trainId|dir+after, station, sec, srcLine}], errors:[{line,msg}], warnings:[] }

run   = { key, trip, line, dir:'EB'|'WB', origin, dest, dep, arr, termDwell,
          type:'SERVICE'|'PULL_OUT'|'PULL_IN', vehicle, trainId,
          stops:[{ st, arr, dep, pass, depot? }] }      // เวลาเป็นวินาทีนับจากเที่ยงคืน

vehicle = { idx, name:'11', sheet:'S1', runs:[run...], firstOut, lastIn, serviceCount, pullAfter }
conflict = { severity:'error'|'warning', kind, time, station, dir, msg }
sim.actual[trainId] = { stops:[{st,arr,dep}], delayEnd, delayStart }
```

## ไฟล์ที่ต้องแก้ เมื่อต้องการ...

| ต้องการ | แก้ที่ |
|---|---|
| เพิ่ม/แก้คำสั่งในโค้ดแผน | `js/core/parser.js` (+ ค่าเริ่มต้นใน `newModel`), `js/core/codeGen.js` (ถ้าอยู่ใน TRIP), `docs/DSL_REFERENCE.md`, `js/ui/reference.js` |
| เพิ่มเมนู / ปุ่ม toolbar / คีย์ลัด | `MENUS`, `TOOLS`, keydown ใน `js/app.js` |
| เพิ่มหน้าต่างกราฟิก (Window) | สร้าง `js/ui/views/x.js` + `<div class="fk-view" id="view-x">` ใน `index.html` + `<script>` + เพิ่มใน `VIEWS` ของ `js/app.js` |
| เพิ่มหน้าต่าง Input / Settings / List | `js/ui/dialogs/*.js` แล้วผูกกับเมนูใน `js/app.js` |
| หน้า ตัวช่วยปรับความถี่ | `frequency.html`, `js/pages/frequency.js`, `css/frequency.css` |
| แก้เวลาวิ่ง / เพิ่มเส้นทาง node | `js/data/runtimes.js` |
| เพิ่มรูปแบบสาย (เช่นสายวิ่งสั้น) | `FALKO.data.lines` ใน `js/data/runtimes.js` |
| ระยะ km / ชื่อสถานี / จำนวนรางจอดปลายทาง | `js/data/stations.js` |
| ชนิดรถ | `js/data/trainTypes.js` |
| แผนตัวอย่าง | `js/data/presets.js` |
| วิธีจัดรถ / depot | `js/core/scheduling.js` |
| กฎตรวจ conflict | `js/core/operational.js` |
| แบบจำลองความล่าช้า | `js/core/simulation.js` |
| แก้โค้ดอัตโนมัติ (ตั้งความถี่, แทน TRIP, ตั้ง FLEET) | `js/core/codeEdit.js`, `js/core/codeGen.js` |
| ชนิดรถ (มาตรฐาน + TRAINTYPEDEF) | `js/data/trainTypes.js` (`runFactorFor`), `FALKO.core.expand.trainType(model)`, UI `js/ui/dialogs/trainTypes.js` |
| Export ชุดไฟล์ .zip (FPL, hst, vicos500_*, auftraege, Excel ...) | `js/core/exportPack.js` (สร้างเนื้อหา), `js/core/zip.js`, `js/core/xlsx.js` (ไม่ใช้ library), UI ใน `js/ui/dialogs/files.js` |
| import/export ไฟล์ FALKO .FPL | `js/core/fpl.js` (รูปแบบไฟล์ดู `docs/FALKO_FILE_FORMATS.md`) |
| สี/ฟอนต์/ระยะ/รัศมีขอบมน | `css/tokens.css` เท่านั้น (ใน canvas/SVG ใช้ `FALKO.ui.dom.cssVar()` หรือ `var(--...)`) |

ลำดับ `<script>` สำคัญ: namespace -> data -> core -> ui (dom, store, dialog, menubar, toolbar, editor ...) -> views -> dialogs -> app

## การทดสอบ (ทำทุกครั้งหลังแก้ core/data)

1. เปิด `tests/core-test.html` ในเบราว์เซอร์ ชื่อแท็บต้องเป็น **ALL PASS**
   - ถ้าเปิดแบบ file:// ไม่ได้ ให้รัน `powershell -ExecutionPolicy Bypass -File tools/serve.ps1` แล้วเข้า http://localhost:8765/tests/core-test.html
2. เปิด `index.html` และ `frequency.html` ลองแผนตัวอย่างทั้ง 3 แผน (File > Open Scenario) ต้องไม่มี error ใน console

ค่าอ้างอิงที่ test ล็อกไว้ (มาจากไฟล์จริง ห้ามทำให้เพี้ยน):
- EB ออก PTH 04:30:00 ถึง RPR 04:31:10 ถึง SVB 04:55:12 (Excel "3 By Services" แผ่น S1)
- WB แรกออก SVB 04:44:12 (= .exp_fpl `_L10` 17052 วินาที)
- แผนวันธรรมดาใช้รถ 6 ขบวน ไม่มี conflict (= `F FZ1 city_line_130 6`)

## สิ่งที่ยังเป็นค่าประมาณ / งานที่ทำต่อได้

- ระยะ km ของสถานีคำนวณจาก x ของชานชาลาเทียบระเบียน `kilo3` (ถ้าแผนผังเปลี่ยนต้องคำนวณใหม่ใน `data/stations.js`)
- เวลาวิ่งของ LINEDEF ยังใช้ `vicos500_stt` รายสถานี ไม่ได้คิดจากความยาว/ความเร็วของขอบในแผนผัง (ทำต่อได้ด้วยข้อมูล `connected` len/v)
- ยังไม่ใช้ `fstr` (route ระหว่างสัญญาณ) ในการตรวจ conflict
- เวลาวิ่งชนิดรถอื่นใช้ตัวคูณจาก vmax (`runFactorOf`) ไม่ใช่พลศาสตร์จริงตาม `beschleunigung`
- สาย Express ใช้ PASSBONUS แทนการคำนวณความเร็วผ่านสถานี
- การตรวจ conflict ยังไม่ลงระดับราง/ประแจ (FALKO Routing จริงใช้ `.PFD` route segments)
- เมนูที่ยังไม่ทำ: Connection Trip, Connections, Global Optimization, Speed Distance / Power / Energy diagrams
- ความหมายคอลัมน์ `0 -1 1 0 0` ในบรรทัด `f` และค่าที่ 2-4 ใน `h` ยังไม่ยืนยัน ; ตัวเลขหลังเวลาเริ่ม slot ตีความว่าเป็น "จำนวน headway"
- import .FPL จับคู่ Trip กับ h-line ตามลำดับ (ถ้าอ่าน `.exp_fpl` คู่กันจะได้ OFFSET และการจับคู่ที่ถูกต้อง)

## สไตล์โค้ด / UI

- ES5 + IIFE (`FALKO.core.x = (function(){ ... return {...}; })();`) เพื่อให้รันได้ทุกเบราว์เซอร์และ file://
- คอมเมนต์หัวไฟล์อธิบายหน้าที่และความสัมพันธ์กับขั้นตอน/หน้าต่างของ FALKO
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย (ชื่อเมนู/หน้าต่างคงเป็นอังกฤษตาม FALKO), ไม่ใช้ emoji, ไอคอนเป็น SVG `<symbol id="i-...">` ในแต่ละ html
- ไม่ใช้ `<select>` ใช้ `FALKO.ui.dom.segmented` หรือเมนู `.menu-pop`
- สีขบวนรถ = `--s1..--s8` (ชุดสีที่ผ่านการตรวจตาบอดสี) คันที่ 9 ขึ้นไปใช้สีซ้ำแบบเส้นประ
