$ErrorActionPreference='Stop'
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$sources=Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' -File |
    Where-Object Name -NotIn @('CheckDemo.cs','TestUpdate.cs')
& $compiler /nologo /codepage:65001 /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$PSScriptRoot\RecoCS.Host.exe" $sources.FullName
if ($LASTEXITCODE) {throw 'Failed to compile RecoCS.Host.exe'}
