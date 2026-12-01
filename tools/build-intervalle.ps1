# tools/build-intervalle.ps1
# สร้าง js/data/intervalleRef.js จากไฟล์ init_intervalle ของแผนจริง (รวมหลายแผนได้ ให้ครอบคลุมท่อนเส้นทางมากขึ้น)
#   powershell -ExecutionPolicy Bypass -File tools\build-intervalle.ps1 -Src "a\init_intervalle.X,b\init_intervalle.Y" -Out js\data\intervalleRef.js
# ไฟล์นี้มีภาษาไทย ต้องบันทึกเป็น UTF-8 แบบมี BOM (PowerShell 5.1)
param([string]$Src, [string]$Out)
$T = New-Object System.Collections.Generic.List[string]
$byT = @{}          # T id -> @{ fs -> @{ n; res } }
$first = $true
foreach ($file in ($Src -split ',')) {
  $lines = [IO.File]::ReadAllLines($file.Trim())
  $seqInfo = @{}    # seq -> @(T, fs)
  $kByIdx = @{}     # index (= seq-1) -> list of resources
  foreach ($ln in $lines) {
    if ($ln.StartsWith('T ')) { if ($first) { $p = $ln.Split(' '); $T.Add('[' + $p[1] + ',' + $p[2] + ',' + $p[3] + ',' + $p[4] + ']') }; continue }
    if ($ln.StartsWith('N ')) { $p = $ln.Split(' '); $seqInfo[[int]$p[1]] = @([int]$p[5], [int]$p[4]); continue }
    if ($ln.StartsWith('k ')) { $p = $ln.Split(' '); $i = [int]$p[1]; if (-not $kByIdx.ContainsKey($i)) { $kByIdx[$i] = New-Object System.Collections.Generic.List[int] }; $kByIdx[$i].Add([int]$p[2]) }
  }
  $first = $false
  foreach ($seq in $seqInfo.Keys) {
    $ti = $seqInfo[$seq][0]; $fs = $seqInfo[$seq][1]
    if (-not $byT.ContainsKey($ti)) { $byT[$ti] = @{} }
    if (-not $byT[$ti].ContainsKey($fs)) {
      $res = if ($kByIdx.ContainsKey($seq - 1)) { ($kByIdx[$seq - 1] | Sort-Object -Unique) -join ',' } else { '' }
      $byT[$ti][$fs] = @{ n = 0; res = $res }
    }
    $byT[$ti][$fs].n++
  }
}
# ต่อ T id: route id ที่พบบ่อยสุด และ resource ที่จองเมื่อใช้ route นั้น
$map = New-Object System.Collections.Generic.List[string]
foreach ($ti in ($byT.Keys | Sort-Object)) {
  $best = $byT[$ti].GetEnumerator() | Sort-Object { -$_.Value.n } | Select-Object -First 1
  $map.Add('"' + $ti + '":[' + $best.Key + ',[' + $best.Value.res + ']]')
}
$js = "/*`r`n * data/intervalleRef.js  ข้อมูลคงที่ของ route/ระบบสัญญาณ สำหรับไฟล์ init_intervalle / oper_intervalle / simu_intervalle`r`n" +
      " * ถอดจากไฟล์ init_intervalle ของแผนจริงใน แผนปัจจุบัน/ (ตาราง T เหมือนกันทุกแผน) สร้างใหม่ด้วย tools/build-intervalle.ps1`r`n" +
      " *   T   : [T id, ค่าที่ 2, node ต้น, node ปลาย] ตามลำดับในไฟล์จริง (ท่อนเส้นทางระหว่าง node สัญญาณ)`r`n" +
      " *   map : T id -> [route id (ช่องที่ 5 ของบรรทัด N), [resource ที่จองเมื่อใช้ท่อนนี้ (บรรทัด k)]]`r`n */`r`n" +
      "FALKO.data.intervalleRef = {`r`n  T: [" + ($T -join ',') + "],`r`n  map: {" + ($map -join ',') + "}`r`n};`r`n"
[IO.File]::WriteAllText($Out, $js, (New-Object Text.UTF8Encoding($true)))
"T=$($T.Count) map=$($map.Count)"
