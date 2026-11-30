# tools/build-topology.ps1
# ------------------------------------------------------------
# แปลงไฟล์แผนผังรางของ FALKO (ARL_Mainline.geo) เป็น js/data/topology.js
# รันใหม่เมื่อไฟล์ .geo เปลี่ยน:
#   powershell -ExecutionPolicy Bypass -File tools\build-topology.ps1
#
# ระเบียนที่ใช้จากไฟล์ .geo (ภาษาเยอรมัน)
#   coord <node> <x> <y> 0          ตำแหน่ง node บนแผนผัง (หน่วยวาดของ FALKO)
#   connected <a> <b> <ชนิด> <id> <ยาว m> <v1> <v2> ...   ขอบระหว่าง node
#        ชนิด: gleis = ราง, weiche = ประแจ (ทางแยก), signal = สัญญาณ, kreuzung = ทางข้าม
#   weiche <ชื่อ> <id> <node ปลายแหลม> <ขา1> <ขา2>
#   signal <ชื่อ> <id> <node> <node อ้างอิง> 0
#   bhfgl <ชื่อชานชาลา> <idx> {gleis <id> | signal <id>} ...   รางชานชาลาของสถานี
param(
  [string]$Geo = "$PSScriptRoot\..\..\Vicos\sarl\FALKO\FALKO-OFFLINE\ARL_Mainline\ARL_Mainline.geo",
  [string]$Out = "$PSScriptRoot\..\js\data\topology.js"
)
$inv = [Globalization.CultureInfo]::InvariantCulture
$lines = Get-Content $Geo
$nodes = @{}; $edges = New-Object System.Collections.Generic.List[string]
$plat = New-Object System.Collections.Generic.List[string]
$sw = New-Object System.Collections.Generic.List[string]
$sg = New-Object System.Collections.Generic.List[string]
$used = @{}
$kind = @{ gleis = 'g'; weiche = 'w'; signal = 's'; kreuzung = 'k' }
foreach ($l in $lines) {
  $p = $l -split ' '
  switch ($p[0]) {
    'coord' { $nodes[$p[1]] = @([int][double]::Parse($p[2], $inv), [int][double]::Parse($p[3], $inv)) }
    'connected' {
      $len = [math]::Round([double]::Parse($p[5], $inv), 1)
      $v = [math]::Round([math]::Max([double]::Parse($p[6], $inv), [double]::Parse($p[7], $inv)) * 3.6)
      $edges.Add("[$($p[1]),$($p[2]),'$($kind[$p[3]])',$($p[4]),$($len.ToString($inv)),$v]")
      $used[$p[1]] = 1; $used[$p[2]] = 1
      # สัญญาณ: [id, node a, node b, ทิศ] ทิศ 1 = ปกติของราง, -1 = วิ่งสวน, 0 = siding (รถวิ่งจาก a ไป b ตามที่สัญญาณควบคุม)
      if ($p[3] -eq 'signal') { $sg.Add("[$($p[4]),$($p[1]),$($p[2]),$($p[10])]") }
    }
    'weiche' { $sw.Add("[$($p[2]),$($p[3]),$($p[4]),$($p[5])]") }
    'bhfgl' {
      $g = @(); $s = @()
      for ($i = 3; $i -lt $p.Count - 1; $i += 2) { if ($p[$i] -eq 'gleis') { $g += $p[$i + 1] } elseif ($p[$i] -eq 'signal') { $s += $p[$i + 1] } }
      $plat.Add("'$($p[1])':{g:[$($g -join ',')],s:[$($s -join ',')]}")
    }
  }
}
$nodeTxt = ($nodes.Keys | Where-Object { $used[$_] } | Sort-Object { [int]$_ } | ForEach-Object { "$($_):[$($nodes[$_][0]),$($nodes[$_][1])]" }) -join ','
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine('/*')
[void]$sb.AppendLine(' * data/topology.js  (สร้างอัตโนมัติด้วย tools/build-topology.ps1 ห้ามแก้มือ)')
[void]$sb.AppendLine(' * แผนผังรางจริงของ ARL จาก Vicos/sarl/FALKO/FALKO-OFFLINE/ARL_Mainline/ARL_Mainline.geo')
[void]$sb.AppendLine(' *   nodes     : { id: [x, y] }   พิกัดวาดของ FALKO (x 0..1,000,000 ; y ประมาณ 127,000..217,000)')
[void]$sb.AppendLine(" *   edges     : [a, b, ชนิด, elementId, ความยาว m, ความเร็วสูงสุด km/h]  ชนิด g=ราง w=ประแจ s=สัญญาณ k=ทางข้าม")
[void]$sb.AppendLine(' *   switches  : [id, node ปลายแหลม, ขา1, ขา2]')
[void]$sb.AppendLine(' *   signals   : [id, node a, node b, flag]  รถที่ผ่านสัญญาณวิ่งจาก a ไป b ; flag 1 = ทิศปกติของราง, -1 = ทิศสวน, 0 = siding')
[void]$sb.AppendLine(' *   platforms : { ชื่อชานชาลา: { g:[elementId ราง], s:[signal] } }')
[void]$sb.AppendLine(' */')
[void]$sb.AppendLine('FALKO.data.topology = {')
[void]$sb.AppendLine("  source: 'ARL_Mainline.geo',")
[void]$sb.AppendLine("  nodes: {$nodeTxt},")
[void]$sb.AppendLine("  edges: [$($edges -join ',')],")
[void]$sb.AppendLine("  switches: [$($sw -join ',')],")
[void]$sb.AppendLine("  signals: [$($sg -join ',')],")
[void]$sb.AppendLine("  platforms: {$($plat -join ',')}")
[void]$sb.AppendLine('};')
[IO.File]::WriteAllText($Out, $sb.ToString(), (New-Object Text.UTF8Encoding $false))
"nodes $($used.Count) edges $($edges.Count) switches $($sw.Count) signals $($sg.Count) platforms $($plat.Count) -> $Out"
