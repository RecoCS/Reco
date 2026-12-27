let chosenIds=new Set(),favorites=[],favoritePlayers=new Map()
function recordTargets(){
  const counts=new Map()
  for(const c of selected)counts.set(c.id,(counts.get(c.id)||0)+1)
  return (demo?.players||[]).filter(p=>counts.has(p.id)).map(p=>({...p,count:counts.get(p.id)}))
}
function updateTargets(){
  if(typeof renderLibraryBatch==="function")renderLibraryBatch()
  const targets=recordTargets()
  renderRecordEstimates()
  $("record-details").hidden=!demo
  if(!demo){
    $("targets").textContent="导入 Demo 后选择玩家和镜头。"
    setWorkbenchRecording("idle","待导入 Demo")
    return
  }
  const ready=targets.length>0 && !busy
  $("export").disabled=$("save").disabled=!ready
  const missingOutput=settings.roundKillFeed&&!settings.feedComposite&&!settings.feedKeepAlpha
  const missingCfg=settings.crosshairMode==="cfg"&&!settings.crosshairCfg
  const missingPov=!resolvePov(settings.povMode,demo.profile)
  $("record-preview").disabled=!ready||!demo.profile?.ready||demo.checking||missingCfg||missingPov
  $("record").disabled=$("record-preview").disabled||missingOutput
  $("remember").disabled=$("none").disabled=!chosenIds.size
  $("player-summary").textContent="已选 "+chosenIds.size+" / "+demo.players.length+" 人 · "+selected.length+" 个镜头"
  $("targets").textContent=targets.length?
    "录制视角 · "+targets.map(p=>p.name+" ("+p.id+") · "+p.count+" 镜").join("、"):chosenIds.size?"请在镜头列表中勾选片段。":"尚未选择录制玩家。"
  const recordingBlocker=!chosenIds.size?"请先选择玩家":!targets.length?"请先勾选镜头":
    missingCfg?"请导入准星 CFG":demo.checking?"正在匹配版本":!demo.profile?.ready?"请先匹配版本":missingPov?"请更改录制视角":""
  if(!busy&&(!$("status").textContent||$("recording-card").dataset.state==="idle"))
    setWorkbenchRecording("idle",recordingBlocker||"可以录制")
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
  $("search").value=""
  renderPlayers()
  show()
}
const observedNames=new Map()
let csdmPlayerNames=new Map(),namesRequest=0
function favoriteNames(id){
  return [...new Set([...(csdmPlayerNames.get(id)||[]),...(observedNames.get(id)||[])])]
}
function favoriteName(id){
  return favoriteNames(id)[0]||id
}
async function refreshFavoriteNames(){
  const request=++namesRequest
  const status=$("favorite-name-status")
  status.hidden=true
  if(!favorites.length||$("nav-csdm").hidden||!globalThis.chrome?.runtime?.connectNative)return
  const names=new Map()
  try{
    await nativeTransfer({action:"getCsdmPlayerNames",ids:[...favorites]},message=>{
      if(message.state==="csdmPlayerNames")
        for(const {id,name} of message.rows){
          if(!names.has(id))names.set(id,[])
          names.get(id).push(name)
        }
      if(message.state==="csdmPlayerNamesDone")return true
    })
    if(request!==namesRequest)return
    csdmPlayerNames=names
    renderFavorites()
    renderLibraryBatch()
  }catch(error){
    if(request!==namesRequest)return
    status.textContent="暂时无法读取 CS:DM 的历史昵称 · "+error.message
    status.hidden=false
  }
}
function rankedFavorites(){
  return [...favorites].sort((a,b)=>(favoritePlayers.get(b)?.uses||0)-(favoritePlayers.get(a)?.uses||0))
}
function favoriteDetails(){
  return Object.fromEntries(favorites.map(id=>[id,favoritePlayers.get(id)]))
}
function renderFavorites(){
  const cards=$("favorite-cards")
  cards.replaceChildren()
  for(const id of rankedFavorites()){
    const profile=favoritePlayers.get(id)
    const card=node(cards,"li","")
    const [name,...aliases]=favoriteNames(id)
    node(card,"strong",name||"待识别昵称")
    if(aliases.length){
      const history=node(card,"p",aliases.slice(0,4).join(" · ")+(aliases.length>4?" …":""))
      history.className="favorite-history"
      history.title=aliases.join(" · ")
      history.setAttribute("aria-label","历史昵称："+history.title)
    }
    node(card,"code",id)
    node(card,"p","录制 "+profile.uses+" 次").className="favorite-uses"
    const actions=node(card,"div","")
    const remove=node(actions,"button","移除")
    remove.type="button"
    remove.className="plain"
    remove.setAttribute("aria-label","移除 "+favoriteName(id))
    remove.onclick=()=>saveFavorites(favorites.filter(value=>value!==id))
    remove.disabled=busy
  }
}
function learnFavoriteNames(players){
  for(const {id,name} of players){
    if(!name||name===id)continue
    if(!observedNames.has(id))observedNames.set(id,new Set())
    observedNames.get(id).add(name)
  }
  renderFavorites()
  if(typeof renderLibraryBatch==="function")renderLibraryBatch()
}
function loadFavorites(ids,details){
  favorites=Array.isArray(ids)?[...new Set(ids.filter(isPlayerId))].slice(0,128):[]
  favoritePlayers=new Map(favorites.map(id=>{
    const profile=details?.[id]
    return [id,{name:"",
      uses:Number.isInteger(profile?.uses)?Math.max(0,Math.min(2147483647,profile.uses)):0}]
  }))
  $("id-editor").disabled=busy
  $("id-message").textContent=favorites.length?"按完成录制的次数排序。":"添加后，导入 Demo 时会按 ID 匹配玩家。"
  $("id-message").classList.remove("warn")
  learnFavoriteNames(demo?.players||[])
  refreshFavoriteNames()
  matchFavorites()
  if(typeof renderLibraryBatch==="function")renderLibraryBatch()
}
function saveFavorites(ids,details=favoriteDetails()){
  if(busy)return
  if(ids.length>128){
    $("player-note").textContent="最多保存 128 个常用玩家。"
    $("player-note").classList.add("warn")
    return
  }
  loadFavorites(ids,details)
  persist(settings)
}
function countFavoriteRecordings(players){
  let changed=false
  for(const {id} of players){
    const profile=favoritePlayers.get(id)
    if(!profile)continue
    profile.uses=Math.min(2147483647,profile.uses+1)
    changed=true
  }
  if(changed){
    renderFavorites()
    persist(settings)
  }
}
$("id-form").onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  const ids=[...new Set($("id-input").value.split(/[,，;；\s]+/).filter(Boolean))]
  const next=[...new Set([...favorites,...ids])]
  if(!ids.length||next.length>128||!ids.every(isPlayerId)){
    $("id-message").textContent="请输入 17 位 SteamID64，最多保存 128 个。"
    $("id-message").classList.add("warn")
    return
  }
  saveFavorites(next)
  $("id-form").reset()
}
$("remember").onclick=()=>saveFavorites([...new Set([...favorites,...chosenIds])])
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
