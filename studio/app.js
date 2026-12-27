const $=id=>document.getElementById(id)
let settings={...DEFAULTS}
let demo,filename,worker,selected=[],busy=false
const rate=()=>tickRate(settings,demo?.detected)
const clock=t=>[Math.floor(t/rate()/60),Math.floor(t/rate())%60].map(x=>String(x).padStart(2,"0")).join(":")
function node(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
function recalculate(){
  const pov=resolvePov(settings.povMode,demo?.profile)
  const active=pov==="native"||pov==="fixed"||pov==="mod"
  const native=pov==="native"
  const legacy=pov==="spectator"
  $("badge-options").hidden=!legacy||!settings.showPlayerInfo
  control("showPlayerSteamId").disabled=!legacy||!settings.showPlayerInfo
  control("showPlayerSteamId").closest("label").hidden=!legacy
  control("showPlayerInfo").disabled=!legacy&&(!native||settings.povHud==="hidden")
  $("pov-card-note").hidden=legacy
  $("pov-card-note").textContent=native?"玩家信息由 CS2 直接显示，头像、昵称和武器外观以游戏为准。":"要显示游戏原生玩家信息，请选择自动视角和底部状态。"
  const matched=demo?.profile?.ready
  $("pov-state").textContent=!matched?"等待匹配":native?"原生观战":active?(pov==="mod"?"增强 POV":"固定 POV"):pov?"观战":"不可用"
  $("pov-options").hidden=settings.povMode==="spectator"
  $("pov-note").classList.toggle("warn",!!matched&&!pov)
  $("pov-note").textContent=!matched?"匹配客户端后显示实际视角。仅用于本机 Demo 回放。":
    !pov?"此构建未检测到所选 POV。请检查配套模块或改选自动。":
    !active?(settings.povMode==="auto"?"当前构建未验证底部 HUD，将使用第一人称观战。":"使用原有的第一人称观战镜头。"):
    (native?"每个镜头开始前切到该玩家。":pov==="fixed"?"实验模式，部分 Demo 可能停留在出生点。":"跟随玩家视角，启用受击与声音反馈。")+
    (settings.povHud==="full"?"显示完整游戏 HUD。":settings.povHud==="center"?
      "保留正下方的状态栏，隐藏地图、计分板、金钱和武器栏。":"隐藏玩家状态栏，保留准星与击杀条设置。")
  for(const key of ["showOnlyDeathNotices","showXRay"]){
    control(key).disabled=active||settings.roundKillFeed
    control(key).checked=active?key==="showOnlyDeathNotices"&&settings.povHud==="hidden":
      settings.roundKillFeed?key==="showOnlyDeathNotices":settings[key]
  }
  const {beforeSeconds:before,afterSeconds:after,framerate,resolution,tickrate}=settings
  const split=before/(before+after)*100
  const span=timing(settings,rate())
  const total=span.before+span.after
  $("preview").style.setProperty("--split",split+"%")
  $("left-time").textContent=before?"−"+before+"s":"0s"
  $("right-time").textContent=after?"+"+after+"s":"0s"
  $("lead").textContent=split>23?"击杀前 "+before+" 秒":""
  $("tail").textContent=split<77?"击杀后 "+after+" 秒":""
  const speed=Number(settings.speed)
  $("speed-note").textContent=(before+after).toFixed(1)+" 秒素材 → "+((before+after)/speed).toFixed(2)+" 秒成片 · "+framerate/speed+" FPS 采集"+(speed<1?"，慢放将增加采集用时。":"。")
  $("seconds").textContent=Number(((before+after)/speed).toFixed(2))
  $("ticks").textContent=total
  $("frames").textContent=Math.round(total/rate()*framerate/speed)
  $("quality").textContent=resolution.replace("x"," × ")+"   /   "+framerate+" FPS"
  $("rate").textContent=rate()+" TICK"
  const mismatch=!!(tickrate&&demo?.detected&&tickrate!==demo.detected)
  $("rate-note").classList.toggle("warn",mismatch)
  $("rate-note").textContent=mismatch?"Demo 检测为 "+demo.detected+" Tick，手动值会影响镜头时长。":
    tickrate?"按每秒 "+tickrate+" Tick 计算镜头位置。":demo?.detected?"已从 Demo 识别到每秒 "+demo.detected+" Tick。":"自动读取 Demo，无法识别时使用 64 Tick。"
  $("hint").textContent="同一玩家同一回合的击杀合为一个镜头，时长从首杀前到末杀后。"
  if(demo){
    demo.clips=plan(demo.events,demo.limit,rate(),before,after,demo.rounds,demo.clutches,active&&settings.povStopAtDeath)
    demo.players=playerStats(demo.roster,demo.clips)
    display()
  }
}
let shotRows=[]
function syncClips(){
  selected=shotRows.filter(r=>r.box.checked).map(r=>r.clip)
  for(const {box,bar} of shotRows){
    bar.classList.toggle("skipped",!box.checked)
  }
  const total=shotRows.length
  $("clip-tools").hidden=!total
  $("clip-all").disabled=selected.length===total
  $("clip-none").disabled=!selected.length
  $("clip-multi").disabled=!shotRows.some(r=>r.clip.kills.length>1)
  const seconds=selected.reduce((n,c)=>n+c.endTick-c.startTick,0)/rate()/Number(settings.speed)
  $("count").textContent=!total?"请选择有击杀的玩家以查看镜头。":
    "已选 "+selected.length+" / "+total+" 个镜头 · "+(selected.length?
    selected.reduce((n,c)=>n+c.kills.length,0)+" 次击杀 · 预计成片 "+Number(seconds.toFixed(2))+" 秒 · 展开查看坐标":
    "请勾选要录制的片段")
  $("status").textContent=""
  updateTargets()
}
function markClip(row,checked){
  row.box.checked=checked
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
$("clip-invert").onclick=()=>chooseClips(row=>!row.box.checked)
$("clip-multi").onclick=()=>chooseClips(row=>row.clip.kills.length>1)
function show(){
  shotRows=[]
  demo.omitted??=new WeakSet()
  $("clips").replaceChildren()
  $("track").replaceChildren()
  const length=demo.limit||Math.max(1,...demo.clips.map(c=>c.endTick))
  $("duration").textContent=clock(length)
  for(const c of demo.clips){
    if(!chosenIds.has(c.id))continue
    const bar=node($("track"),"button","")
    bar.style.left=c.startTick/length*100+"%"
    bar.style.width=(c.endTick-c.startTick)/length*100+"%"
    const line=node($("clips"),"div","")
    line.className="shot"
    const box=node(line,"input","")
    box.type="checkbox"
    box.checked=!c.kills.some(k=>demo.omitted.has(sourceEvent.get(k)))
    const row={clip:c,box,bar}
    shotRows.push(row)
    box.onchange=()=>{markClip(row,box.checked);syncClips()}
    const details=node(line,"details","")
    const summary=node(details,"summary","R"+c.round+"　"+clock(c.startTick)+" – "+clock(c.endTick)+"　")
    node(summary,"b",c.kills.length+" 杀　")
    if(c.clutch){
      const label=node(summary,"em","1v"+c.clutch.opponents+(typeof c.clutch.won==="boolean"?(c.clutch.won?" 胜":" 负"):"")+"　")
      label.className="clutch-tag"
    }
    node(summary,"span",c.name)
    const title=summary.textContent
    box.setAttribute("aria-label","录制 "+title)
    const solo=node(line,"button","只选此镜")
    solo.className="plain solo"
    solo.setAttribute("aria-label","只选此镜 "+title)
    solo.onclick=()=>chooseClips(other=>other===row)
    node(summary,"small",c.kills.map(k=>(k.weapon||"未知武器")+(k.headshot?" · 爆头":"")+" → "+(k.victim||"未知玩家")).join("　/　"))
    bar.title=title
    bar.setAttribute("aria-label",bar.title)
    bar.onclick=()=>{details.open=true;line.scrollIntoView({block:"nearest"})}
    node(details,"p",c.id+"　·　Tick "+c.startTick+" – "+c.endTick)
    const coords=a=>a.map(v=>v==null?"?":Math.round(v)).join(", ")
    for(const k of c.kills)node(details,"p",k.tick+" · "+k.weapon+(k.headshot?" 爆头":"")+" → "+k.victim+"　["+coords(k.from)+"] → ["+coords(k.to)+"]")
  }
  syncClips()
}
function display(){
  const h=demo.header,protocol=h.network_protocol
  $("version").textContent=(demo.conversion?demo.conversion+"　·　":"")+(h.source==="valve"?"Valve 官匹　·　":"")+"协议 "+protocol+(h.build_number?"　·　Build "+h.build_number:"")+"　·　"+(demo.path?"CS:DM 本机解析":"浏览器解析")
  $("match").textContent=h.map_name+"　/　"+filename
  $("stats").textContent=demo.players.length+" 名玩家　·　"+demo.players.reduce((n,p)=>n+p.kills,0)+" 次击杀"
  if(!demo.initialized){
    demo.initialized=true
    matchFavorites()
    $("game-install").hidden=$("game-depot-help").hidden=$("game-hlae-manual").hidden=
      $("game-steam").hidden=$("game-details").hidden=true
    resetDepotPanel()
    $("game-folder").textContent="选择下载目录"
    $("game-folder").title=""
    $("game-pair").textContent=""
    detectGame()
  }else{
    chosenIds=matchPlayers([...chosenIds],demo.players)
    renderPlayers()
    show()
  }
  $("drop").hidden=true
  $("work").hidden=$("open").hidden=false
  document.querySelector(".editor").classList.add("loaded")
}
function download(data,type){
  const a=document.createElement("a")
  a.download=filename+"."+type
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:"application/json"}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
$("save").onclick=()=>download(JSON.stringify({filename,header:demo.header,tickrate:rate(),settings,playerIds:[...new Set(selected.map(c=>c.id))],clips:selected},null,2),"plan.json")
function recording(value){
  busy=value
  for(const id of ["params","reset","picker","clip-picker","id-editor","forget","open","browser-open"])$(id).disabled=value
  for(const id of gameButtons)$(id).disabled=value||!!demo?.checking
  syncDepotActions()
  updateTargets()
}
async function runJobs(record,preview=false){
  if(busy||importing||!selected.length||pendingIds())return
  const options=preview?previewSettings(settings):settings
  const pov=resolvePov(options.povMode,demo.profile)
  if(record&&!pov){$("status").textContent="此版本不支持所选 POV，已取消录制。";return}
  if(record&&(demo.checking||!demo.profile?.ready||(options.crosshairMode==="cfg"&&!options.crosshairCfg)||
    (options.roundKillFeed&&!options.feedComposite&&!options.feedKeepAlpha)))return
  const outputFolder=(preview&&settings.previewFolder)||settings.recordingFolder
  const list=recordTargets().map(p=>p.name+" ("+p.id+") · "+p.count+" 个镜头").join("\n")
  const feedOutput=options.feedComposite
    ?((options.concatenateSequences?"按玩家合并成片。":"按回合合成成片。")+
      (options.feedKeepAlpha?"同时保留每个镜头的透明击杀层。":""))
    :"输出每个镜头的底片与透明击杀层。"
  const captureInfo=options.roundKillFeed?"\n"+feedOutput+"击杀提示在本回合内累计。":""
  const nativeInfo=pov==="native"&&options.showPlayerInfo&&options.povHud!=="hidden"
  const label=nativeInfo?"CS2 原生面板":pov==="spectator"&&options.showPlayerInfo?
    (options.showPlayerSteamId?"昵称和 SteamID64":"昵称"):"关闭"
  if(record){
    const p=demo.profile
    const note=(p.alternative?"候选版本尚未验证实际播放兼容性。\n":"")+
      (p.steam?"本次使用 Steam 库中的 CS2。\n":"")
    if(Number(options.speed)>options.framerate){$("status").textContent="请提高帧率，采集每秒至少需要一帧。";return}
    const destination=outputFolder||demo.output||"系统视频目录"
    const previewSubfolder=preview&&!settings.previewFolder
    if(!confirm(note+(preview?"录制低分辨率预览":"正式录制")+"？请保持本页打开。\nDemo "+p.demoGame+
      " → CS2 "+p.game+" · HLAE "+p.hlae+" · 插件 "+p.plugin+"\n视角 "+povNames[pov]+"\n"+options.resolution+" · "+options.framerate+
      " FPS"+(options.audioSampleRate&&options.recordAudio?" · "+options.audioSampleRate/1000+" kHz":"")+
      " · "+options.speed+"× · 玩家信息 "+label+"\n输出目录 "+destination+(previewSubfolder?"\\Preview":"")+captureInfo+"\n\n"+list))return
  }
  recording(true)
  let completed=0,jobs=[]
  const folders=[]
  try{
    const path=await ensurePath()
    const sourceRate=Number(demo.detected)||64
    jobs=playerJobs(path,selected,chosenIds,options,outputFolder||demo.output,sourceRate,demo.clips,record?demo.events:null)
    if(!jobs.length)throw Error("没有匹配的录制玩家")
    if(!record){
      if(jobs.length===1)download(jobJson(jobs[0].cfg),jobs[0].id+".csdm.json")
      else download(jobsZip(jobs),"csdm.zip")
      $("status").textContent="已导出 "+jobs.length+" 份玩家配置"+(jobs.some(j=>j.cuts)?"，独立运行只输出原速素材。精确切分、倍速与昵称叠加请使用工作台。":"")
      return
    }
    $("status").textContent="正在准备录制…"
    await nativeTransfer({
      action:"recordBatch",autoVersion:settings.autoVersion,gameProtocol:demo.profile.gameProtocol,
      expectedProtocol:Number(demo.header.network_protocol),
      outputFolder,previewSubfolder:preview&&!settings.previewFolder,
      steam:demo.profile.steam===true,steamExe:demo.profile.steam?demo.profile.exe:undefined,
      jobs:jobs.map(job=>({...job.cfg,studioDisplay:options.gameDisplay,studioPov:pov,studioPovHud:options.povHud,
        studioNativeInfo:nativeInfo,
        studioNames:captureNames(demo.original?.split(/[\\/]/).at(-1)||demo.name||filename,job.name,job.clips),
        ...(job.cuts?{roundCuts:job.cuts,sourceRate,speed:Number(options.speed),
        studioEncoding:pov==="spectator"?job.encoding:{...job.encoding,badge:""},...(job.feed?{studioFeed:job.feed}:{})}:{})}))
    },msg=>{
      if(msg.state==="busy")throw Error(msg.message)
      if(msg.state==="progress")$("status").textContent=msg.message
      if(msg.state==="recorded"){
        completed=msg.completed
        if(msg.folder&&!folders.includes(msg.folder))folders.push(msg.folder)
      }
      if(msg.state==="done")return true
    })
    $("status").textContent="已完成 "+completed+" 名玩家的"+(preview?"预览":"正式录制")+"，输出位置 "+(folders.join(" · ")||outputFolder||demo.output||path.slice(0,-4)+"_clips")
  }catch(e){
    $("status").textContent=(jobs[completed]?"已完成 "+completed+"/"+jobs.length+"，暂停于 "+jobs[completed].name+" · ":"")+e.message
  }finally{recording(false);if(record)detectGame()}
}
$("export").onclick=()=>runJobs(false)
$("record").onclick=()=>runJobs(true)
$("record-preview").onclick=()=>runJobs(true,true)
