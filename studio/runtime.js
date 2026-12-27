const gameButtons=["game-install","game-steam","game-refresh","game-select","game-depot-help"]
const steamDepots={common:2347770,windows:2347771}
function depotManifest(kind){
  const value=$("game-depot-"+kind).value.trim()
  return /^[1-9]\d{0,19}$/.test(value)&&BigInt(value)<=18446744073709551615n?value:""
}
function syncDepotActions(){
  const locked=busy||!!demo?.checking
  for(const kind of Object.keys(steamDepots)){
    $("game-depot-"+kind).disabled=locked
    $("game-depot-copy-"+kind).disabled=locked||!depotManifest(kind)
  }
  $("game-depot-import").disabled=locked||!depotManifest("common")||!depotManifest("windows")
}
function hideDepotPanel(){
  $("game-depots").hidden=true
  $("game-depot-help").setAttribute("aria-expanded","false")
}
function resetDepotPanel(){
  hideDepotPanel()
  delete $("game-depots").dataset.protocol
  $("game-depot-common").value=$("game-depot-windows").value=""
  $("game-depot-status").textContent=""
}
function resetProfile(){
  $("version-tools").hidden=$("game-install").hidden=$("game-depot-help").hidden=
    $("game-hlae-manual").hidden=$("game-steam").hidden=true
  $("game-pair").textContent=""
  resetDepotPanel()
}
function showProfile(p){
  $("runtime").dataset.alternative=String(p.alternative)
  $("runtime").dataset.ready=String(p.ready)
  $("game-status").textContent=p.ready
    ? (p.steam?"Steam 当前版 CS2 ":"离线 CS2 ")+p.game+(p.alternative&&!p.steam?" · 需试播":"")
    : p.message
  $("game-install").hidden=p.ready||p.canUseSteam||!p.canInstall
  $("game-install").textContent=(p.canDownloadDepots?"自动安装历史版 ":"下载离线版 ")+p.game
  $("game-depot-help").hidden=!!(p.ready||p.exe||p.canInstall&&!p.canDownloadDepots||p.canUseSteam||p.steam)
  $("game-depot-help").textContent=p.canDownloadDepots?"手动下载 / 导入":"通过 Steam 下载历史版"
  if($("game-depot-help").hidden)hideDepotPanel()
  if($("game-depots").dataset.protocol!==String(p.gameProtocol)){
    resetDepotPanel()
    $("game-depots").dataset.protocol=p.gameProtocol
    $("game-depot-common").value=p.commonManifest||""
    $("game-depot-windows").value=p.windowsManifest||""
  }
  $("game-depot-version").textContent="目标版本 CS2 "+p.game
  $("game-depot-build").hidden=p.gameProtocol!==13992
  $("game-hlae-manual").hidden=!p.exe||!p.hlaeManualFolder
  $("game-hlae-folder").hidden=$("game-hlae-manual").hidden
  if(p.hlaeManualFolder){
    $("game-hlae-manual").textContent="下载 HLAE "+p.hlae+" ↗"
    $("game-hlae-manual").href="https://github.com/advancedfx/advancedfx/releases/tag/v"+encodeURIComponent(p.hlae)
    $("game-hlae-folder").textContent="解压到 "+p.hlaeManualFolder+" 后重新检测。"
  }
  $("version-tools").hidden=false
  $("game-steam").hidden=p.steam?!p.canUseOffline:!p.canUseSteam
  $("game-steam").textContent=p.steam?"切回离线匹配":"使用 Steam 当前版"
  $("game-pair").textContent=p.ready
    ? ["Demo "+p.demoGame,p.hlae?"HLAE "+p.hlae:""].filter(Boolean).join(" · ")
    : ""
}
async function detectGame(action="resolveVersion",steam=demo?.steamPreference,options={}){
  const item=demo
  if(!item||item.checking||busy)return
  const beforePov=resolvePov(settings.povMode,item.profile)
  const wasReady=!!item.profile?.ready
  const protocol=Number(item.header.network_protocol)
  const autoVersion=settings.autoVersion
  item.checking=true
  control("autoVersion").disabled=true
  if(action!=="resolveVersion")recording(true)
  else updateTargets()
  $("game-status").textContent="正在核对 CS2 和 HLAE…"
  $("runtime").dataset.ready="pending"
  $("runtime").dataset.alternative="false"
  $("game-pair").textContent=""
  for(const id of gameButtons)$(id).disabled=true
  try{
    if(!globalThis.chrome?.runtime?.connectNative)throw Error("请在 Chrome 扩展中连接本机助手")
    const profile=await nativeTransfer({action,protocol,autoVersion,steam,
      ...(item.converted?{convertedPath:item.path}:{}),
      gameProtocol:item.profile?.gameProtocol,folder:item.profile?.folder,...options},msg=>{
      if(msg.state==="progress"&&demo===item)$("game-status").textContent=msg.message
      if(msg.state==="busy")throw Error(msg.message)
      if(msg.state==="profile")return msg.profile
    })
    if(demo!==item)return
    item.profile=profile
    showProfile(profile)
    return profile
  }catch(e){
    if(demo!==item)return
    if(item.profile&&action!=="resolveVersion")showProfile(item.profile)
    else{
      item.profile=null
      resetProfile()
      $("game-pair").textContent="可继续选人和导出镜头"
    }
    $("runtime").dataset.ready="false"
    $("game-status").textContent=e.message
  }finally{
    item.checking=false
    if(demo===item){
      if(beforePov!==resolvePov(settings.povMode,item.profile)||wasReady!==!!item.profile?.ready){
        const status=$("status").textContent
        const state=$("recording-card").dataset.state,label=$("recording-state").textContent
        recalculate()
        $("status").textContent=status
        if(status)setWorkbenchRecording(state,label)
      }
      for(const id of gameButtons)$(id).disabled=false
      if(busy)recording(false)
      else updateTargets()
      syncDepotActions()
      if(autoVersion!==settings.autoVersion)detectGame()
    }
    control("autoVersion").disabled=!!demo?.checking
  }
}
$("game-refresh").onclick=()=>detectGame()
$("game-select").onclick=()=>detectGame("selectGame")
$("game-steam").onclick=()=>{
  if(!demo||demo.checking||busy)return
  demo.steamPreference=!demo.profile?.steam
  return detectGame()
}
$("game-depot-help").onclick=()=>{
  const panel=$("game-depots")
  panel.hidden=!panel.hidden
  $("game-depot-help").setAttribute("aria-expanded",String(!panel.hidden))
  syncDepotActions()
}
for(const [kind,depot] of Object.entries(steamDepots)){
  $("game-depot-"+kind).oninput=syncDepotActions
  $("game-depot-copy-"+kind).onclick=async ()=>{
    const manifest=depotManifest(kind)
    if(!manifest)return
    const command="download_depot 730 "+depot+" "+manifest
    try{
      await navigator.clipboard.writeText(command)
      $("game-depot-status").textContent="已复制命令："+command
    }catch{
      $("game-depot-status").textContent=command
    }
  }
}
$("game-depot-import").onclick=async ()=>{
  const item=demo
  let p=item?.profile
  const commonManifest=depotManifest("common"),windowsManifest=depotManifest("windows")
  if(!p||p.exe||p.steam||p.canUseSteam||item.checking||busy||!commonManifest||!windowsManifest)return
  if(!p.downloadRootAvailable){
    const profile=await detectGame("selectOfflineFolder",false)
    if(demo!==item||!profile?.downloadRootAvailable||profile.exe||profile.canUseSteam||profile.gameProtocol!==p.gameProtocol||busy)return
    p=profile
  }
  if(confirm("将 Steam 控制台下载的两个 Depot 导入 CS2 "+p.game+"？\n"+p.folder))
    return detectGame("importSteamDepots",false,{commonManifest,windowsManifest})
}

$("game-install").onclick=async ()=>{
  const item=demo
  let p=item?.profile
  if(!p?.canInstall||p.canUseSteam||item.checking||busy)return
  if(!p.downloadRootAvailable){
    const selected=await detectGame("selectOfflineFolder",false)
    if(demo!==item||!selected?.canInstall||selected.canUseSteam||!selected.downloadRootAvailable||selected.gameProtocol!==p.gameProtocol||busy)return
    p=selected
  }
  const note=p.canDownloadDepots?"优先使用 Steam 已下载的文件，否则启动 DepotDownloader。请在新窗口扫码授权，预留 40 GB。":"请预留 90 GB。"
  if(confirm("下载离线 CS2 "+p.game+" 到以下目录？\n"+p.folder+"\n"+note+"下载时保持工作台打开。"))
    return detectGame("installOffline",false)
}
