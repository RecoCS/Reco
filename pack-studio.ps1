param([string]$Chrome="$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
      [string]$Key)
$ErrorActionPreference='Stop'
if(!$Key){
    $Key=Join-Path $env:USERPROFILE '.recocs.pem'
    if(!(Test-Path -LiteralPath $Key)){ $Key=Join-Path $env:USERPROFILE '.csdemo-studio.pem' }
}
if(!(Test-Path -LiteralPath $Key)){throw 'Missing extension signing key'}
if(!(Test-Path -LiteralPath $Chrome)){throw 'Missing Chrome'}
$work=Join-Path $env:TEMP ("recocs-pack-"+[guid]::NewGuid().ToString("N"))
New-Item -Path $work -ItemType Directory|Out-Null
$src=Join-Path $PSScriptRoot 'studio'
$stage=Join-Path $work 'studio'
Copy-Item -LiteralPath $src -Destination $stage -Recurse
$proc=Start-Process -FilePath $Chrome -ArgumentList "--pack-extension=""$stage""","--pack-extension-key=""$Key""","--user-data-dir=""$work\pack-profile""","--no-first-run" -WindowStyle Hidden -Wait -PassThru
$package=Join-Path $work 'studio.crx'
if($proc.ExitCode -ne 0 -or !(Test-Path -LiteralPath $package)){throw 'Failed to build CRX'}
node -e "const fs=require('fs'),b=fs.readFileSync(process.argv[1]);if(b.toString('ascii',0,4)!=='Cr24'||b.readUInt32LE(4)!==3)throw Error('CRX');fs.writeFileSync(process.argv[2],b.subarray(12+b.readUInt32LE(8)))" $package "$work\payload.zip"
if($LASTEXITCODE){throw 'Invalid CRX3'}
Expand-Archive -LiteralPath "$work\payload.zip" -DestinationPath "$work\payload"
Get-ChildItem -LiteralPath $src -File -Recurse | ForEach-Object {
    $relative=$_.FullName.Substring($src.Length+1)
    if((Get-FileHash -LiteralPath $_.FullName).Hash -ne (Get-FileHash -LiteralPath "$work\payload\$relative").Hash){throw "Mismatch $relative"}
}
Copy-Item -LiteralPath $package -Destination (Join-Path $PSScriptRoot 'RecoCS.crx') -Force
Write-Output ("CRX3 verified, version "+(Get-Content -LiteralPath "$work\payload\manifest.json" -Raw|ConvertFrom-Json).version)
