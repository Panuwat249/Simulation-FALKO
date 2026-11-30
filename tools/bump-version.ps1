# Cache busting: update ?v=... on every js/css tag in index.html and frequency.html
# Run after editing any js/css so browsers load the new files:
#   powershell -ExecutionPolicy Bypass -File tools\bump-version.ps1
$root = Split-Path -Parent $PSScriptRoot
$v = 'v=' + (Get-Date -Format 'yyyyMMddHHmm')
foreach ($f in @('index.html', 'frequency.html')) {
  $p = Join-Path $root $f
  $t = [IO.File]::ReadAllText($p)
  $n = [regex]::Replace($t, '((?:src|href)="(?:js|css)/[^"?]+\.(?:js|css))(\?v=[^"]*)?"', ('$1?' + $v + '"'))
  [IO.File]::WriteAllText($p, $n, (New-Object Text.UTF8Encoding($false)))
  Write-Output "$f -> $v"
}
