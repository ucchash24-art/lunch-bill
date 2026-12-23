# Builds the editor target and runs every Deathless automation test.
# Usage: .\Scripts\verify.ps1 -EngineRoot "C:\Program Files\Epic Games\UE_5.9"
param([Parameter(Mandatory = $true)][string]$EngineRoot)
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Project = Join-Path $Root 'Deathless.uproject'
$Report = Join-Path $Root 'Saved\TestReport'

& "$EngineRoot\Engine\Build\BatchFiles\Build.bat" DeathlessEditor Win64 Development "-Project=$Project" -WaitMutex
if ($LASTEXITCODE -ne 0) { throw "Build failed ($LASTEXITCODE)" }

if (Test-Path $Report) { Remove-Item $Report -Recurse -Force }
& "$EngineRoot\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" $Project '-ExecCmds=Automation RunTest Deathless;Quit' -unattended -nullrhi -nosplash "-ReportExportPath=$Report" | Out-Null

# A wrong test filter runs nothing and still exits cleanly, so read the report.
$Index = Join-Path $Report 'index.json'
if (-not (Test-Path $Index)) { throw 'No test report was written; see Saved\Logs' }
$Result = Get-Content $Index -Raw | ConvertFrom-Json
$Result.tests | ForEach-Object { '{0,-10} {1}' -f $_.state, $_.fullTestPath }
if (@($Result.tests).Count -eq 0) { throw 'No tests ran' }
if ($Result.failed -gt 0) { throw "$($Result.failed) test(s) failed" }
'Build and tests passed.'
