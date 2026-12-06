$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Join-Path $root 'runtime-logs\processes.json'
if (-not (Test-Path -LiteralPath $manifest)) { Write-Output 'No runtime manifest found.'; exit 0 }
foreach ($entry in (Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json)) {
  if ($entry.pid -and [int]$entry.port -ne 8012) { Stop-Process -Id ([int]$entry.pid) -Force -ErrorAction SilentlyContinue }
}
Write-Output 'Stopped processes listed in runtime-logs/processes.json; adapter port 8012 was not touched.'
