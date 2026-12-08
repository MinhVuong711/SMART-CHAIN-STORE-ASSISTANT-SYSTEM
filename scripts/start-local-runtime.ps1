$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root 'runtime-logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Import-EnvFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { throw "Missing env file: $Path" }
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -match '^\s*#' -or $line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') { continue }
    $name = $Matches[1]; $value = $Matches[2].Trim()
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) { $value = $value.Substring(1, $value.Length - 2) }
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
  }
}

Import-EnvFile (Join-Path $root 'auth-service\.env')
if ([string]::IsNullOrWhiteSpace($env:JWT_SECRET) -or [string]::IsNullOrWhiteSpace($env:DB_PASSWORD)) { throw 'Required local variables are missing from auth-service/.env' }
$env:LOCAL_ADAPTER_URL = 'http://127.0.0.1:8012'
$env:LOCAL_ADAPTER_TIMEOUT_MS = '35000'
# Gateway proxy targets are non-sensitive local URLs; set them explicitly so
# detached startup does not depend on an absent gateway .env file.
$env:AUTH_SERVICE = 'http://127.0.0.1:3001'
$env:PRODUCT_SERVICE = 'http://127.0.0.1:3002'
$env:ORDER_SERVICE = 'http://127.0.0.1:3003'
$env:CUSTOMER_SERVICE = 'http://127.0.0.1:3004'
$env:STORE_SERVICE = 'http://127.0.0.1:3005'
$env:ANALYTICS_SERVICE = 'http://127.0.0.1:3006'
$env:AI_SERVICE = 'http://127.0.0.1:3007'

$defs = @(
  @{ name='auth'; dir='auth-service'; entry='index.js'; port=3001; db='auth_db' },
  @{ name='product'; dir='product-service'; entry='index.js'; port=3002; db='product_db' },
  @{ name='order'; dir='order-service'; entry='index.js'; port=3003; db='order_db' },
  @{ name='customer'; dir='customer-service'; entry='index.js'; port=3004; db='customer_db' },
  @{ name='store'; dir='store-service'; entry='index.js'; port=3005; db='store_db' },
  @{ name='analytics'; dir='analytics-service'; entry='index.js'; port=3006; db='analytics_db' },
  @{ name='ai'; dir='ai-service'; entry='index.js'; port=3007 },
  @{ name='gateway'; dir='gateway-service'; entry='index.js'; port=3000 },
  @{ name='frontend'; dir='frontend'; entry='server.js'; port=8080 }
)
$records = @()
foreach ($d in $defs) {
  $existing = Get-NetTCPConnection -LocalPort $d.port -State Listen -ErrorAction SilentlyContinue
  if ($existing) { $records += [ordered]@{ service=$d.name; port=$d.port; pid=$existing[0].OwningProcess; status='existing' }; continue }
  $cwd = Join-Path $root $d.dir
  if ($d.db) { $env:DB_NAME = $d.db }
  # Analytics has downstream dependencies and must receive these explicitly
  # in the child environment on every detached launch.
  if ($d.name -eq 'analytics') {
    $env:ORDER_SERVICE_URL = 'http://127.0.0.1:3003'
    $env:PRODUCT_SERVICE_URL = 'http://127.0.0.1:3002'
    $env:CUSTOMER_SERVICE_URL = 'http://127.0.0.1:3004'
    $env:AUTH_SERVICE_URL = 'http://127.0.0.1:3001'
  }
  if ($d.name -eq 'ai') {
    # Pin the local-only provider and every backend URL consumed directly by
    # Evidence Orchestration. These values belong to the AI child process.
    # The Python adapter on 8012 is optional. When it is not running, use the
    # same fine-tuned model served by Ollama. Both stay on this machine.
    if (Get-NetTCPConnection -LocalPort 8012 -State Listen -ErrorAction SilentlyContinue) {
      $env:LLM_PROVIDER = 'LOCAL_QWEN_ADAPTER'
    } else {
      $env:LLM_PROVIDER = 'local'
      $env:LOCAL_LLM_BASE_URL = 'http://127.0.0.1:11434'
      $env:LOCAL_LLM_MODEL = 'qwen25-retail-local'
      $env:LOCAL_LLM_TIMEOUT_MS = '120000'
    }
    $env:ORDER_SERVICE_URL = 'http://127.0.0.1:3003'
    $env:CUSTOMER_SERVICE_URL = 'http://127.0.0.1:3004'
    $env:PRODUCT_SERVICE_URL = 'http://127.0.0.1:3002'
    $env:STORE_SERVICE_URL = 'http://127.0.0.1:3005'
    $env:ANALYTICS_SERVICE_URL = 'http://127.0.0.1:3006'
    $env:LOCAL_ADAPTER_URL = 'http://127.0.0.1:8012'
    $env:LOCAL_ADAPTER_TIMEOUT_MS = '35000'
  }
  $stdout = Join-Path $logDir "$($d.name).log"
  $stderr = Join-Path $logDir "$($d.name).err.log"
  $proc = Start-Process -FilePath 'node.exe' -ArgumentList $d.entry -WorkingDirectory $cwd -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
  $records += [ordered]@{ service=$d.name; port=$d.port; pid=$proc.Id; status='started' }
}
$records | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $logDir 'processes.json') -Encoding UTF8
Write-Output "Started/checkpointed $($records.Count) local services. Health-check them separately; secrets were not written to logs or processes.json."
