[CmdletBinding()]
param(
    [Parameter(Mandatory, Position=0)][string]$Demo,
    [string]$Output,
    [switch]$CurrentMap
)
$ErrorActionPreference = 'Stop'
$source = Get-Item -LiteralPath $Demo
if ($source.PSIsContainer -or $source.Extension -ne '.dem') { throw 'Select a .dem file.' }
if (!$Output) {
    $suffix = if ($CurrentMap) { '-S2DVR-current.dem' } else { '-S2DVR.dem' }
    $Output = Join-Path (Join-Path $source.DirectoryName 'Transferred') ($source.BaseName + $suffix)
}
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if ([IO.Path]::GetExtension($target) -ne '.dem' -or (Test-Path -LiteralPath $target)) {
    throw "Choose a new .dem output path: $target"
}
$recoData = Join-Path $env:LOCALAPPDATA 'RecoCS'
$legacyData = Join-Path $env:LOCALAPPDATA 'CS Demo Studio'
if (!(Test-Path -LiteralPath $recoData) -and (Test-Path -LiteralPath $legacyData -PathType Container)) { $recoData = $legacyData }
$dir = Join-Path $recoData 'Tools\S2DVR'
$exe = Join-Path $dir 's2dvr-upgrade.exe'
$zipHash = 'b90cadb3bbbbb47738f4ac4a8eafec72b209353515e1a1086131fec3ab95d61f'
$exeHash = 'bb33f2a0a7dc8271514dff64c5ebe9be48ddcc903fa6b8a4bba0ba43959d56de'
if (!(Test-Path -LiteralPath $dir)) {
    $temp = "$dir-$([guid]::NewGuid().ToString('N'))"
    [IO.Directory]::CreateDirectory((Split-Path -Parent $dir)) | Out-Null
    try {
        $url = 'https://github.com/jhohen217/S2DVR-DemoTools/releases/download/v1.11.0/S2DVR-DemoTools-windows-x64.zip'
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile "$temp.zip"
        if ((Get-FileHash -LiteralPath "$temp.zip").Hash -ne $zipHash) { throw 'S2DVR ZIP checksum mismatch.' }
        Expand-Archive -LiteralPath "$temp.zip" -DestinationPath $temp
        [IO.Directory]::Move($temp, $dir)
    } finally {
        [IO.File]::Delete("$temp.zip")
    }
}
if ((Get-FileHash -LiteralPath $exe).Hash -ne $exeHash) { throw "Unexpected S2DVR executable: $exe" }
$options = @('--verify')
if ($CurrentMap) { $options += '--no-map-compat' }
$parent = Split-Path -Parent $target
[IO.Directory]::CreateDirectory($parent) | Out-Null
$stage = Join-Path $parent ("s2dvr-$([guid]::NewGuid().ToString('N')).dem")
try {
    & $exe $source.FullName -o $stage @options
    if ($LASTEXITCODE) { throw 'Demo conversion failed.' }
    & $exe verify $stage
    if ($LASTEXITCODE) { throw 'Converted demo failed verification.' }
    [IO.File]::Move($stage, $target)
    Write-Output "Verified: $target"
} finally {
    [IO.File]::Delete($stage)
}
