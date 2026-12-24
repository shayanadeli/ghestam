# Ghestam mobile release preflight.
# Usage (from repo root):
#   powershell -ExecutionPolicy Bypass -File mobile/tool/preflight.ps1
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$mobileRoot = (Resolve-Path (Join-Path $scriptDir '..')).Path
$repoRoot = (Resolve-Path (Join-Path $mobileRoot '..')).Path
$libDir = Join-Path $mobileRoot 'lib'
$failures = New-Object System.Collections.Generic.List[string]

Write-Host '== Ghestam mobile release preflight =='
Write-Host "Repo root:   $repoRoot"
Write-Host "Mobile root: $mobileRoot"

Write-Host "`n[1/3] Scanning mobile/lib for print() calls and hardcoded secrets..."
$libFiles = @(Get-ChildItem -Path $libDir -Recurse -File -Filter '*.dart')
Write-Host ("Dart files scanned: {0}" -f $libFiles.Count)

$printPattern = '(?<![\w.])print\s*\('
$printHits = @($libFiles | Select-String -Pattern $printPattern -CaseSensitive)
foreach ($hit in $printHits) {
    $failures.Add("Forbidden print() call: $($hit.Path):$($hit.LineNumber)")
}

$secretPatterns = @(
    'sk-[A-Za-z0-9_-]{20,}',
    'Bearer\s+[A-Za-z0-9._-]{20,}',
    '(?i)\b(api[_-]?key|secret[_-]?key|private[_-]?key|access[_-]?token|auth[_-]?token)\b\s*[:=]\s*[''"][A-Za-z0-9_\-]{16,}[''"]'
)
foreach ($pattern in $secretPatterns) {
    $secretHits = @($libFiles | Select-String -Pattern $pattern)
    foreach ($hit in $secretHits) {
        $failures.Add("Possible hardcoded secret: $($hit.Path):$($hit.LineNumber)")
    }
}
if ($failures.Count -eq 0) {
    Write-Host 'OK: no print() calls or hardcoded secret patterns found.'
}

Write-Host "`n[2/3] Verifying signing secrets are not tracked by Git..."
$trackedSecrets = @(& git -C $repoRoot ls-files -- '*.jks' '*.keystore' 'mobile/android/key.properties' 'key.properties')
if ($LASTEXITCODE -ne 0) {
    $failures.Add("git ls-files failed with exit code $LASTEXITCODE")
} else {
    $trackedSecrets = @($trackedSecrets | Where-Object { $_ -and $_.Trim().Length -gt 0 })
    foreach ($path in $trackedSecrets) {
        $failures.Add("Signing secret is tracked by Git: $path")
    }
    if ($trackedSecrets.Count -eq 0) {
        Write-Host 'OK: no key.properties, *.jks, or *.keystore files are tracked.'
    }
}

Write-Host "`n[3/3] Running flutter analyze and flutter test..."
Push-Location $mobileRoot
try {
    & flutter analyze
    if ($LASTEXITCODE -ne 0) {
        $failures.Add("flutter analyze failed (exit code $LASTEXITCODE)")
    }

    & flutter test
    if ($LASTEXITCODE -ne 0) {
        $failures.Add("flutter test failed (exit code $LASTEXITCODE)")
    }
} finally {
    Pop-Location
}

if ($failures.Count -gt 0) {
    Write-Host "`nPreflight FAILED:" -ForegroundColor Red
    foreach ($failure in $failures) {
        Write-Host " - $failure" -ForegroundColor Red
    }
    exit 1
}

Write-Host "`nPreflight passed." -ForegroundColor Green
Write-Host "`nRecommended release build commands (run inside mobile/):"
Write-Host '  flutter build apk --release --split-per-abi --obfuscate --split-debug-info=build/symbols'
Write-Host '  flutter build appbundle --release --obfuscate --split-debug-info=build/symbols'
Write-Host "`nNote: create mobile/android/key.properties from key.properties.example before publishing."
exit 0
