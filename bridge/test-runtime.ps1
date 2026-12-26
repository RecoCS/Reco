param([string[]]$Demos=@(),[switch]$Capture)
$ErrorActionPreference='Stop'
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$target=Join-Path $PSScriptRoot ("studio-test-"+[guid]::NewGuid().ToString("N")+".exe")
$sources=Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' -File | Where-Object Name -ne 'TestUpdate.cs'
try {
    & $compiler /nologo /codepage:65001 /main:CheckDemo /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/out:$target" $sources.FullName
    if($LASTEXITCODE){throw 'Failed to compile runtime tests'}
    & $target $Demos
    if($LASTEXITCODE){throw 'Runtime tests failed'}
    if($Capture){
        & node "$PSScriptRoot\..\test-capture.cjs" $target
        if($LASTEXITCODE){throw 'FFmpeg integration failed'}
    }
} finally {
    if(Test-Path -LiteralPath $target){Remove-Item -LiteralPath $target}
}
