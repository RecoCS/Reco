const libraryBatchPlayers=new Set()
const libraryBatchMetrics={
  duration:new DotNumber($("library-batch-duration"),5),
  size:new DotNumber($("library-batch-size"),5)
}
let libraryBatchPlan=null,libraryBatchRunning=false,batchPlayerPicked=false
const libraryBatchMode=$("library-batch-mode")
libraryBatchMode.checked=localStorage.getItem("reco.library.batch")==="true"

function batchPreviewOptions(){
  return {...previewSettings(settings),videoFormat:"mkv",roundChapters:true}
}
function libraryBatchInput(){
  const selected=csdmVisible.filter(entry=>csdmSelected.has(entry.checksum))
  const entries=selected.filter(entry=>entry.available&&entry.path&&(!entry.game||entry.game.toLowerCase()==="cs2"))
  const players=favorites.filter(id=>libraryBatchPlayers.has(id))
  const options=batchPreviewOptions()
  const key=JSON.stringify([entries.map(entry=>[entry.path,entry.checksum,entry.bytes,entry.modified]),players,options])
  return {entries,players,options,key,selected}
}
function renderLibraryBatch(){
  $("library-batch").hidden=!libraryBatchMode.checked
  if(!libraryBatchMode.checked)return
  const ranked=rankedFavorites()
  for(const id of libraryBatchPlayers)if(!favorites.includes(id))libraryBatchPlayers.delete(id)
  if(!batchPlayerPicked&&ranked.length&&!libraryBatchPlayers.size)libraryBatchPlayers.add(ranked[0])
  const draft=libraryBatchInput()
  const plan=libraryBatchPlan?.key===draft.key?libraryBatchPlan:null
  const buttons=$("library-batch-players")
  const current=Array.from(buttons.children,button=>button.dataset.id)
  if(current.join()!==ranked.join()){
    buttons.replaceChildren()
    for(const id of ranked){
      const button=node(buttons,"button",favoriteName(id))
      button.type="button"
      button.className="ghost"
      button.dataset.id=id
      button.onclick=()=>{
        batchPlayerPicked=true
        if(!libraryBatchPlayers.delete(id))libraryBatchPlayers.add(id)
        $("library-batch-status").textContent="玩家已更新，请重新计算预估。"
        renderLibraryBatch()
      }
    }
  }
  for(const button of buttons.children){
    const id=button.dataset.id,name=favoriteName(id)
    if(button.textContent!==name)button.textContent=name
    button.title=name===id?id:name+" · "+id
    button.setAttribute("aria-pressed",String(libraryBatchPlayers.has(button.dataset.id)))
    button.disabled=libraryBatchRunning
  }
  $("library-batch-no-players").hidden=!!favorites.length
  $("library-batch-selection").textContent="本页已选 "+draft.selected.length+" 份"+(draft.entries.length!==draft.selected.length?
    " · "+(draft.selected.length-draft.entries.length)+" 份不可录":"")
  const {framerate,audioSampleRate,recordAudio,resolution}=draft.options
  $("library-batch-format").textContent=resolution.replace("x"," × ")+" · "+framerate+" FPS"+
    (recordAudio?" · "+audioSampleRate/1000+" kHz":"")+" · MKV 回合章节"
  const ready=!!globalThis.chrome?.runtime?.connectNative&&!busy&&!importing&&!demo?.checking&&!libraryBatchRunning
  $("library-batch-estimate").disabled=!ready||!draft.entries.length||!draft.players.length
  $("library-batch-start").disabled=!ready||!plan?.groups.length
  libraryBatchMode.disabled=libraryBatchRunning
  const minutes=plan?.captureSeconds
  const [size,unit]=libraryFileSize(plan?.bytes??0)
  libraryBatchMetrics.duration.set(plan?(minutes/60).toFixed(1):"—")
  libraryBatchMetrics.size.set(plan?size:"—")
  $("library-batch-unit").textContent=unit
  if(!plan&&!libraryBatchRunning&&$("library-batch-status").dataset.planned==="true"){
    $("library-batch-status").textContent="筛选、勾选或设置已变更，请重新计算预估。"
    $("library-batch-status").dataset.planned="false"
    $("library-batch-results").hidden=true
  }
}

async function prepareLibraryDemo(entry,options,players,report){
  const received=await nativeTransfer({action:"openCsdmDemo",path:entry.path},demoReceiver(undefined,report))
  const item=await finishNativeImport(received,report)
  if(!item?.path||!item.events?.length)throw Error("没有可用的击杀数据")
  const protocol=Number(item.header.network_protocol)
  const profile=await nativeTransfer({action:"resolveVersion",protocol,autoVersion:options.autoVersion,
    ...(item.converted?{convertedPath:item.path}:{})},message=>{
    if(message.state==="profile")return message.profile
    if(message.state==="busy")throw Error(message.message)
  })
  if(!profile?.ready)throw Error(profile?.message||"缺少匹配的 CS2 或 HLAE")
  const pov=resolvePov(options.povMode,profile)
  if(!pov)throw Error("此版本不支持设置中的录制视角")
  const detected=Number(item.detected)||64
  const clips=plan(item.events,item.limit,detected,options.beforeSeconds,options.afterSeconds,item.rounds,item.clutches,
    pov!=="spectator"&&options.povStopAtDeath)
  const jobs=playerJobs(item.path,clips,new Set(players),options,options.previewFolder||options.recordingFolder||item.output,
    detected,clips,item.events)
  if(!jobs.length)throw Error("所选玩家没有可录击杀")
  const ticks=rows=>rows.reduce((total,row)=>total+row.endTick-row.startTick,0)
  const captureSeconds=jobs.reduce((total,job)=>total+ticks(job.cfg.sequences),0)/detected
  const outputSeconds=jobs.reduce((total,job)=>total+ticks(job.clips),0)/detected/Number(options.speed)
  const output=options.previewFolder||options.recordingFolder
  const command=recordDemoCommand({...item,name:entry.name,sourceKey:entry.checksum||item.sourceKey},profile,jobs,options,output,!options.previewFolder,true)
  return {name:entry.name,captureSeconds,outputSeconds,command,alternative:profile.alternative,
    targets:jobs.map(({id,name})=>({id,name})),missing:players.filter(id=>!jobs.some(job=>job.id===id))}
}

