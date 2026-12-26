$ErrorActionPreference='Stop'
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$target=Join-Path $env:TEMP ("csdemo-test-"+[guid]::NewGuid().ToString("N")+".exe")
try {
    & $compiler /nologo /codepage:65001 /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$target" "$PSScriptRoot\TestUpdate.cs" "$PSScriptRoot\HlaeRelease.cs" "$PSScriptRoot\HlaeUpdater.cs" "$PSScriptRoot\RecordingSettings.cs"
    if ($LASTEXITCODE) {throw 'Failed to compile tests'}
    & $target
    if ($LASTEXITCODE) {throw 'HLAE tests failed'}
} finally {
    if (Test-Path -LiteralPath $target) {Remove-Item -LiteralPath $target}
}
