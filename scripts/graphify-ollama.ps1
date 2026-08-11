# Graphify + Ollama helper for this repo.
# Usage:
#   .\scripts\graphify-ollama.ps1 label
#   .\scripts\graphify-ollama.ps1 extract
#   .\scripts\graphify-ollama.ps1 update
#   .\scripts\graphify-ollama.ps1 query "how does media download work?"
#   .\scripts\graphify-ollama.ps1 -- <any graphify args...>

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Import-DotEnv([string]$Path) {
  if (-not (Test-Path $Path)) { return }
  Get-Content $Path | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith('#')) { return }
    $i = $line.IndexOf('=')
    if ($i -lt 1) { return }
    $key = $line.Substring(0, $i).Trim()
    $val = $line.Substring($i + 1).Trim()
    if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    Set-Item -Path "Env:$key" -Value $val
  }
}

Import-DotEnv (Join-Path $Root '.env')

if (-not $env:OLLAMA_BASE_URL) { $env:OLLAMA_BASE_URL = 'http://localhost:11434/v1' }
if (-not $env:OLLAMA_MODEL) { $env:OLLAMA_MODEL = 'qwen2.5:3b' }
if (-not $env:OLLAMA_API_KEY) { $env:OLLAMA_API_KEY = 'ollama' }
if (-not $env:GRAPHIFY_OLLAMA_NUM_CTX) { $env:GRAPHIFY_OLLAMA_NUM_CTX = '8192' }
if (-not $env:GRAPHIFY_API_TIMEOUT) { $env:GRAPHIFY_API_TIMEOUT = '600' }

# Ensure Ollama is reachable (native /api/tags, not the /v1 OpenAI path)
$ollamaHealth = $env:OLLAMA_BASE_URL -replace '/v1/?$', ''
try {
  $null = Invoke-RestMethod -Uri "$ollamaHealth/api/tags" -TimeoutSec 3
} catch {
  Write-Host "Ollama に接続できません ($ollamaHealth). Ollama を起動してから再実行してください。" -ForegroundColor Red
  exit 1
}

$cmd = if ($args.Count -gt 0) { $args[0] } else { 'label' }
$rest = @()
if ($args.Count -gt 1) { $rest = $args[1..($args.Count - 1)] }

Write-Host "OLLAMA_MODEL=$($env:OLLAMA_MODEL)  OLLAMA_BASE_URL=$($env:OLLAMA_BASE_URL)" -ForegroundColor Cyan

switch ($cmd) {
  'label' {
    graphify label . --backend=ollama --model=$env:OLLAMA_MODEL --max-concurrency=1 @rest
  }
  'extract' {
    graphify extract . --backend ollama --model $env:OLLAMA_MODEL --token-budget 4000 --max-concurrency 1 --api-timeout $env:GRAPHIFY_API_TIMEOUT @rest
  }
  'update' {
    graphify update . --force @rest
  }
  'query' {
    if ($rest.Count -lt 1) { throw 'query には質問文字列が必要です' }
    graphify query $rest[0] @($rest | Select-Object -Skip 1)
  }
  'explain' {
    if ($rest.Count -lt 1) { throw 'explain には概念名が必要です' }
    graphify explain $rest[0] @($rest | Select-Object -Skip 1)
  }
  'path' {
    if ($rest.Count -lt 2) { throw 'path には 2 つのノード名が必要です' }
    graphify path $rest[0] $rest[1] @($rest | Select-Object -Skip 2)
  }
  '--' {
    graphify @rest
  }
  default {
    # Pass through: graphify-ollama.ps1 <graphify-subcommand> ...
    graphify $cmd @rest
  }
}
