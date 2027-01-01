const $=id=>document.getElementById(id)
let settings={...DEFAULTS}
let demo,filename,worker,selected=[],busy=false
const rate=()=>tickRate(settings,demo?.detected)
function clock(t){
  const seconds=Math.floor(t/(Number(demo?.detected)||64))
  return [Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,"0")).join(":")
}
function node(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
function setWorkbenchRecording(state,label){
  $("recording-card").dataset.state=state
  $("recording-state").textContent=label
}
const rosterPlaceholder=$("picker-placeholder").querySelector(".roster-placeholder-grid")
function showClipPanels(ready){
  if(ready&&rosterPlaceholder.childElementCount!==demo.players.length){
    rosterPlaceholder.replaceChildren()
    for(let i=0;i<demo.players.length;i++)node(rosterPlaceholder,"span","")
  }
  if(!ready){
    $("save").disabled=true
    $("player-summary").textContent=""
  }
  $("picker").hidden=$("clip-picker").closest(".cuts").hidden=!ready
  $("picker-placeholder").hidden=ready
}
for(let i=0;i<10;i++)node(rosterPlaceholder,"span","")
function outputSeconds(ticks){
  return ticks/(Number(demo?.detected)||64)/Number(settings.speed)
}
let recordNumbers
function renderRecordEstimates(){
  recordNumbers??=Object.fromEntries(["duration","preview-size","size"].map(key=>
    [key,new DotNumber($("record-"+key),5,{size:"var(--record-dot)",gap:"var(--record-dot-gap)"})]))
  const ticks=selected.reduce((sum,clip)=>sum+clip.endTick-clip.startTick,0)
  const seconds=outputSeconds(ticks)
  recordNumbers.duration.set(ticks?Number(seconds.toFixed(1)).toString():"—")
  for(const [key,options] of [["preview-size",previewSettings(settings)],["size",settings]]){
    const showSize=ticks>0
    const [size,unit]=libraryFileSize(seconds*estimatedVideoRate(options)/8)
    recordNumbers[key].set(showSize?size:"—")
    $("record-"+(key==="size"?"size":"preview")+"-unit").textContent=showSize?unit:"MB"
  }
}
function recalculate(){
  const pov=resolvePov(settings.povMode,demo?.profile)
  const active=pov==="native"||pov==="fixed"||pov==="mod"
  $("pov-note").textContent=settings.hudCenter==="demo"?"DEMO 使用原生观战视角和方形状态栏。":
    settings.hudCenter==="off"?"状态栏已关闭。":
    !demo?.profile?.ready?"POV 自动匹配仿第一人称视角。":
    pov!=="native"?"当前客户端使用兼容观战视角，POV 样式不可用。":"已匹配仿第一人称视角。"
  const {beforeSeconds:before,afterSeconds:after,framerate,resolution,tickrate}=settings
  const speed=Number(settings.speed)
  $("speed-note").textContent=(before+after).toFixed(1)+" 秒素材 → "+((before+after)/speed).toFixed(2)+" 秒成片 · "+framerate/speed+" FPS 采集"+(speed<1?"，慢放将增加采集用时。":"。")
  $("quality").textContent=resolution.replace("x"," × ")+"   /   "+framerate+" FPS"
  $("rate").textContent=rate()+" TICK"
  const mismatch=!!(tickrate&&demo?.detected&&tickrate!==demo.detected)
  $("rate-note").classList.toggle("warn",mismatch)
  $("rate-note").textContent=mismatch?"Demo 检测为 "+demo.detected+" Tick，手动值会影响镜头时长。":
    tickrate?"按每秒 "+tickrate+" Tick 计算镜头位置。":demo?.detected?"已从 Demo 识别到每秒 "+demo.detected+" Tick。":"自动读取 Demo，无法识别时使用 64 Tick。"
  if(demo){
    demo.clips=plan(demo.events,demo.limit,rate(),before,after,demo.rounds,demo.clutches,active&&settings.povStopAtDeath)
    demo.players=playerStats(demo.roster,demo.clips)
    display()
  }
}
let shotRows=[]
let inspectedShot
function shotTitle(c){
  const clutch=c.clutch?" · 1v"+c.clutch.opponents+(typeof c.clutch.won==="boolean"?(c.clutch.won?" 胜":" 负"):""):""
  return c.name+" · R"+c.round+" · "+clock(c.startTick)+" – "+clock(c.endTick)+" · "+c.kills.length+" 杀"+clutch
}
function inspectShot(row,origin){
  $("history-event").hidden=true
  inspectedShot=row
  $("clip-solo").disabled=!!row?.checked&&selected.length===1
  $("shot-inspector").hidden=!row
  for(const item of shotRows){
    item.line.classList.toggle("current",item===row)
    item.bar?.classList.toggle("current",item===row)
  }
  if(!row)return
  // Keep the corresponding selection in view without scrolling the whole page.
  if(origin==="timeline"){
    const list=$("clips"),item=row.line.getBoundingClientRect(),bounds=list.getBoundingClientRect()
    if(item.top<bounds.top||item.bottom>bounds.bottom)list.scrollTop+=item.top-bounds.top-(bounds.height-item.height)/2
  }else if(origin==="list"&&row.bar){
    const scroll=$("history-scroll"),bar=row.bar.getBoundingClientRect(),bounds=scroll.getBoundingClientRect()
    if(bar.left<bounds.left||bar.right>bounds.right)scroll.scrollLeft+=bar.left-bounds.left-(bounds.width-bar.width)/2
  }
  const c=row.clip
  $("shot-summary").textContent=shotTitle(c)+" · "+Number(outputSeconds(c.endTick-c.startTick).toFixed(1))+" 秒成片"
}
function renderClips(){
  const list=$("clips")
  list.replaceChildren()
  if(!shotRows.length){
    node(list,"p",chosenId?"这名玩家没有击杀镜头。":"选择录制玩家后，可按回合勾选镜头。")
    return
  }
  const coords=a=>a.map(v=>v==null?"?":Math.round(v)).join(", ")
  for(const row of shotRows){
    const c=row.clip
    const line=row.line=node(list,"div","")
    line.className="shot"
    const box=row.box=node(line,"input","")
    box.type="checkbox"
    box.setAttribute("aria-label","录制 "+shotTitle(c))
    box.onchange=()=>{inspectShot(row,"list");markClip(row,box.checked);syncClips()}
    const details=node(line,"details","")
    const summary=node(details,"summary","")
    node(summary,"b","R"+c.round)
    node(summary,"span",clock(c.startTick)+" – "+clock(c.endTick))
    node(summary,"strong",c.kills.length+" 杀")
    const opponents=c.kills.map(k=>(k.weapon||"未知武器")+(k.headshot?" · 爆头":"")+" → "+k.victim).join("　/　")
    const info=node(summary,"span",opponents)
    info.className="opponents"
    info.title=opponents
    if(c.clutch)node(summary,"em","1v"+c.clutch.opponents+(typeof c.clutch.won==="boolean"?(c.clutch.won?" 胜":" 负"):""))
    node(summary,"small",Number(outputSeconds(c.endTick-c.startTick).toFixed(1))+" 秒")
    summary.onclick=()=>inspectShot(row,"list")
    node(details,"p",c.name+" · "+c.id+" · Tick "+c.startTick+" – "+c.endTick)
    for(const k of c.kills)node(details,"p",k.tick+" · "+k.weapon+(k.headshot?" 爆头":"")+" → "+k.victim+"　["+coords(k.from)+"] → ["+coords(k.to)+"]")
    const solo=row.solo=node(line,"button","只选此镜")
    solo.className="ghost solo"
    solo.setAttribute("aria-label","只选 "+shotTitle(c))
    solo.onclick=()=>{inspectShot(row,"list");chooseClips(other=>row===other)}
  }
}
function syncClips(){
  selected=shotRows.filter(r=>r.checked).map(r=>r.clip)
  for(const row of shotRows){
    row.box.checked=row.checked
    row.solo.disabled=row.checked&&selected.length===1
    row.bar?.setAttribute("aria-pressed",String(row.checked))
  }
  $("clip-solo").disabled=inspectedShot?.checked&&selected.length===1
  const total=shotRows.length
  $("clips-summary").textContent=total?shotRows[0].clip.name+" · 已选 "+selected.length+" / "+total:""
  $("clip-tools").hidden=!total
  $("clip-all").disabled=selected.length===total
  $("clip-none").disabled=!selected.length
  $("clip-multi").disabled=!shotRows.some(r=>r.clip.kills.length>1)
  const seconds=outputSeconds(selected.reduce((n,c)=>n+c.endTick-c.startTick,0))
  $("count").textContent=!total?(chosenId?"所选玩家没有可录制的击杀镜头。":"选择玩家后查看存活、击杀、死亡和助攻。"):
    "已选 "+selected.length+" / "+total+" 个镜头 · "+(selected.length?
    selected.reduce((n,c)=>n+c.kills.length,0)+" 次击杀 · 预计成片 "+Number(seconds.toFixed(2))+" 秒 · 点击镜头条切换录制，点击击杀查看详情":
    "请勾选要录制的片段")
  $("status").textContent=""
  updateTargets()
}
function markClip(row,checked){
  row.checked=checked
  for(const kill of row.clip.kills){
    const event=sourceEvent.get(kill)
    if(checked)demo.omitted.delete(event)
    else demo.omitted.add(event)
  }
}
function chooseClips(test){
  if(busy)return
  for(const row of shotRows)markClip(row,test(row))
  syncClips()
}
$("clip-all").onclick=()=>chooseClips(()=>true)
$("clip-none").onclick=()=>chooseClips(()=>false)
$("clip-invert").onclick=()=>chooseClips(row=>!row.checked)
$("clip-multi").onclick=()=>chooseClips(row=>row.clip.kills.length>1)
$("clip-solo").onclick=()=>{if(inspectedShot)chooseClips(row=>row===inspectedShot)}
function show(){
  const previous=inspectedShot?.clip
  demo.omitted??=new WeakSet()
  shotRows=demo.clips.filter(c=>chosenId===c.id).map(clip=>({
    clip,checked:!clip.kills.some(k=>demo.omitted.has(sourceEvent.get(k)))
  }))
  renderClips()
  inspectShot(shotRows.find(row=>previous?.id===row.clip.id&&previous?.round===row.clip.round))
  syncClips()
  recordingHistory.update()
}
function display(){
  const h=demo.header,protocol=h.network_protocol
  $("version").textContent=(demo.converted?"S2DVR 转换副本　·　":"")+(h.source==="valve"?"Valve 官匹　·　":"")+"协议 "+protocol+(h.build_number?"　·　Build "+h.build_number:"")
  $("match").textContent=h.map_name+"　/　"+filename
  $("stats").textContent=(demo.limit?clock(demo.limit)+"　·　":"")+demo.players.length+" 名玩家　·　"+demo.players.reduce((n,p)=>n+p.kills,0)+" 次击杀"
  if(!demo.initialized){
    demo.initialized=true
    matchFavorites()
    learnFavoriteNames(demo.players)
    resetProfile()
    detectGame()
  }else{
    if(!demo.players.some(p=>p.id===chosenId))chosenId=null
    renderPlayers()
    show()
  }
  $("drop").hidden=true
  $("work").hidden=$("open").hidden=false
  showClipPanels(true)
}
function download(data,type,baseName=filename){
  const a=document.createElement("a")
  a.download=baseName+"."+type
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:"application/json"}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
$("save").onclick=()=>download(JSON.stringify({filename,header:demo.header,tickrate:rate(),settings,playerIds:[...new Set(selected.map(c=>c.id))],clips:selected},null,2),"plan.json")
function recording(value){
  busy=value
  for(const id of ["params","preferences","tools-controls","reset","picker","clip-picker","timeline-controls","id-editor","open","browser-open","choose"])$(id).disabled=value
  renderFavorites()
  for(const id of gameButtons)$(id).disabled=value||!!demo?.checking
  syncDepotActions()
  updateTargets()
}
function recordDemoCommand(item,profile,jobs,options,outputFolder,previewSubfolder,preview=false){
  const pov=resolvePov(options.povMode,profile)
  const hud=pov==="spectator"?"hidden":options.povHud
  const presentation=capturePresentation(options)
  return {
    action:"recordBatch",sourceKey:item.sourceKey||item.header.checksum,expectedChecksum:item.header.checksum,preview,autoVersion:options.autoVersion,gameProtocol:profile.gameProtocol,
    expectedProtocol:Number(item.header.network_protocol),outputFolder,previewSubfolder,
    steam:profile.steam===true,steamExe:profile.steam?profile.exe:undefined,
    studioStartup:{useCsdmLaunch:options.useCsdmLaunch,launchArgs:options.launchArgs,launchCfg:options.launchCfg},
    jobs:jobs.map(job=>({...job.cfg,studioDisplay:options.gameDisplay,studioPov:pov,studioPovHud:hud,
      studioNativeInfo:presentation.hudCenter==="demo",studioPresentation:presentation,
      studioNames:captureNames(item.original?.split(/[\\/]/).at(-1)||item.name,job.name,job.clips),
      ...(job.cuts?{roundCuts:job.cuts,sourceRate:Number(item.detected)||64,speed:Number(options.speed),
        studioEncoding:pov==="spectator"?job.encoding:{...job.encoding,badge:""}}:{}),
      ...(options.roundChapters?{studioRoundChapters:job.clips.map(clip=>clip.round)}:{})}))
  }
}
async function runJobs(record,preview=false){
  if(busy||importing||!selected.length)return
  const options=preview?previewSettings(settings):settings
  const pov=resolvePov(options.povMode,demo.profile)
  if(record&&!pov){$("status").textContent="此版本不支持所选 POV，已取消录制。";return}
  if(record&&(demo.checking||!demo.profile?.ready||(options.crosshairMode==="cfg"&&!options.crosshairCfg)))return
  const outputFolder=(preview&&settings.previewFolder)||settings.recordingFolder
  const list=recordTargets().map(p=>p.name+" ("+p.id+") · "+p.count+" 个镜头").join("\n")
  const captureInfo="\n"+(options.concatenateSequences?"合并为一段视频。":"每回合单独输出。")+
    (!options.hudFeed?"隐藏击杀条。":options.roundKillFeed?"原生击杀条仅显示本人击杀，"+options.feedDuration+" 秒，"+
      (options.feedRedBorder?"开启":"关闭")+"高亮。":"显示全部击杀。")
  const label={demo:"Demo 方形",pov:pov==="native"?"血量、护甲和弹药":"隐藏",off:"隐藏"}[capturePresentation(options).hudCenter]
  if(record){
    const p=demo.profile
    const note=(p.alternative?"候选版本尚未验证实际播放兼容性。\n":"")+
      (p.steam?"本次使用 Steam 库中的 CS2。\n":"")
    if(Number(options.speed)>options.framerate){$("status").textContent="请提高帧率，采集每秒至少需要一帧。";return}
    const destination=outputFolder||demo.output||"系统视频目录"
    const previewSubfolder=preview&&!settings.previewFolder
    if(!confirm(note+(preview?"录制 1080p 预览":"正式录制")+"？请保持本页打开。\nDemo "+p.demoGame+
      " → CS2 "+p.game+" · HLAE "+p.hlae+" · 插件 "+p.plugin+"\n视角 "+povNames[pov]+"\n"+options.resolution+" · "+options.framerate+
      " FPS"+(options.audioSampleRate&&options.recordAudio?" · "+options.audioSampleRate/1000+" kHz":"")+
      " · "+options.speed+"× · 状态栏 "+label+"\n输出目录 "+destination+(previewSubfolder?"\\Preview":"")+captureInfo+"\n\n"+list))return
  }
  recording(true)
  if(record){
    setWorkbenchRecording("active",preview?"正在录制预览":"正在正式录制")
    setLibraryRecording("active", (preview?"正在录制预览":"正在准备录制")+" · "+filename)
  }
  let completed=0,jobs=[]
  const folders=[]
  try{
    const path=await ensurePath()
    const sourceRate=Number(demo.detected)||64
    jobs=playerJobs(path,selected,new Set([chosenId]),options,outputFolder||demo.output,sourceRate,demo.clips,record?demo.events:null)
    if(!jobs.length)throw Error("没有匹配的录制玩家")
    if(!record){
      download(jobJson(jobs[0].cfg),jobs[0].id+".csdm.json")
      $("status").textContent="已导出 "+jobs.length+" 份玩家配置"+(jobs.some(j=>j.cuts)?"，独立运行只输出原速素材。精确切分、倍速与昵称叠加请使用工作台。":"")
      return
    }
    $("status").textContent="正在准备录制…"
    await nativeTransfer(recordDemoCommand({...demo,name:demo.name||filename},demo.profile,jobs,options,
      outputFolder,preview&&!settings.previewFolder,preview),msg=>{
      if(msg.state==="busy")throw Error(msg.message)
      if(msg.state==="progress"){
        $("status").textContent=msg.message
        setLibraryRecording("active",msg.message)
      }
      if(msg.state==="recorded"){
        completed=msg.completed
        if(msg.folder&&!folders.includes(msg.folder))folders.push(msg.folder)
      }
      if(msg.state==="done")return true
    })
    $("status").textContent="已完成 "+completed+" 名玩家的"+(preview?"预览":"正式录制")+"，输出位置 "+(folders.join(" · ")||outputFolder||demo.output||path.slice(0,-4)+"_clips")
    setWorkbenchRecording("done","录制完成")
    setLibraryRecording("done",$("status").textContent)
  }catch(e){
    $("status").textContent=(jobs[completed]?"已完成 "+completed+"/"+jobs.length+"，暂停于 "+jobs[completed].name+" · ":"")+e.message
    if(record){
      setWorkbenchRecording("error","录制中断")
      setLibraryRecording("error",$("status").textContent)
    }
  }finally{
    if(record)countFavoriteRecordings(jobs.slice(0,completed))
    recording(false)
    if(record){detectGame();recordingHistory.refresh(true);if(csdmNative&&csdmLoaded)refreshCsdm()}
  }
}
$("export").onclick=()=>runJobs(false)
$("record").onclick=()=>runJobs(true)
$("record-preview").onclick=()=>runJobs(true,true)
