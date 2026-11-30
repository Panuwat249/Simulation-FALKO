# tools/pdf-text.ps1
# ดึงข้อความจาก PDF (ไม่ต้องติดตั้งอะไร) ใช้ดึงตาราง Speed Profile.pdf / SIG0108
#   powershell -ExecutionPolicy Bypass -File tools\pdf-text.ps1 '..\Speed Profile.pdf' > out.txt
param([string]$Path, [int]$Max = 400000)

$bytes = [IO.File]::ReadAllBytes($Path)
$latin = [Text.Encoding]::GetEncoding(28591)
$s = $latin.GetString($bytes)
$out = New-Object System.Text.StringBuilder
$idx = 0
$count = 0
while (($i = $s.IndexOf("stream`r`n", $idx)) -ge 0 -or ($i = $s.IndexOf("stream`n", $idx)) -ge 0) {
  $start = $i + 6
  if ($s[$start] -eq "`r") { $start++ }
  if ($s[$start] -eq "`n") { $start++ }
  $end = $s.IndexOf("endstream", $start)
  if ($end -lt 0) { break }
  $dict = $s.Substring([Math]::Max(0, $i - 300), [Math]::Min(300, $i))
  $idx = $end + 9
  if ($dict -notmatch 'FlateDecode') { continue }
  try {
    $off = $start + 2; $len = $end - $start - 2; $ms = [IO.MemoryStream]::new($bytes, $off, $len)
    $ds = [IO.Compression.DeflateStream]::new($ms, [IO.Compression.CompressionMode]::Decompress)
    $rd = [IO.StreamReader]::new($ds, $latin)
    $txt = $rd.ReadToEnd()
    $count++
    $ms2 = [regex]::Matches($txt, '\[(.*?)\]\s*TJ|\((.*?)\)\s*Tj|(-?[\d.]+\s+-?[\d.]+\s+Td)|(ET)')
    foreach ($m in $ms2) {
      if ($m.Groups[1].Success) { [void]$out.Append((([regex]::Matches($m.Groups[1].Value, '\(((?:\\.|[^\\)])*)\)') | % { $_.Groups[1].Value }) -join '')) }
      elseif ($m.Groups[2].Success) { [void]$out.Append($m.Groups[2].Value) }
      elseif ($m.Groups[4].Success) { }
      else { }
    }
  } catch {}
  if ($out.Length -gt $Max) { break }
}
"streams: $count"
$out.ToString()

