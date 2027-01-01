let chosenId=null,favorites=[],favoritePlayers=new Map()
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
  const missingCfg=settings.crosshairMode==="cfg"&&!settings.crosshairCfg
  const missingPov=!resolvePov(settings.povMode,demo.profile)
  $("record-preview").disabled=!ready||!demo.profile?.ready||demo.checking||missingCfg||missingPov
  $("record").disabled=$("record-preview").disabled
  $("remember").disabled=$("none").disabled=!chosenId
  const player=demo.players.find(p=>p.id===chosenId)
  $("player-summary").textContent=player?player.name+" · "+selected.length+" 个镜头":"请选择一名玩家"
  $("targets").textContent=targets.length?
    "录制视角 · "+targets.map(p=>p.name+" · "+p.count+" 镜").join("、"):chosenId?(shotRows.length?"请在录制时间轴选择镜头。":"所选玩家没有可录制的击杀镜头。"):"尚未选择录制玩家。"
  const recordingBlocker=!chosenId?"请先选择玩家":!shotRows.length?"暂无可录镜头":!targets.length?"请先勾选镜头":
    missingCfg?"请导入准星 CFG":demo.checking?"正在匹配版本":!demo.profile?.ready?"请先匹配版本":missingPov?"请更改录制视角":""
  if(!busy&&(!$("status").textContent||$("recording-card").dataset.state==="idle"))
    setWorkbenchRecording("idle",recordingBlocker||"可以录制")
  $("record-preview").title=recordingBlocker
  $("record").title=recordingBlocker
  for(const button of $("players").querySelectorAll("button")){
    const active=chosenId===button.dataset.id
    button.setAttribute("aria-pressed",String(active))
  }
}
function groupedRoster(item){
  const stats=new Map(item.roster.map(p=>[p.id,{...p,kills:0,deaths:0}]))
  const faction=value=>value===2||value==="T"?"T":value===3||value==="CT"?"CT":undefined
  const teams=new Map()
  for(const p of stats.values())p.camp=faction(p.side)
  for(const event of [...item.events].sort((a,b)=>a.tick-b.tick)){
    if(event.is_warmup_period)continue
    const killer=stats.get(event.attacker_steamid),victim=stats.get(event.user_steamid)
    if((event.total_rounds_played??0)<12){
      for(const [p,num] of [[killer,event.attacker_team_num],[victim,event.user_team_num]]){
        if(!p||!faction(num))continue
        p.camp??=faction(num)
        if(p.team&&!teams.has(p.team))teams.set(p.team,p.camp)
      }
    }
    if(killer&&isEnemyKill(event))killer.kills++
    if(victim)victim.deaths++
  }
  for(const p of stats.values())p.camp=p.camp||teams.get(p.team)||p.team||"未知"
  return [...stats.values()].sort((a,b)=>csdmNames.compare(a.camp,b.camp)||b.kills-a.kills||csdmNames.compare(a.name,b.name))
}
function renderPlayers(){
  const q=$("search").value.trim().toLowerCase()
  const clips=new Map(demo.players.map(p=>[p.id,p.clips]))
  const players=groupedRoster(demo).map(p=>({...p,clips:clips.get(p.id)})).filter(p=>!q||p.id.includes(q)||p.name.toLowerCase().includes(q))
  $("players").replaceChildren()
  if(!players.length)node($("players"),"p","没有找到匹配的玩家，请检查昵称或 ID。")
  let prior
  for(const p of players){
    const button=node($("players"),"button","")
    button.type="button"
    button.dataset.id=p.id
    button.dataset.camp=p.camp
    if(prior!==p.camp)button.style.gridColumn="1"
    prior=p.camp
    button.title=[p.name,p.id,p.camp,p.team,p.clips+" 个镜头"].filter(Boolean).join(" · ")
    if(p.userId!=null)button.title+=" · 本场 UserID "+p.userId
    button.setAttribute("aria-label",button.title+" · "+p.kills+" 杀 "+p.deaths+" 死")
    node(button,"strong",p.name||p.id)
    node(button,"small",p.camp+" · "+p.kills+"/"+p.deaths)
    button.onclick=()=>{
      if(busy)return
      if(chosenId===p.id)return
      chosenId=p.id
      show()
    }
  }
  updateTargets()
}
function matchFavorites(){
  if(!demo)return
  const available=new Set(demo.players.map(p=>p.id))
  const ranked=rankedFavorites().filter(id=>available.has(id))
  if(!ranked.includes(chosenId))chosenId=ranked.find(id=>demo.players.some(p=>p.id===id&&p.clips))||ranked[0]||null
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
    $("player-summary").textContent="最多保存 128 个常用玩家。"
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
$("remember").onclick=()=>saveFavorites([...new Set([...favorites,chosenId])])
$("search").oninput=renderPlayers
$("none").onclick=()=>{chosenId=null;show()}

// CS:DM strips comment markers even inside a JSON string (e.g. a player's #).
function jobJson(cfg){
  return JSON.stringify(cfg,null,2).replaceAll("#","\\u0023").replaceAll("/","\\u002f")
}
