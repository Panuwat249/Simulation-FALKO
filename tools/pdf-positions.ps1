# tools/pdf-positions.ps1
# ดึงข้อความพร้อมตำแหน่ง (x y) จาก PDF ใช้หาชื่อสัญญาณ/ประแจ + chainage จาก Visio-Overall System Layout
#   powershell -ExecutionPolicy Bypass -File tools\pdf-positions.ps1 <pdf> <out.tsv>
# ผลลัพธ์ถูกแปลงเป็น js/data/layoutRef.js (ดู AI_GUIDE.md หัวข้อ ข้อมูลอ้างอิงแผนผัง)
param([string]$Path, [string]$Out)
# ดึงข้อความพร้อมตำแหน่ง (Tm e f) จากทุก content stream: "<stream#>`t<x>`t<y>`t<rot>`t<text>"
$bytes = [IO.File]::ReadAllBytes($Path)
$latin = [Text.Encoding]::GetEncoding(28591)
$s = $latin.GetString($bytes)
$sw = [IO.StreamWriter]::new($Out, $false, [Text.Encoding]::UTF8)
$idx = 0; $n = 0
while ($true) {
  $i = $s.IndexOf("stream`r`n", $idx); $j = $s.IndexOf("stream`n", $idx)
  if ($i -lt 0 -or ($j -ge 0 -and $j -lt $i)) { $i = $j; $hdr = 7 } else { $hdr = 8 }
  if ($i -lt 0) { break }
  $start = $i + $hdr
  $end = $s.IndexOf("endstream", $start)
  if ($end -lt 0) { break }
  $idx = $end + 9
  $dict = $s.Substring([Math]::Max(0, $i - 250), [Math]::Min(250, $i))
  if ($dict -match 'endstream') { $dict = $dict.Substring($dict.LastIndexOf('endstream')) }
  if ($dict -notmatch 'FlateDecode' -or $dict -match '/Subtype\s*/Image|/Length1') { continue }
  try {
    $off = $start + 2; $len = $end - $start - 2
    $ms = [IO.MemoryStream]::new($bytes, $off, $len)
    $ds = [IO.Compression.DeflateStream]::new($ms, [IO.Compression.CompressionMode]::Decompress)
    $txt = [IO.StreamReader]::new($ds, $latin).ReadToEnd()
  } catch { continue }
  $n++
  if ($txt -notmatch 'Tm') { continue }
  $x = 0.0; $y = 0.0; $rot = 0; $ma = 1.0; $mb = 0.0; $mc = 0.0; $md = 1.0
  foreach ($m in [regex]::Matches($txt, '(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) Tm|\[(.*?)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj|(-?[\d.]+) (-?[\d.]+) T[dD]')) {
    if ($m.Groups[1].Success) { $ma=[double]$m.Groups[1].Value; $mb=[double]$m.Groups[2].Value; $mc=[double]$m.Groups[3].Value; $md=[double]$m.Groups[4].Value; $x = [double]$m.Groups[5].Value; $y = [double]$m.Groups[6].Value; $rot = if ($ma -eq 0) { 90 } else { 0 } }
    elseif ($m.Groups[9].Success) { $tx=[double]$m.Groups[9].Value; $ty=[double]$m.Groups[10].Value; $x = $x + $ma*$tx + $mc*$ty; $y = $y + $mb*$tx + $md*$ty }
    else {
      $t = if ($m.Groups[7].Success) { (([regex]::Matches($m.Groups[7].Value, '\(((?:\\.|[^\\)])*)\)') | % { $_.Groups[1].Value }) -join '') } else { $m.Groups[8].Value }
      if ($t.Trim()) { $sw.WriteLine("$n`t$([math]::Round($x,2))`t$([math]::Round($y,2))`t$rot`t$t") }
    }
  }
}
$sw.Close()
"streams $n"
