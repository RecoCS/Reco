param([string]$Exe,[switch]$Uninstall)
$ErrorActionPreference='Stop'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\local.recocs'
if($Uninstall){
 if(Test-Path $key){Remove-Item -LiteralPath $key}
 return
}
if(!(Test-Path -LiteralPath "$PSScriptRoot\RecoCS.Host.exe")){ throw 'Run build.ps1 first' }
if(!$Exe -and !(Test-Path -LiteralPath "$PSScriptRoot\csdm.txt")){
 $cli=Get-Command csdm.cmd -ErrorAction SilentlyContinue
 if($cli){ $Exe=Join-Path (Split-Path $cli.Source) 'cs-demo-manager.exe' }
 elseif(Test-Path -LiteralPath "$env:LOCALAPPDATA\Programs\cs-demo-manager\cs-demo-manager.exe"){
   $Exe="$env:LOCALAPPDATA\Programs\cs-demo-manager\cs-demo-manager.exe"
 }
}
if($Exe){
 $Exe=(Resolve-Path -LiteralPath $Exe).Path
 if((Split-Path $Exe -Leaf) -ne 'cs-demo-manager.exe'){throw 'Select cs-demo-manager.exe'}
 Set-Content -LiteralPath "$PSScriptRoot\csdm.txt" -Value $Exe -Encoding UTF8
} elseif(!(Test-Path -LiteralPath "$PSScriptRoot\csdm.txt")){
 Write-Output 'HLAE updates enabled. Run install.ps1 -Exe <path to cs-demo-manager.exe> to enable recording.'
}
$manifest="$PSScriptRoot\recocs-host.json"
$data=@{name='local.recocs';description='RecoCS';path="$PSScriptRoot\RecoCS.Host.exe";type='stdio';allowed_origins=@('chrome-extension://nhkdimhkniogbpffhggkanemmhmnfkll/')}
[IO.File]::WriteAllText($manifest,($data | ConvertTo-Json))
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifest
