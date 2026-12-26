$ErrorActionPreference='Stop'
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $compiler /nologo /codepage:65001 /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$PSScriptRoot\Host.exe" "$PSScriptRoot\Host.cs" "$PSScriptRoot\DemoFiles.cs" "$PSScriptRoot\Runtime.cs" "$PSScriptRoot\Session.cs" "$PSScriptRoot\RoundCapture.cs" "$PSScriptRoot\Steam.cs" "$PSScriptRoot\HlaeRelease.cs" "$PSScriptRoot\HlaeUpdater.cs" "$PSScriptRoot\RecordingSettings.cs"
if ($LASTEXITCODE) {throw 'Failed to compile Host.exe'}
