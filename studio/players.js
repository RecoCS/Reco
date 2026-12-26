let chosenIds=new Set(),favorites=[]
function recordTargets(){
  const counts=new Map()
  for(const c of selected)counts.set(c.id,(counts.get(c.id)||0)+1)
  return (demo?.players||[]).filter(p=>counts.has(p.id)).map(p=>({...p,count:counts.get(p.id)}))
}
function previewPlayer(targets=recordTargets()){
  const player=targets[0]
  $("badge-label").textContent=player?playerLabel(player,settings.showPlayerSteamId):
    (settings.showPlayerSteamId?"玩家昵称　·　SteamID64":"玩家昵称")
  $("badge-note").textContent=targets.length>1?"预览首位已选玩家。每份成片显示各自的玩家信息。":
    player?"玩家信息会直接显示在录制视频中。":"选择录制玩家后可预览实际昵称。"
}
function pendingIds(){
  return $("id-input").value.trim()!==favorites.join(", ")
}
function updateTargets(){
  const targets=recordTargets()
  previewPlayer(targets)
  if(!demo)return
  const ready=targets.length>0 && !busy && !pendingIds()
  $("export").disabled=$("save").disabled=!ready
  const missingOutput=settings.roundKillFeed&&!settings.feedComposite&&!settings.feedKeepAlpha
  const missingCfg=settings.crosshairMode==="cfg"&&!settings.crosshairCfg
  const missingPov=!resolvePov(settings.povMode,demo.profile)
  $("record-preview").disabled=!ready||!demo.profile?.ready||demo.checking||missingCfg||missingPov
  $("record").disabled=$("record-preview").disabled||missingOutput
  $("remember").disabled=$("none").disabled=!chosenIds.size
  $("player-summary").textContent="已选 "+chosenIds.size+" / "+demo.players.length+" 人 · "+selected.length+" 个镜头"
  $("targets").textContent=pendingIds()?"请先保存并匹配刚刚输入的 ID。":targets.length?
    "录制视角 · "+targets.map(p=>p.name+" ("+p.id+") · "+p.count+" 镜").join("、"):chosenIds.size?"请在镜头列表中勾选片段。":"尚未选择录制玩家。"
  const recordingBlocker=!chosenIds.size?"请先选择玩家":!targets.length?"请先勾选镜头":
    missingCfg?"请导入准星 CFG":demo.checking?"正在匹配版本":!demo.profile?.ready?"请先匹配版本":missingPov?"请更改录制视角":""
  $("record-preview").title=recordingBlocker
  $("record").title=recordingBlocker||(missingOutput?"请选择击杀画面输出":"")
  $("export").textContent=targets.length>1?"导出分玩家配置 ZIP":"导出 CS:DM 配置"
  for(const button of $("players").querySelectorAll("button")){
    const active=chosenIds.has(button.dataset.id)
    button.classList.toggle("active",active)
    button.setAttribute("aria-pressed",String(active))
  }
}
function renderPlayers(){
  const q=$("search").value.trim().toLowerCase()
  const players=demo.players.filter(p=>!q||p.id.includes(q)||p.name.toLowerCase().includes(q))
  $("players").replaceChildren()
  if(!players.length)node($("players"),"p","没有找到匹配的玩家，请检查昵称或 ID。")
  for(const p of players){
    const button=node($("players"),"button","")
    button.type="button"
    button.dataset.id=p.id
    button.disabled=!p.clips
    button.title=p.name+" · "+p.id
    if(p.userId!=null)button.title+=" · 本场 UserID "+p.userId
    const identity=node(button,"span","")
    node(identity,"b",p.name)
    node(identity,"code",p.id)
    node(button,"small",p.clips?p.kills+" 杀 · "+p.clips+" 镜":"无击杀")
    button.onclick=()=>{
      if(busy)return
      if(!chosenIds.delete(p.id))chosenIds.add(p.id)
      show()
    }
  }
  $("all").textContent=q?"仅选匹配结果":"全选可录玩家"
  $("all").disabled=!players.some(p=>p.clips)
  $("all").onclick=()=>{
    chosenIds=new Set(players.filter(p=>p.clips).map(p=>p.id))
    show()
  }
  updateTargets()
}
function matchFavorites(){
  if(!demo)return
  chosenIds=matchPlayers(favorites,demo.players)
  const absent=favorites.filter(id=>!demo.players.some(p=>p.id===id))
  const empty=demo.players.filter(p=>favorites.includes(p.id)&&!p.clips)
  const notes=[]
  if(absent.length)notes.push("本场未找到 "+absent.join("、"))
  if(empty.length)notes.push("无可录击杀 "+empty.map(p=>p.name).join("、"))
  $("player-note").textContent=notes.join(" · ")||"点击玩家可多选，按 SteamID64 单独录制。"
  $("player-note").classList.toggle("warn",!!notes.length)
  $("search").value=""
  renderPlayers()
  show()
}
function loadFavorites(ids){
  favorites=Array.isArray(ids)?[...new Set(ids.filter(isPlayerId))]:[]
  $("id-input").value=favorites.join(", ")
  $("forget").hidden=!favorites.length
  $("id-message").textContent=favorites.length?"已设 "+favorites.length+" 个常用 ID，导入 Demo 自动匹配。":"可留空，导入后直接勾选玩家。"
  $("id-message").classList.remove("warn")
  $("id-editor").disabled=false
  matchFavorites()
}
function saveFavorites(ids){
  if(busy)return
  loadFavorites(ids)
  persist(settings)
}
$("id-input").oninput=()=>{
  $("id-message").textContent=pendingIds()?"点击“保存并匹配”后生效。":"导入 Demo 时按完整 ID 匹配。"
  $("id-message").classList.remove("warn")
  updateTargets()
}
$("id-form").onsubmit=e=>{
  e.preventDefault()
  const ids=[...new Set($("id-input").value.split(/[,，;；\s]+/).filter(Boolean))]
  if(!ids.length || ids.length>128 || !ids.every(isPlayerId)){
    $("id-message").textContent="请填写 17 位 SteamID64，最多 128 个。"
    $("id-message").classList.add("warn")
    return
  }
  saveFavorites(ids)
}
$("forget").onclick=()=>saveFavorites([])
$("remember").onclick=()=>saveFavorites([...chosenIds])
$("search").oninput=renderPlayers
$("none").onclick=()=>{chosenIds.clear();show()}

