param([string]$Hlae="$HOME\.csdm\hlae")
$ErrorActionPreference='Stop'
$recoData=Join-Path $env:LOCALAPPDATA 'RecoCS'
$legacyData=Join-Path $env:LOCALAPPDATA 'CS Demo Studio'
if(!(Test-Path -LiteralPath $recoData) -and (Test-Path -LiteralPath $legacyData -PathType Container)){$recoData=$legacyData}
$root=Join-Path $recoData 'POV'
$target=Join-Path $root 'hlae-9d808505d42a'
$tag='prerelease-120-9d808505d42a7c1383c8a071fe14283b6bc81c57'
$name='AfxHookSource2-9d808505d42a-windows-x64.zip'
$archive=Join-Path $root $name
$expected='92ae295bd9e4fb29fcbf88e96b4284e0d4d91a8bf14e73645216b07d5e4f924a'
$dll='b84654f847189720acbc436c6ee4d9817024875672835a4ef9fb369e05f56301'
if((Get-FileHash -LiteralPath "$Hlae\HLAE.exe").Hash -ne 'da33331ed2470cb0466e72da440d1d27f677381122540218f03a84f9b1457bd0' -or
   !(Test-Path -LiteralPath "$Hlae\resources\AfxHookSource2\snippets\mirv_script_voice.js")){
    throw 'Please specify the full official HLAE 2.194.0 installation with -Hlae.'
}
if(Test-Path -LiteralPath $target){
    if((Get-FileHash -LiteralPath "$target\x64\AfxHookSource2.dll").Hash -ne $dll){throw "Unexpected POV installation in $target"}
    Write-Output "Installed: $target"
    return
}
[IO.Directory]::CreateDirectory($root)|Out-Null
if(!(Test-Path -LiteralPath $archive)){
    Invoke-WebRequest -UseBasicParsing "https://github.com/WangChuDi/advancedfx/releases/download/$tag/$name" -OutFile $archive
}
if((Get-FileHash -LiteralPath $archive).Hash -ne $expected){throw "POV archive mismatch: $archive"}
$stage=Join-Path $root ("stage-"+[guid]::NewGuid().ToString("N"))
Copy-Item -LiteralPath $Hlae -Destination $stage -Recurse
Expand-Archive -LiteralPath $archive -DestinationPath "$stage\x64" -Force
if((Get-FileHash -LiteralPath "$stage\x64\AfxHookSource2.dll").Hash -ne $dll){throw 'POV DLL mismatch'}
[IO.Directory]::Move($stage,$target)
Write-Output "Installed: $target"