function setLibraryBatchResults(messages){
  const list=$("library-batch-results")
  list.replaceChildren()
  for(const message of messages)node(list,"li",message)
  list.hidden=!messages.length
}
async function estimateLibraryBatch(){
  const button=$("library-batch-estimate")
  if(button.disabled)return
  const {entries,players,options,key}=libraryBatchInput()
  const status=$("library-batch-status")
  if(options.crosshairMode==="cfg"&&!options.crosshairCfg){
    status.textContent="请先在录制工作台导入准星 CFG。"
    return
  }
  libraryBatchPlan=null
  libraryBatchRunning=true
  status.dataset.planned="false"
  setLibraryBatchResults([])
  recording(true)
  const groups=[],notes=[]
  try{
    for(const [index,entry] of entries.entries()){
      const report=message=>{status.textContent=(index+1)+"/"+entries.length+" · "+message}
      report("正在读取 "+entry.name)
      try{
        const group=await prepareLibraryDemo(entry,options,players,report)
        groups.push(group)
        if(group.missing.length)notes.push(entry.name+" · 无可录击杀："+group.missing.join("、"))
      }catch(error){notes.push(entry.name+" · 跳过："+error.message)}
    }
    const captureSeconds=groups.reduce((total,group)=>total+group.captureSeconds,0)
    const outputSeconds=groups.reduce((total,group)=>total+group.outputSeconds,0)
    const bytes=outputSeconds*(8e6+(options.recordAudio?options.audioBitrate*1000:0))/8
    libraryBatchPlan={key,groups,notes,captureSeconds,bytes}
    status.dataset.planned="true"
    status.textContent=groups.length?"可录 "+groups.length+"/"+entries.length+" 份 · 采集时长不含载入和编码 · 容量按约 8 Mbps 估算":
      "选中的 Demo 没有可录任务。"
    setLibraryBatchResults(notes)
  }finally{
    libraryBatchRunning=false
    recording(false)
  }
}

async function startLibraryBatch(){
  if($("library-batch-start").disabled)return
  const plan=libraryBatchPlan
  const jobs=plan.groups.reduce((total,group)=>total+group.command.jobs.length,0)
  if(!confirm("预录制 "+plan.groups.length+" 份 Demo，生成 "+jobs+" 份带回合章节的 MKV？请保持录像库页面打开。"+
    (plan.groups.some(group=>group.alternative)?"\n部分 Demo 使用待验证的候选客户端。":"")))return
  const status=$("library-batch-status")
  const messages=[...plan.notes]
  const recordedPlayers=[]
  let completed=0
  libraryBatchRunning=true
  recording(true)
  try{
    for(const [index,group] of plan.groups.entries()){
      const report=message=>{
        status.textContent=(index+1)+"/"+plan.groups.length+" · "+group.name+" · "+message
        setLibraryRecording("active",status.textContent)
      }
      report("正在准备录制")
      let recorded=0
      const folders=new Set()
      try{
        await nativeTransfer(group.command,message=>{
          if(message.state==="progress")report(message.message)
          if(message.state==="busy")throw Error(message.message)
          if(message.state==="recorded"){
            recorded=message.completed
            if(message.folder)folders.add(message.folder)
          }
          if(message.state==="done")return true
        })
      }catch(error){messages.push(group.name+" · "+error.message)}
      completed+=recorded
      recordedPlayers.push(...group.targets.slice(0,recorded))
      for(const folder of folders)messages.push(group.name+" · "+folder)
      setLibraryBatchResults(messages)
    }
    status.textContent="已录制 "+completed+"/"+jobs+" 份 MKV"
    setLibraryRecording(completed===jobs?"done":"error",status.textContent)
    libraryBatchPlan=null
    status.dataset.planned="false"
  }finally{
    libraryBatchRunning=false
    countFavoriteRecordings(recordedPlayers)
    if(completed){if(csdmNative)refreshCsdm();recordingHistory.refresh(true)}
    recording(false)
  }
}

libraryBatchMode.onchange=()=>{
  if(libraryBatchMode.checked){
    batchPlayerPicked=false
    libraryBatchPlayers.clear()
  }
  localStorage.setItem("reco.library.batch",String(libraryBatchMode.checked))
  renderLibraryBatch()
}
$("library-batch-estimate").onclick=estimateLibraryBatch
$("library-batch-start").onclick=startLibraryBatch
