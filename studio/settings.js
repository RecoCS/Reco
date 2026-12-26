const form=$("settings")
const keys=Object.keys(DEFAULTS)
const customRates=[
  {id:"fps",name:"framerate",values:[24,25,30,48,50,60,90,100,120,144,165,180,200,240,300,360,400,420,480,500,600,800,960,1000]},
  {id:"tickrate",name:"tickrate",values:[0,32,64,128]}
]
const cacheKey="recording.v1"
const dirtyKey="recording.unsaved"
let revision=0

for(const {id,name,values} of customRates){
  const menu=$(id),input=form.querySelector('[name="'+name+'"]')
  for(const v of values)menu.add(new Option(v ? v+(id==="fps"?" FPS":" Tick") : "自动识别",v))
  menu.add(new Option("自定义…","custom"))
  menu.oninput=menu.onchange=()=>{
    input.hidden=menu.value!=="custom"
    if(input.hidden) input.value=menu.value
    else {
      if(!input.valueAsNumber)input.value=rate()
      input.select()
    }
  }
}
const control=name=>form.querySelector('[name="'+name+'"]')
const encodingGroups=new Map()
for(const [id,profile] of Object.entries(VIDEO_PRESETS)){
  if(!encodingGroups.has(profile.group)){
    const group=document.createElement("optgroup")
    group.label=profile.group
    control("encodingPreset").append(group)
    encodingGroups.set(profile.group,group)
  }
  encodingGroups.get(profile.group).append(new Option(id+" · "+profile.label,id))
}
function fill(s){
  if(s.feedOutput==="composite"||s.feedOutput==="intermediate")
    s={feedComposite:s.feedOutput==="composite",feedKeepAlpha:s.feedOutput==="intermediate",...s}
  if(s.encodingPreset===undefined&&s.capturePreset!==undefined)
    s={...s,encodingPreset:["capturePreset","captureCrf","chroma"].every(key=>s[key]===DEFAULTS[key])?"c1":"custom"}
  if(s.crosshairCfg===undefined&&s.crosshairMode==="custom"&&
    ["crosshairSize","crosshairThickness","crosshairGap","crosshairColor","crosshairAlpha","crosshairDot","crosshairOutline"]
      .every(key=>s[key]===DEFAULTS[key]))
    s={...s,crosshairMode:"purple"}
  s={...DEFAULTS,...s}
  for(const k of keys){
    const el=control(k)
    if(el.type==="checkbox")el.checked=s[k]
    else el.value=s[k]
  }
  for(const {id,name,values} of customRates){
    const custom=!values.includes(s[name])
    $(id).value=custom?"custom":s[name]
    control(name).hidden=!custom
  }
}
function collect(){
  const s={}
  for(const k of keys){
    const el=control(k)
    if(k==="crosshairCfg"||el.readOnly)s[k]=el.value
    else if(typeof DEFAULTS[k]==="boolean")s[k]=el.checked
    else if(el.type==="number"){
      if(!el.validity.valid||!Number.isFinite(el.valueAsNumber))return null
      s[k]=el.valueAsNumber
    } else if(el.value)s[k]=el.value
    else return null
  }
  if(s.beforeSeconds+s.afterSeconds<=0)return null
  return s
}
function applySettings(next){
  const rematch=next.autoVersion!==settings.autoVersion
  settings=next
  $("version-mode-note").textContent=next.autoVersion?
    "自动匹配时优先同版离线客户端，找不到时尝试兼容候选。":"离线客户端也按 Demo 协议号严格匹配。"
  for(const name of ["showXRay","showAssists","showOnlyDeathNotices"]){
    const el=control(name)
    el.disabled=next.roundKillFeed
    el.checked=next.roundKillFeed?name==="showOnlyDeathNotices":next[name]
  }
  control("playerVoicesEnabled").disabled=!next.recordAudio
  $("feed-options").hidden=!next.roundKillFeed
  $("feed-output-note").hidden=!next.roundKillFeed||next.feedComposite||next.feedKeepAlpha
  control("concatenateSequences").disabled=next.roundKillFeed&&!next.feedComposite
  const capture=videoCapture(next)
  const preview=previewSettings(next)
  $("preview-format").textContent="预览 · "+preview.resolution.replace("x"," × ")+" · "+preview.framerate+
    " FPS"+(next.recordAudio?" · "+preview.audioSampleRate/1000+" kHz":"")+" · MP4"
  for(const name of ["previewFolder","recordingFolder"])control(name).title=next[name]
  const prores=capture.codec.startsWith("prores")
  control("finalCrf").disabled=prores||(next.roundKillFeed&&!next.feedComposite)
  control("videoFormat").disabled=prores
  for(const key of ["capturePreset","captureCrf","chroma"])control(key).disabled=next.encodingPreset!=="custom"
  const dimensions=next.resolution.split("x").map(Number)
  const outputWidth=capture.stretch?2*Math.floor(dimensions[1]*8/9):dimensions[0]
  $("encoding-note").textContent=capture.format.toUpperCase()+" · "+capture.codec+" · "+capture.pixel+
    (capture.stretch?" · 输出 "+outputWidth+" × "+dimensions[1]:"")+
    (prores?" · ProRes 使用 MOV":"")
  $("crosshair-options").hidden=next.crosshairMode!=="custom"
  $("crosshair-import").hidden=next.crosshairMode!=="cfg"
  const crosshairCount=parseCrosshairCfg(next.crosshairCfg).length
  $("crosshair-import-note").textContent=crosshairCount?"已载入 "+crosshairCount+" 项准星参数。":"请选择包含准星指令的 .cfg 文件。"
  control("showPlayerSteamId").disabled=!next.showPlayerInfo
  $("badge-options").hidden=!next.showPlayerInfo
  $("badge-preview").dataset.position=next.playerInfoPosition
  previewPlayer()
  $("warning").textContent=""
  recalculate()
  if(demo)showPaths()
  if(rematch&&demo)detectGame()
}
function notice(message,detail="",warn=false){
  $("saved").textContent=message
  $("location").textContent=detail
  $("saved").closest("details").classList.toggle("warn",warn)
}
async function fileRequest(data){
  const response=await chrome.runtime.sendMessage({type:"recording-settings",settings:data})
  if(response?.state!=="ok")throw Error(response?.message||"请重新加载扩展和本机助手")
  return response
}
async function persist(next){
  next={...next,favoriteSteamIds:[...favorites]}
  const token=++revision
  localStorage.setItem(cacheKey,JSON.stringify(next))
  localStorage.setItem(dirtyKey,"1")
  notice("正在保存…")
  try{
    const result=await fileRequest(next)
    if(token!==revision)return
    localStorage.removeItem(dirtyKey)
    notice("已自动保存到配置文件",result.path)
  }catch(error){
    if(token===revision)notice("仅保存在浏览器，文件写入失败",error.message,true)
  }
}
function changed(){
  const next=collect()
  if(!next){
    $("warning").textContent=$("before").value==="0"&&$("after").value==="0"
      ?"击杀前后时长不能同时为零。":"请检查参数范围，时间最多保留一位小数。"
    return
  }
  if(settings.roundKillFeed){
    for(const name of ["showXRay","showAssists","showOnlyDeathNotices"])next[name]=settings[name]
  }
  for(const name of ["showXRay","showOnlyDeathNotices"])if(control(name).disabled)next[name]=settings[name]
  if(keys.every(k=>next[k]===settings[k])){
    $("warning").textContent=""
    return
  }
  applySettings(next)
  persist(next)
}
form.oninput=changed
form.onchange=changed
form.onsubmit=e=>e.preventDefault()
const folderButtons=[$("pick-preview-folder"),$("pick-recording-folder")]
async function chooseRecordingFolder(preview){
  if(busy||folderButtons.some(button=>button.disabled))return
  const name=preview?"previewFolder":"recordingFolder"
  for(const button of folderButtons)button.disabled=true
  try{
    const path=await nativeTransfer({action:"pickRecordingFolder",preview,current:settings[name]},msg=>{
      if(msg.state==="recordingFolder")return msg.path
      if(msg.state==="cancel")return null
    })
    if(path&&!busy){
      control(name).value=path
      changed()
    }
  }catch(error){$("warning").textContent=error.message}
  finally{for(const button of folderButtons)button.disabled=false}
}
folderButtons[0].onclick=()=>chooseRecordingFolder(true)
folderButtons[1].onclick=()=>chooseRecordingFolder(false)
$("crosshair-file").onchange=async event=>{
  const input=event.target,file=input.files[0]
  if(!file)return
  try{
    if(!/\.cfg$/i.test(file.name)||file.size>262144)throw Error("请选择 256 KB 以内的 .cfg 文件。")
    const commands=parseCrosshairCfg(await file.text())
    if(!commands.length)throw Error("文件里没有可用的准星参数。")
    if(settings.crosshairMode!=="cfg"||busy)return
    control("crosshairCfg").value=commands.join("\n")
    changed()
    $("crosshair-import-note").textContent="已载入 "+commands.length+" 项准星参数。"
  }catch(error){
    $("crosshair-import-note").textContent=error.message
  }finally{input.value=""}
}
form.addEventListener("focusout",e=>{
  if(e.target.type==="number"&&!collect()){
    e.target.value=settings[e.target.name]
    $("warning").textContent="无效值已恢复为上次保存的参数。"
  }
})
for(const group of form.querySelectorAll(".stepper")){
  const input=group.querySelector("input")
  group.querySelectorAll("button").forEach((button,index)=>{
    button.onclick=()=>{
      const n=Number(input.value)+(index?1:-1)
      input.value=Math.max(0,Math.min(3600,Math.round(n*10)/10))
      if(!collect()){
        input.value=settings[input.name]
        $("warning").textContent="击杀前后时长不能同时为零。"
        return
      }
      changed()
    }
  })
}
$("reset").onclick=()=>{
  fill(DEFAULTS)
  applySettings({...DEFAULTS})
  persist(settings)
}
function cached(){
  try{
    return JSON.parse(localStorage.getItem(cacheKey))||DEFAULTS
  }catch{return DEFAULTS}
}
async function initSettings(){
  $("reset").disabled=true
  fill(DEFAULTS)
  recalculate()
  let result
  try{result=await fileRequest()}catch(error){
    notice("仅使用浏览器缓存，未读取配置文件",error.message,true)
  }
  const pending=localStorage.getItem(dirtyKey)==="1"
  const source=(!pending && result?.settings)||cached()
  fill(source)
  const initial=collect()||{...DEFAULTS}
  fill(initial)
  applySettings(initial)
  loadFavorites(source.favoriteSteamIds)
  $("params").disabled=$("reset").disabled=false
  if(result){
    if(pending||!result.settings)await persist(initial)
    else{
      localStorage.setItem(cacheKey,JSON.stringify({...initial,favoriteSteamIds:favorites}))
      notice("已自动保存到配置文件",result.path)
    }
  }
}
initSettings()
window.addEventListener("storage",e=>{
  if(e.key!==cacheKey || busy || !e.newValue)return
  const source=JSON.parse(e.newValue)
  fill(source)
  const next=collect()
  if(next)applySettings(next)
  if(JSON.stringify(source.favoriteSteamIds||[])!==JSON.stringify(favorites))loadFavorites(source.favoriteSteamIds)
})
