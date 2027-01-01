const form=$("settings")
const keys=Object.keys(DEFAULTS)
const customRates=[
  {id:"fps",name:"framerate",values:[24,25,30,48,50,60,90,100,120,144,165,180,200,240,300,360,400,420,480,500,600,800,960,1000]},
  {id:"tickrate",name:"tickrate",values:[0,32,64,128]}
]
const cacheKey="recording.v1"
const dirtyKey="recording.unsaved"
let revision=0
let nativeSettingsKeys
// Earlier native hosts reject settings containing fields they do not recognize.
const newSettingsKeys=new Set([...keys.filter(k=>/^(hud|radio)/.test(k)),"musicVolumes","grenadeTrail","feedDuration","stripPlatformTags","useCsdmLaunch","launchArgs","launchCfg","launchCfgName"])
let legacyGapSeconds=6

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
const preferences=$("preferences")
const control=name=>form.querySelector('[name="'+name+'"]')||preferences.querySelector('[name="'+name+'"]')
const preferenceKeys=keys.filter(key=>preferences.contains(control(key)))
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
const hudModes={
  hudRadar:["off","square","round"],
  hudScore:["off","numbers","avatars"],
  hudCenter:["off","pov","demo"]
}
const hudKeys=keys.filter(k=>k.startsWith("hud"))
const otherHud=hudKeys.filter(k=>k!=="hudFeed")
let savedHud
function writeHud(name,value){
  const input=control(name)
  if(!hudModes[name]){input.checked=value;return}
  input.value=Math.max(0,hudModes[name].indexOf(value))
  const label=input.title.split(" / ")[input.value]
  input.setAttribute("aria-valuenow",input.value)
  input.setAttribute("aria-valuetext",label)
  input.previousElementSibling.textContent=label
  input.dataset.mode=value
}
function readHud(name){
  const input=control(name)
  return hudModes[name]?.[input.value]??input.checked
}
// A click anywhere cycles one step. Dragging and arrow keys still select a stop directly.
for(const name of Object.keys(hudModes)){
  const slider=control(name)
  let drag,dragged=false
  const move=index=>{
    if(slider.matches(":disabled")||index===Number(slider.value))return
    slider.value=index
    slider.dispatchEvent(new Event("input",{bubbles:true}))
  }
  slider.onclick=e=>{
    if(dragged&&e.detail){dragged=false;return}
    move((Number(slider.value)+1)%3)
  }
  slider.onkeydown=e=>{
    const n=Number(slider.value)
    const index={Home:0,End:2,ArrowLeft:n-1,ArrowDown:n-1,ArrowRight:n+1,ArrowUp:n+1}[e.key]
    if(index==null)return
    e.preventDefault()
    move(Math.max(0,Math.min(2,index)))
  }
  slider.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    dragged=false
    drag={id:e.pointerId,x:e.clientX}
    slider.setPointerCapture(e.pointerId)
  }
  slider.onpointermove=e=>{
    if(drag?.id!==e.pointerId||!dragged&&Math.abs(e.clientX-drag.x)<5)return
    dragged=true
    const rect=slider.getBoundingClientRect()
    const x=(e.clientX-rect.left)/rect.width
    move(x<1/3?0:x<2/3?1:2)
  }
  slider.onlostpointercapture=slider.onpointercancel=slider.onpointerup=()=>{drag=null}
}
function hudVisible(name){
  const value=readHud(name)
  return value&&value!=="off"
}
function syncHud(target){
  const master=control("showOnlyDeathNotices")
  if(target===control("showXRay")&&!target.checked)control("grenadeTrail").value=0
  if(target===master){
    if(master.checked){
      savedHud=Object.fromEntries(otherHud.map(name=>[name,readHud(name)]))
      for(const name of otherHud)writeHud(name,hudModes[name]?"off":false)
    }else{
      for(const name of otherHud)writeHud(name,(savedHud||DEFAULTS)[name])
    }
  }else if(otherHud.includes(target.name)){
    master.checked=!otherHud.some(hudVisible)
    if(master.checked)savedHud=null
  }
  if(hudModes[target.name])writeHud(target.name,readHud(target.name))
}
// Preserve the exact gain read from CFG until that specific slider is edited.
let musicVolumes=DEFAULTS.musicVolumes
const sliders=[]
function volumeLine(row,label,key){
  row.className="volume-line"
  const title=node(row,"label",label)
  const range=node(row,"input","")
  range.type="range"
  range.id=title.htmlFor="gain-"+key
  range.min=0
  range.max=100
  range.step=1
  const output=node(row,"output","")
  output.setAttribute("for",range.id)
  const variable=()=>key==="volume"||key==="snd_musicvolume"?key:"snd_"+key+"_volume"+$("music-mode").value
  sliders.push({range,output,variable})
  // A tap on the inherited thumb may not fire input or change.
  range.onclick=()=>{
    if(musicVolumes[variable()]==null){
      musicVolumes={...musicVolumes,[variable()]:range.valueAsNumber**2/10000}
      changed()
    }
  }
  range.oninput=e=>{
    e.stopPropagation()
    if(key==="snd_musicvolume")previousMusic=undefined
    musicVolumes={...musicVolumes,[variable()]:range.valueAsNumber**2/10000}
    renderMusic()
  }
}
volumeLine($("game-volume"),"游戏总音量","volume")
volumeLine($("music-master"),"音乐总音量","snd_musicvolume")
for(const [key,name] of Object.entries(musicChannels))volumeLine(node($("music-levels"),"div",""),name,key)
function renderMusic(){
  for(const {range,output,variable} of sliders){
    const key=variable(),gain=musicVolumes[key]??(key==="volume"?1:null)
    const fallback=/menumusic|mapobjective|tensecondwarning/.test(key) ? .04 : /mvp|deathcamera|roundend/.test(key) ? .16 : key==="snd_musicvolume"?1:0
    range.value=Math.round(Math.sqrt(gain??fallback)*100)
    range.style.setProperty("--level",range.value+"%")
    output.textContent=gain==null?"游戏":range.value+"%"
    range.title=key+" · "+(gain??"沿用游戏设置")
    range.setAttribute("aria-valuetext",gain==null?"沿用游戏设置":output.textContent)
  }
  $("mute-mvp").checked=musicVolumes.snd_mute_mvp_music_live_players===1
  $("music-mute").textContent=musicVolumes.snd_musicvolume===0?"恢复音乐":"静音音乐"
  $("music-reset").disabled=!Object.keys(musicVolumes).some(k=>k!=="volume")
}
let previousMusic
$("music-mode").oninput=e=>{e.stopPropagation();renderMusic()}
$("mute-mvp").oninput=()=>{musicVolumes={...musicVolumes,snd_mute_mvp_music_live_players:Number($("mute-mvp").checked)}}
$("music-mute").onclick=()=>{
  const muted=musicVolumes.snd_musicvolume===0
  if(!muted)previousMusic=musicVolumes.snd_musicvolume??null
  musicVolumes={...musicVolumes,snd_musicvolume:muted?previousMusic??1:0}
  if(muted&&previousMusic===null)delete musicVolumes.snd_musicvolume
  changed()
}
$("music-reset").onclick=()=>{
  musicVolumes=musicVolumes.volume==null?{}:{volume:musicVolumes.volume}
  previousMusic=undefined
  changed()
}
function fill(s){
  // The old workbench always saved false because there was no merge control.
  if(s.feedDuration===undefined)s={...s,concatenateSequences:true}
  if(s.encodingPreset===undefined&&s.capturePreset!==undefined)
    s={...s,encodingPreset:["capturePreset","captureCrf","chroma"].every(key=>s[key]===DEFAULTS[key])?"c1":"custom"}
  if(s.crosshairCfg===undefined&&s.crosshairMode==="custom"&&
    ["crosshairSize","crosshairThickness","crosshairGap","crosshairColor","crosshairAlpha","crosshairDot","crosshairOutline"]
      .every(key=>s[key]===DEFAULTS[key]))
    s={...s,crosshairMode:"purple"}
  if(!s.hudCenter&&s.povHud==="hidden")s={...s,hudCenter:"off"}
  s={...DEFAULTS,...s}
  if(!s.launchArgs.trim())s={...s,launchArgs:DEFAULTS.launchArgs,useCsdmLaunch:false}
  if(s.povMode==="spectator"&&s.hudCenter==="pov")s.hudCenter="off"
  musicVolumes=s.musicVolumes||{}
  previousMusic=undefined
  renderMusic()
  const layout=capturePresentation(s)
  savedHud=s.showOnlyDeathNotices&&otherHud.some(k=>s[k]&&s[k]!=="off")?s:null
  for(const k of keys){
    const el=control(k)
    if(!el)continue
    if(hudKeys.includes(k)){writeHud(k,layout[k]);continue}
    if(el.type==="checkbox")el.checked=s[k]
    else el.value=s[k]
  }
  control("showOnlyDeathNotices").checked=!otherHud.some(hudVisible)
  control("povMode").value=s.hudCenter==="pov"?"auto":"spectator"
  control("povHud").value=s.hudCenter==="pov"&&!s.showOnlyDeathNotices?"center":"hidden"

  for(const {id,name,values} of customRates){
    const custom=!values.includes(s[name])
    $(id).value=custom?"custom":s[name]
    control(name).hidden=!custom
  }
}
function collect(){
  const s={},hiddenLayout=control("showOnlyDeathNotices").checked&&savedHud
  for(const k of keys){
    const el=control(k)
    if(k==="musicVolumes")s[k]=musicVolumes
    else if(!el)s[k]=k==="playerInfoPosition"?DEFAULTS[k]:false
    else if(["crosshairCfg","launchArgs","launchCfg","launchCfgName"].includes(k)||el.readOnly)s[k]=el.value
    else if(hiddenLayout&&otherHud.includes(k))s[k]=hiddenLayout[k]
    else if(hudModes[k])s[k]=readHud(k)
    else if(typeof DEFAULTS[k]==="boolean")s[k]=el.checked
    else if(el.type==="number"){
      if(!el.validity.valid||!Number.isFinite(el.valueAsNumber))return null
      s[k]=el.valueAsNumber
    } else if(el.value)s[k]=el.value
    else return null
  }
  if(!s.launchArgs.trim())s.launchArgs=DEFAULTS.launchArgs
  s.povMode=s.hudCenter==="pov"?"auto":"spectator"
  s.povHud=s.povMode==="spectator"||s.showOnlyDeathNotices||s.hudCenter==="off"?"hidden":"center"
  if(s.beforeSeconds+s.afterSeconds<=0)return null
  return s
}
function applySettings(next){
  const rematch=next.autoVersion!==settings.autoVersion
  settings=next
  musicVolumes=next.musicVolumes||{}
  if(typeof transitionSpecs==="function")transitionSpecs(next)
  $("version-mode-note").textContent=next.autoVersion?
    "优先使用可录制的离线客户端，也会自动匹配 Steam 当前版。":"仅匹配与 Demo 同协议的离线客户端或 Steam 当前版。"
  for(const name of ["playerVoicesEnabled","radioGrenade","radioBomb","radioWin"])control(name).disabled=!next.recordAudio
  for(const id of ["music-levels","music-mute","music-mode","gain-volume"])$(id).disabled=!next.recordAudio
  renderMusic()
  $("music-note").textContent=next.recordAudio?"音乐总音量适用于所有模式。分项按模式保存，标为「游戏」的音量沿用游戏或启动 CFG 的设置。":"游戏声音已关闭，录制不会包含音轨。"
  $("launch-cfg-apply").hidden=!next.launchCfg
  const hud=capturePresentation(next)
  for(const name of hudKeys){
    writeHud(name,hud[name])
    $(name).hidden=!hud[name]||hud[name]==="off"
    $(name).dataset.mode=hud[name]
  }
  $("hudScore").title=hud.hudScore==="avatars"?"头像与比分":"人数与比分"
  $("hudRadar").title=hud.hudRadar==="square"?"方形雷达":"圆形雷达"
  $("hudCenter").title=hud.hudCenter==="demo"?"仿POV视角 · DEMO 方形状态栏":"仿POV视角 · POV 状态栏"
  $("hud-map").setAttribute("aria-label","HUD 示意图 · "+[...$("hud-map").children].filter(el=>!el.hidden).map(el=>el.title).join("、"))
  $("hud-note").textContent=next.showOnlyDeathNotices?"其他 HUD 已隐藏。关闭总开关可还原布局。":"点击滑块循环切换三档。中场、结算和 MVP 仅在对应时刻显示。"
  $("feed-note").textContent=next.hudFeed?"游戏原生击杀条直接录入视频，换回合时清空。":"右上击杀条已在 HUD 布局中关闭。"
  control("roundKillFeed").disabled=!next.hudFeed
  $("feed-options").hidden=!next.roundKillFeed||!next.hudFeed
  const capture=videoCapture(next)
  const preview=previewSettings(next)
  $("preview-format").textContent="预览 · "+preview.resolution.replace("x"," × ")+" · "+preview.framerate+
    " FPS"+(next.recordAudio?" · "+preview.audioSampleRate/1000+" kHz":"")+" · MP4"
  for(const name of ["previewFolder","recordingFolder"])control(name).title=next[name]
  const prores=capture.codec.startsWith("prores")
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
  $("launch-cfg-clear").hidden=!next.launchCfg
  $("launch-cfg-name").textContent=next.launchCfgName||"未选择 CFG"
  $("launch-cfg-name").title=next.launchCfgName
  $("launch-cfg-pick").querySelector("span").textContent=next.launchCfg?"更换 CFG":"导入 CFG"
  $("launch-cfg-status").textContent=next.launchCfg?"录制时先执行 CFG，再应用当前参数。":"支持 .cfg 文件，最大 64 KB。"
  $("launch-cfg-status").classList.remove("warn")
  $("warning").textContent=""
  recalculate()
  if(typeof renderLibraryBatch==="function")renderLibraryBatch()
  if(demo)showPaths()
  if(rematch&&demo)detectGame()
}
function notice(message,detail="",warn=false,showInPreferences=true){
  $("saved").textContent=message
  $("location").textContent=detail
  $("saved").closest("details").classList.toggle("warn",warn)
  $("preferences-saved").textContent=showInPreferences?message+(warn&&detail?" · "+detail:""):""
}
async function fileRequest(data){
  const response=await chrome.runtime.sendMessage({type:"recording-settings",settings:data})
  if(response?.state!=="ok")throw Error(response?.message||"请重新加载扩展和本机助手")
  return response
}
async function writeSettings(next,token){
  const preferred=nativeSettingsKeys==null?next:
    Object.fromEntries(nativeSettingsKeys.map(key=>[key,key==="gapSeconds"?legacyGapSeconds:next[key]]))
  const payloads=[preferred]
  const {favoritePlayers,...withoutPlayers}=preferred
  if(Object.hasOwn(preferred,"favoritePlayers"))payloads.push(withoutPlayers)
  const fields=Object.entries(withoutPlayers)
  const legacyFields=fields.filter(([key])=>!newSettingsKeys.has(key))
  if(legacyFields.length<fields.length)payloads.push(Object.fromEntries(legacyFields))
  for(const payload of payloads){
    try{
      const result=await fileRequest(payload)
      if(token===revision)
        nativeSettingsKeys=result.favoritePlayersSupported||Object.hasOwn(payload,"favoritePlayers")?null:Object.keys(result.settings||payload)
      return result
    }catch(error){
      if(payload===payloads.at(-1)||error.message!=="录制配置格式有误"||token!==revision)
        throw error
    }
  }
}
async function persist(next){
  next={...next,favoriteSteamIds:[...favorites],favoritePlayers:favoriteDetails()}
  const token=++revision
  localStorage.setItem(cacheKey,JSON.stringify(next))
  localStorage.setItem(dirtyKey,"1")
  notice("正在保存…")
  try{
    const result=await writeSettings(next,token)
    if(token!==revision)return
    localStorage.removeItem(dirtyKey)
    notice("录制参数已保存",result.path)
  }catch(error){
    if(token===revision)notice("配置文件保存失败",error.message,true,false)
  }
}
function changed(){
  const next=collect()
  if(!next){
    $("warning").textContent=!control("feedDuration").validity.valid?"击杀显示时长应为 1 至 3600 秒的整数。":
      $("before").value==="0"&&$("after").value==="0"
      ?"击杀前后时长不能同时为零。":"请检查参数范围，时间最多保留一位小数。"
    return
  }
  if(keys.every(k=>next[k]===settings[k])){
    $("warning").textContent=""
    return
  }
  applySettings(next)
  persist(next)
}
form.oninput=e=>{syncHud(e.target);changed()}
form.onchange=changed
form.onsubmit=e=>e.preventDefault()
preferences.oninput=preferences.onchange=()=>{
  $("preferences-warning").textContent=""
  changed()
}
const folderButtons=[$("pick-preview-folder"),$("pick-recording-folder")]
async function chooseRecordingFolder(preview){
  if(busy||preferences.disabled||folderButtons.some(button=>button.disabled))return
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
  }catch(error){$("preferences-warning").textContent=error.message}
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
const launchCfgPick=$("launch-cfg-pick"),launchCfgClear=$("launch-cfg-clear"),launchCfgStatus=$("launch-cfg-status")
function applyLaunchCfg(bytes,name){
  const base=collect()
  if(!base)throw Error("请先修正无效的录制参数。")
  const {values,count}=recordingCfg(new TextDecoder().decode(bytes),base)
  const next={...base,...values,launchCfg:btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join("")),launchCfgName:name}
  fill(next)
  const valid=collect()
  if(!valid){fill(base);throw Error("CFG 中的参数超出范围。")}
  applySettings(valid)
  persist(valid)
  launchCfgStatus.textContent=count?"已同步 "+count+" 条指令。后续手动调整优先。":"未识别到对应参数，其他指令仍会在播放前执行。"
}
$("launch-cfg-apply").onclick=()=>{
  try{applyLaunchCfg(Uint8Array.from(atob(settings.launchCfg),c=>c.charCodeAt(0)),settings.launchCfgName)}
  catch(error){launchCfgStatus.textContent=error.message;launchCfgStatus.classList.add("warn")}
}
launchCfgPick.onclick=()=>$("launch-cfg-file").click()
$("launch-cfg-file").onchange=async event=>{
  const input=event.target,file=input.files[0]
  if(!file||launchCfgPick.disabled)return
  launchCfgPick.disabled=launchCfgClear.disabled=true
  launchCfgStatus.classList.remove("warn")
  launchCfgStatus.textContent="正在读取 CFG…"
  try{
    if(!/\.cfg$/i.test(file.name)||file.name.length>255||!file.size||file.size>65536)
      throw Error("请选择非空的 .cfg 文件，最大 64 KB。")
    const bytes=new Uint8Array(await file.arrayBuffer())
    if(busy){
      launchCfgStatus.textContent="录制结束后可导入 CFG。"
      return
    }
    applyLaunchCfg(bytes,file.name)
  }catch(error){
    launchCfgStatus.textContent=error.message
    launchCfgStatus.classList.add("warn")
  }finally{
    input.value=""
    launchCfgPick.disabled=launchCfgClear.disabled=false
  }
}
launchCfgClear.onclick=()=>{
  control("launchCfg").value=control("launchCfgName").value=""
  changed()
  launchCfgPick.focus()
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
  const next={...DEFAULTS}
  for(const key of preferenceKeys)next[key]=settings[key]
  fill(next)
  applySettings(next)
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
  const browserSettings=cached()
  const fileSettings=result?.settings
  if(result?.favoritePlayersSupported===true||Object.hasOwn(fileSettings||{},"favoritePlayers"))
    nativeSettingsKeys=null
  else if(fileSettings){
    nativeSettingsKeys=Object.keys(fileSettings)
    legacyGapSeconds=fileSettings.gapSeconds??6
  }
  const source=pending||!fileSettings?browserSettings:
    nativeSettingsKeys===null?fileSettings:{...browserSettings,...fileSettings}
  fill(source)
  const initial=collect()||{...DEFAULTS}
  fill(initial)
  applySettings(initial)
  loadFavorites(source.favoriteSteamIds,source.favoritePlayers??browserSettings.favoritePlayers)
  $("params").disabled=$("reset").disabled=preferences.disabled=false
  if(result||pending){
    if(pending||!result?.settings)await persist(initial)
    else{
      localStorage.setItem(cacheKey,JSON.stringify({...initial,favoriteSteamIds:favorites,favoritePlayers:favoriteDetails()}))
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
  if(JSON.stringify(source.favoriteSteamIds||[])!==JSON.stringify(favorites)||
    JSON.stringify(source.favoritePlayers||{})!==JSON.stringify(favoriteDetails()))
    loadFavorites(source.favoriteSteamIds,source.favoritePlayers)
})
