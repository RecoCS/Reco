const gameButtons=["game-install","game-steam","game-folder","game-refresh","game-select","game-depot-help"]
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
function showProfile(p){
  $("runtime").dataset.alternative=String(p.alternative)
  $("runtime").dataset.ready=String(p.ready)
  $("game-status").textContent=p.message
  $("game-install").hidden=!p.canInstall
  $("game-install").textContent=(p.canDownloadDepots?"自动安装历史版 ":"下载离线版 ")+p.game
  $("game-depot-help").hidden=!!(p.exe||p.canInstall&&!p.canDownloadDepots||p.canUseSteam||p.steam)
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
  if(p.hlaeManualFolder){
    $("game-hlae-manual").textContent="下载 HLAE "+p.hlae+" ↗"
    $("game-hlae-manual").href="https://github.com/advancedfx/advancedfx/releases/tag/v"+encodeURIComponent(p.hlae)
  }
  $("game-steam").hidden=!p.canUseSteam&&!p.steam
  $("game-steam").textContent=p.steam?"切回离线匹配":"使用 Steam 版"
  $("game-folder").textContent=p.downloadRoot?"更改下载目录":"选择下载目录"
  $("game-folder").title=p.downloadRoot||""
  $("game-pair").textContent="Demo "+p.demoGame+"　→　CS2 "+p.game+"　·　HLAE "+(p.hlae||"待检查")+(p.estimated?"（需试播）":"")+
    "　·　CS:DM 插件 "+(p.plugin==="latest"?"最新版":p.plugin)
  $("game-note").textContent=[
    p.canDownloadDepots?"优先复用已完成的 Steam 下载。缺少文件时请用 Steam 手机应用扫码，助手将下载两个清单并校验版本和签名。":"",
    p.alternative?"候选版本未验证实际播放兼容性，关闭自动匹配可限定同版。":"",
    p.ready?(p.steam?"使用 Steam 库当前安装的正式版进行 Demo 回放。":"使用独立客户端。"):"",
    p.installed?"本机发现 "+p.installed+"。":"",
    p.downloadRoot&&!p.downloadRootAvailable?"已保存的下载目录当前不可用。":"",
    p.exe&&p.hlaeManualFolder?"将 HLAE 便携 ZIP 解压到下方的 HLAE 安装目录，然后重新检测。":""
  ].join(" ")
  $("game-paths").replaceChildren()
  if(p.exe)node($("game-paths"),"div",(p.steam?"Steam CS2　":"离线 CS2　")+p.exe)
  if(p.downloadRoot)node($("game-paths"),"div","下载目录　"+p.downloadRoot)
  if(p.downloadRoot&&!p.exe&&!p.steam&&p.canInstall)node($("game-paths"),"div","本次离线版目录　"+p.folder)
  if(p.hlaeExe)node($("game-paths"),"div","HLAE　"+p.hlaeExe)
  if(p.hlaeManualFolder)node($("game-paths"),"div","HLAE 安装目录　"+p.hlaeManualFolder)
}
async function detectGame(action="resolveVersion",steam=demo?.profile?.steam===true,options={}){
  const item=demo
  if(!item||item.checking||busy)return
  const beforePov=resolvePov(settings.povMode,item.profile)
  const wasReady=!!item.profile?.ready
  const protocol=Number(item.header.network_protocol)
  const autoVersion=settings.autoVersion
  if(item.converted&&!autoVersion)steam=false
  item.checking=true
  control("autoVersion").disabled=true
  if(action!=="resolveVersion")recording(true)
  else updateTargets()
  $("game-status").textContent="正在核对 CS2 和 HLAE…"
  $("runtime").dataset.ready="pending"
  $("runtime").dataset.alternative="false"
  $("game-note").textContent=""
  for(const id of gameButtons)$(id).disabled=true
  try{
    if(!globalThis.chrome?.runtime?.connectNative)throw Error("请在 Chrome 扩展中连接本机助手")
    const profile=await nativeTransfer({action,protocol,autoVersion,steam,
      ...(item.converted?{convertedPath:item.path,preferCurrent:!item.profile}:{}),
      gameProtocol:item.profile?.gameProtocol,folder:item.profile?.folder,...options},msg=>{
      if(msg.state==="progress")$("game-status").textContent=msg.message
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
      $("game-install").hidden=$("game-depot-help").hidden=$("game-hlae-manual").hidden=
        $("game-steam").hidden=$("game-details").hidden=true
      hideDepotPanel()
      $("game-pair").textContent="可继续选人和导出镜头"
    }
    $("runtime").dataset.ready="false"
    $("game-status").textContent=e.message
  }finally{
    item.checking=false
    if(demo===item){
      if(beforePov!==resolvePov(settings.povMode,item.profile)||wasReady!==!!item.profile?.ready){
        const status=$("status").textContent
        recalculate()
        $("status").textContent=status
      }
      $("game-details").hidden=!item.profile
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
$("game-folder").onclick=()=>detectGame("selectOfflineFolder")
$("game-steam").onclick=()=>detectGame("resolveVersion",!demo?.profile?.steam)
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
  if(!p||p.exe||p.steam||item.checking||busy||!commonManifest||!windowsManifest)return
  if(!p.downloadRootAvailable){
    const profile=await detectGame("selectOfflineFolder",false)
    if(demo!==item||!profile?.downloadRootAvailable||profile.exe||profile.gameProtocol!==p.gameProtocol||busy)return
    p=profile
  }
  if(confirm("将 Steam 控制台下载的两个 Depot 导入 CS2 "+p.game+"？\n"+p.folder))
    return detectGame("importSteamDepots",false,{commonManifest,windowsManifest})
}

$("game-install").onclick=async ()=>{
  const item=demo
  let p=item?.profile
  if(!p?.canInstall||item.checking||busy)return
  if(!p.downloadRootAvailable){
    const selected=await detectGame("selectOfflineFolder",false)
    if(demo!==item||!selected?.canInstall||!selected.downloadRootAvailable||selected.gameProtocol!==p.gameProtocol||busy)return
    p=selected
  }
  const note=p.canDownloadDepots?"优先使用 Steam 已下载的文件，否则启动 DepotDownloader。请在新窗口扫码授权，预留 40 GB。":"请预留 90 GB。"
  if(confirm("下载离线 CS2 "+p.game+" 到以下目录？\n"+p.folder+"\n"+note+"下载时保持工作台打开。"))
    return detectGame("installOffline",false)
}
