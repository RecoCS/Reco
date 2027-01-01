param([string]$ClientVersion = '2000955',[switch]$Navigation)
$ErrorActionPreference='Stop'
if ($ClientVersion -notmatch '^[0-9]{1,10}$') { throw 'Invalid CS2 ClientVersion' }
$release="https://github.com/pnxenopoulos/awpy-data/releases/download/$ClientVersion"
$dir=Join-Path $PSScriptRoot 'geometry'
$artifacts=@{'geometry.zip'='d24bb0ec592bf188eaedbe8d6d370f034a0bf489b4648e3d4f597c5263659db1'}
if ($Navigation) { $artifacts['navs.zip']='1a159a44ffd8b863dacaa492d2a1f7a108208ee53e5791e67985185149a76096' }
if ($ClientVersion -ne '2000955') {
    $manifest=Invoke-RestMethod -Uri "$release/manifest.json"
    if ([string]$manifest.client_version -ne $ClientVersion) { throw 'ClientVersion mismatch' }
}
foreach ($asset in $artifacts.Keys) {
    $name=if ($asset -eq 'geometry.zip') { "$ClientVersion.zip" } else { "$ClientVersion-navs.zip" }
    $target=Join-Path $dir $name
    $expected=if ($ClientVersion -eq '2000955') { $artifacts[$asset] } else { $manifest.artifacts.$asset.sha256 }
    if ($expected -notmatch '^[a-fA-F0-9]{64}$') { throw 'Missing release digest' }
    if (Test-Path -LiteralPath $target) {
        if ((Get-FileHash -LiteralPath $target).Hash -ne $expected) { throw "Unexpected existing data at $target" }
        Write-Output "Verified $target"
        continue
    }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $temp=Join-Path $dir ([Guid]::NewGuid().ToString('N')+'.tmp')
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "$release/$asset" -OutFile $temp
        if ((Get-FileHash -LiteralPath $temp).Hash -ne $expected) { throw 'Geometry checksum mismatch' }
        [IO.File]::Move($temp,$target)
        Write-Output "Installed $target"
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}