// CS:DM strips comment markers even inside a JSON string (e.g. a player's #).
function jobJson(cfg){
  return JSON.stringify(cfg,null,2).replaceAll("#","\\u0023").replaceAll("/","\\u002f")
}

// A single standard ZIP download avoids browser multi-download prompts.
// Only store plain JSON entries, with numeric names from checked SteamIDs.
function jobsZip(jobs){
  const parts=[],directory=[],encoder=new TextEncoder()
  let offset=0,size=0
  for(const {id,cfg} of jobs){
    const name=encoder.encode(id+".json"), data=encoder.encode(jobJson(cfg))
    let crc=0xffffffff
    for(const byte of data){
      crc^=byte
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
    }
    const local=new DataView(new ArrayBuffer(30))
    local.setUint32(0,0x04034b50,true)
    local.setUint16(4,20,true)
    local.setUint16(12,33,true)
    local.setUint32(14,~crc,true)
    local.setUint32(18,data.length,true)
    local.setUint32(22,data.length,true)
    local.setUint16(26,name.length,true)
    parts.push(local,name,data)
    const entry=new DataView(new ArrayBuffer(46))
    entry.setUint32(0,0x02014b50,true)
    entry.setUint16(4,20,true)
    new Uint8Array(entry.buffer,6,26).set(new Uint8Array(local.buffer,4))
    entry.setUint32(42,offset,true)
    directory.push(entry,name)
    size+=46+name.length
    offset+=30+name.length+data.length
  }
  const end=new DataView(new ArrayBuffer(22))
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,jobs.length,true)
  end.setUint16(10,jobs.length,true)
  end.setUint32(12,size,true)
  end.setUint32(16,offset,true)
  return new Blob([...parts,...directory,end],{type:"application/zip"})
}
