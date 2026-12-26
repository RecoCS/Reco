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
  const {beforeSeconds:before,afterSeconds:after,gapSeconds:gap,framerate,resolution,tickrate}=settings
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
  $("hint").textContent=gap===0?"每次击杀单独生成镜头。":"同一玩家在同一回合内，相邻击杀间隔小于 "+gap+" 秒时合并镜头。"
  if(demo){
    demo.clips=plan(demo.events,demo.limit,gap,rate(),before,after,settings.roundKillFeed?demo.rounds:null)
    demo.players=playerStats(demo.roster,demo.clips)
    display()
  }
}
let shotRows=[]
function syncClips(){
  selected=shotRows.filter(r=>r.box.checked).map(r=>r.clip)
  const totals=new Map()
  let mixed=false
  for(const {box,bar,clip,cumulative} of shotRows){
    bar.classList.toggle("skipped",!box.checked)
    const key=[clip.id,clip.round,clip.roundStart].join("/")
    const previous=totals.get(key)||0
    const kills=box.checked?previous+clip.kills.length:0
    totals.set(key,kills)
    cumulative.textContent=settings.roundKillFeed&&previous&&kills?"　回合累计 "+kills+" 杀":""
    if(!box.checked&&clip.kills.some(k=>!demo.omitted.has(sourceEvent.get(k))))mixed=true
  }
  $("clip-note").hidden=!mixed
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
    node(summary,"b",c.kills.length+"K　")
    node(summary,"span",c.name)
    row.cumulative=node(summary,"em","")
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
  $("version").textContent=(h.source==="valve"?"Valve 官匹　·　":"")+"协议 "+protocol+(h.build_number?"　·　Build "+h.build_number:"")+"　·　"+(demo.path?"CS:DM 本机解析":"浏览器解析")
  $("match").textContent=h.map_name+"　/　"+filename
  $("stats").textContent=demo.players.length+" 名玩家　·　"+demo.players.reduce((n,p)=>n+p.kills,0)+" 次击杀"
  if(!demo.initialized){
    demo.initialized=true
    matchFavorites()
    $("game-install").hidden=$("game-details").hidden=true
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
$("save").onclick=()=>download(JSON.stringify({filename,header:demo.header,tickrate:rate(),gapSeconds:settings.gapSeconds,settings,playerIds:[...new Set(selected.map(c=>c.id))],clips:selected},null,2),"plan.json")
function recording(value){
  busy=value
  for(const id of ["params","reset","picker","clip-picker","id-editor","forget","open","browser-open"])$(id).disabled=value
  for(const id of ["game-refresh","game-select","game-install"])$(id).disabled=value||!!demo?.checking
  updateTargets()
}
async function runJobs(record){
  if(busy||importing||!selected.length||pendingIds())return
  if(record&&(demo.checking||!demo.profile?.ready))return
  const list=recordTargets().map(p=>p.name+" ("+p.id+") · "+p.count+" 个镜头").join("\n")
  const captureInfo=settings.roundKillFeed?"\n击杀提示在本回合内累计。为保留提示，同回合相邻的已选镜头会连续采集再切分，跳过镜头后重新累计。":""
  const label=settings.showPlayerInfo?(settings.showPlayerSteamId?"昵称和 SteamID64":"昵称"):"关闭"
  if(record){
    const p=demo.profile
    const note=(p.alternative?"候选版本尚未验证实际播放兼容性。\n":"")
    if(Number(settings.speed)>settings.framerate){$("status").textContent="请提高帧率，采集每秒至少需要一帧。";return}
    if(!confirm(note+"按玩家分别录制以下镜头？请保持本页打开。\nDemo "+p.demoGame+" → CS2 "+p.game+" · HLAE "+p.hlae+" · 插件 "+p.plugin+"\n"+settings.resolution+" · "+settings.framerate+" FPS · "+settings.speed+"× · 玩家信息 "+label+captureInfo+"\n\n"+list))return
  }
  recording(true)
  let completed=0,jobs=[]
  const folders=[]
  try{
    const path=await ensurePath()
    const sourceRate=Number(demo.detected)||64
    jobs=playerJobs(path,selected,chosenIds,settings,demo.output,sourceRate,demo.clips)
    if(!jobs.length)throw Error("没有匹配的录制玩家")
    if(!record){
      for(const {cfg} of jobs)if(cfg.ffmpegSettings)cfg.ffmpegSettings.outputParameters=cfg.ffmpegSettings.outputParameters.split(" -vf ")[0]
      if(jobs.length===1)download(jobJson(jobs[0].cfg),jobs[0].id+".csdm.json")
      else download(jobsZip(jobs),"csdm.zip")
      $("status").textContent="已导出 "+jobs.length+" 份玩家配置"+(jobs.some(j=>j.cuts)?"，独立运行只输出原速素材。精确切分、倍速与昵称叠加请使用工作台。":"")
      return
    }
    $("status").textContent="正在准备录制…"
    await nativeTransfer({
      action:"recordBatch",autoVersion:settings.autoVersion,gameProtocol:demo.profile.gameProtocol,
      expectedProtocol:Number(demo.header.network_protocol),
      jobs:jobs.map(job=>({...job.cfg,...(job.cuts?{roundCuts:job.cuts,sourceRate,speed:Number(settings.speed)}:{})}))
    },msg=>{
      if(msg.state==="busy")throw Error(msg.message)
      if(msg.state==="progress")$("status").textContent=msg.message
      if(msg.state==="recorded"){
        completed=msg.completed
        if(msg.folder)folders.push(msg.folder)
      }
      if(msg.state==="done")return true
    })
    $("status").textContent="已完成 "+completed+" 名玩家的录制，输出位置 "+(folders.join(" · ")||demo.output||path.slice(0,-4)+"_clips")
  }catch(e){
    $("status").textContent=(jobs[completed]?"已完成 "+completed+"/"+jobs.length+"，暂停于 "+jobs[completed].name+" · ":"")+e.message
  }finally{recording(false);if(record)detectGame()}
}
$("export").onclick=()=>runJobs(false)
$("record").onclick=()=>runJobs(true)
