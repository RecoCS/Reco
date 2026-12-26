function showProfile(p){
  $("runtime").dataset.alternative=String(p.alternative)
  $("runtime").dataset.ready=String(p.ready)
  $("game-status").textContent=p.message
  $("game-install").hidden=!p.canInstall
  $("game-pair").textContent="Demo "+p.demoGame+"　→　CS2 "+p.game+"　·　HLAE "+(p.hlae||"待检查")+(p.estimated?"（需试播）":"")+
    "　·　CS:DM 插件 "+(p.plugin==="latest"?"最新版":p.plugin)
  $("game-note").textContent=[
    p.alternative?"候选版本未验证实际播放兼容性，关闭自动匹配可限定同版。":"",
    p.ready?"使用独立客户端，Steam 主游戏保持不变。":p.installed?"本机发现 "+p.installed+"。":""
  ].join("")
  $("game-paths").replaceChildren()
  if(p.exe||p.folder)node($("game-paths"),"div",(p.exe?"CS2　":"离线版本目录　")+(p.exe||p.folder))
  if(p.hlaeExe)node($("game-paths"),"div","HLAE　"+p.hlaeExe)
}
async function detectGame(action="resolveVersion"){
  const item=demo
  if(!item||item.checking||busy)return
  const protocol=Number(item.header.network_protocol)
  const autoVersion=settings.autoVersion
  const buttons=["game-install","game-refresh","game-select"]
  item.checking=true
  control("autoVersion").disabled=true
  if(action!=="resolveVersion")recording(true)
  else updateTargets()
  $("game-status").textContent="正在核对 CS2 和 HLAE…"
  $("runtime").dataset.ready="pending"
  $("runtime").dataset.alternative="false"
  $("game-note").textContent=""
  for(const id of buttons)$(id).disabled=true
  try{
    if(!globalThis.chrome?.runtime?.connectNative)throw Error("请在 Chrome 扩展中连接本机助手")
    const profile=await nativeTransfer({action,protocol,autoVersion,gameProtocol:item.profile?.gameProtocol},msg=>{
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
      $("game-install").hidden=$("game-details").hidden=true
      $("game-pair").textContent="可继续选人和导出镜头"
    }
    $("runtime").dataset.ready="false"
    $("game-status").textContent=e.message
  }finally{
    item.checking=false
    if(demo===item){
      $("game-details").hidden=!item.profile
      for(const id of buttons)$(id).disabled=false
      if(busy)recording(false)
      else updateTargets()
      if(autoVersion!==settings.autoVersion)detectGame()
    }
    control("autoVersion").disabled=!!demo?.checking
  }
}
$("game-refresh").onclick=()=>detectGame()
$("game-select").onclick=()=>detectGame("selectGame")

$("game-install").onclick=()=>{
  const p=demo?.profile
  if(!p?.canInstall||busy)return
  if(confirm("使用 SteamCMD 单独下载 CS2 "+p.game+"？请预留 90 GB，保持工作台打开。不会切换 Steam 主游戏版本。\n"+p.folder))
    detectGame("installOffline")
}
