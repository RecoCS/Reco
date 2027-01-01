// All clip calculations, previews and exports use the same setting names and units.
const DEFAULTS=Object.freeze({
  framerate:60, tickrate:0, resolution:"3840x2160",
  beforeSeconds:5, afterSeconds:5,
  povMode:"auto",povHud:"center",povStopAtDeath:true,
  hudRadar:"off",hudScore:"off",hudCenter:"pov",
  hudChat:false,hudFeed:true,hudWeapons:false,
  hudScoreboard:false,hudEnd:false,hudMvp:false,
  radioGrenade:true,radioBomb:true,radioWin:true,
  musicVolumes:Object.freeze({}),grenadeTrail:0,
  recordAudio:true, playerVoicesEnabled:false, showXRay:false, showAssists:true,
  showOnlyDeathNotices:false, roundKillFeed:true, concatenateSequences:true,
  showPlayerInfo:true, showPlayerSteamId:false, playerInfoPosition:"bottom-left", autoVersion:true,speed:"1",
  feedRedBorder:true, feedDuration:3000, stripPlatformTags:true,
  captureCrf:4, finalCrf:8, capturePreset:"superfast", chroma:"420",
  gameDisplay:"windowed", videoFormat:"auto", encodingPreset:"c1", previewFolder:"", recordingFolder:"",
  useCsdmLaunch:false, launchArgs:"-worldwide -insecure", launchCfg:"", launchCfgName:"",
  crosshairMode:"purple", crosshairCfg:"", crosshairSize:3.5, crosshairThickness:1, crosshairGap:-0.5,
  crosshairColor:"#00ff00", crosshairAlpha:255, crosshairDot:false, crosshairOutline:false
})
function resolvePov(mode,profile){
  if(mode==="auto"){
    const [major,minor]=String(profile?.hlae).split(".").map(Number)
    const panorama=major>2||(major===2&&minor>=194)
    return profile?.povFixed||panorama?"native":"spectator"
  }
  if(mode==="fixed"&&profile?.povFixed||mode==="mod"&&profile?.povMod||mode==="spectator")return mode
  return null
}
const povNames={native:"仿 POV · 第一人称",fixed:"固定 POV · SteamID64",mod:"增强 POV · WangChuDi",spectator:"第一人称观战"}
function recordingDestination(settings,preview){
  return {outputFolder:(preview&&settings.previewFolder)||settings.recordingFolder||"",
    previewSubfolder:preview&&!settings.previewFolder}
}
function previewSettings(settings){
  const [width,height]=settings.resolution.split("x").map(Number)
  return {...settings,resolution:width*3===height*4?"1440x1080":"1920x1080",
    framerate:Math.min(settings.framerate,30),encodingPreset:"c2",videoFormat:"mp4",
    audioSampleRate:24000,audioBitrate:96,finalCrf:18,concatenateSequences:true}
}
// Preserve profile IDs used by saved jobs. Generate native FFmpeg options
// here without loading, interpreting or embedding third-party CFG scripts.
const VIDEO_PRESETS={}
function videoPreset(group,id,label,codec,pixel,args,stretch=false){
  VIDEO_PRESETS[id]={group,label,codec,pixel,args,stretch}
}
for(const [id,label,profile,pixel,alpha,stretch] of [
  ["p0","4444",4,"yuv444p10le"],["p0a","4444 Alpha",4,"yuva444p10le",true],
  ["phq","422 HQ",3,"yuv422p10le"],["p1","422",2,"yuv422p10le"],
  ["p1s","422 · 拉伸 16:9",2,"yuv422p10le",false,true],["p2","422 LT",1,"yuv422p10le"],
  ["p2s","422 LT · 拉伸 16:9",1,"yuv422p10le",false,true],["p3","422 Proxy",0,"yuv422p10le"],
  ["p3s","422 Proxy · 拉伸 16:9",0,"yuv422p10le",false,true]
])videoPreset("ProRes",id,label,alpha?"prores_ks":"prores",pixel,"-profile:v "+profile+(alpha?" -alpha_bits 8":""),stretch)
function softwareOptions(codec,crf,qmax){
  const quality=crf?"-crf "+crf+" -qmax "+qmax:codec==="libx264"?"-qp 0":"-x265-params lossless=1"
  return "-preset "+(crf?"superfast":"ultrafast")+" "+quality+" -g 120 -keyint_min 1"
}
for(const [id,label,crf,qmax,pixel,stretch] of [
  ["c0","无损",0,0,"yuv422p10le"],["c0p","无损 · 4:4:4",0,0,"yuv444p"],
  ["c1","高画质",4,20,"yuv420p"],["c1s","高画质 · 拉伸 16:9",4,20,"yuv420p",true],
  ["c1p","高画质 · 4:4:4",4,20,"yuv444p"],["c2","中画质",12,26,"yuv420p"],
  ["c2p","中画质 · 4:4:4",12,26,"yuv444p"]
])videoPreset("H.264 · x264",id,label,"libx264",pixel,
  softwareOptions("libx264",crf,qmax),stretch)
for(const [id,label,crf,qmax,pixel,stretch] of [
  ["he0","无损",0,0,"yuv422p"],["he0p","无损 · 4:4:4",0,0,"yuv444p"],
  ["he1","高画质",8,20,"yuv422p"],["he1s","高画质 · 拉伸 16:9",8,20,"yuv422p",true],
  ["he1p","高画质 · 4:4:4",8,20,"yuv444p"],["he2","中画质",16,28,"yuv422p"],
  ["he2p","中画质 · 4:4:4",16,28,"yuv444p"]
])videoPreset("HEVC · x265",id,label,"libx265",pixel,
  softwareOptions("libx265",crf,qmax),stretch)
for(const [id,label,qp,pixel,stretch] of [
  ["n0","无损",0,"yuv420p"],["n0p","无损 · 4:4:4",0,"yuv444p"],
  ["n1","高画质",14,"yuv420p"],["n1s","高画质 · 拉伸 16:9",14,"yuv420p",true],
  ["n1p","高画质 · 4:4:4",14,"yuv444p"],["n2","中画质",20,"yuv420p"],
  ["n2p","中画质 · 4:4:4",20,"yuv444p"]
])videoPreset("HEVC · NVIDIA",id,label,"hevc_nvenc",pixel,
  "-g 120 "+(qp?"-preset medium -tune hq -rc constqp -qp "+qp:"-tune lossless"),stretch)
videoPreset("AV1 · NVIDIA","nav1","高画质","av1_nvenc","yuv420p","-g 120 -rc constqp -qp 16")
videoPreset("AV1 · NVIDIA","nav1s","高画质 · 拉伸 16:9","av1_nvenc","yuv420p","-g 120 -rc constqp -qp 16",true)
for(const [id,label,qp,stretch] of [
  ["a0","QP 0",0],["a1","高画质",12],["a1s","高画质 · 拉伸 16:9",12,true],["a2","中画质",20]
])videoPreset("HEVC · AMD",id,label,"hevc_amf","yuv420p","-usage 0 -quality 0 -rc cqp -qp_i "+qp+" -qp_p "+qp,stretch)
for(const [id,label,quality,stretch] of [
  ["i0","质量 0",0],["i1","高画质",12],["i1s","高画质 · 拉伸 16:9",12,true],["i2","中画质",20]
])videoPreset("HEVC · Intel",id,label,"hevc_qsv","nv12","-global_quality "+quality+" -preset veryfast -g 120",stretch)
function videoCapture(s){
  const profile=Object.hasOwn(VIDEO_PRESETS,s.encodingPreset)?VIDEO_PRESETS[s.encodingPreset]:null
  const pixel=profile?.pixel||"yuv"+s.chroma+"p"
  const codec=profile?.codec||"libx264"
  const prores=codec.startsWith("prores")
  const format=prores?"mov":s.videoFormat==="auto"?"mp4":s.videoFormat
  const args=(profile?.args||"-preset "+s.capturePreset+" -crf "+s.captureCrf+
    " -g 120 -keyint_min 1")+" -pix_fmt "+pixel+
    (prores?"":" -bf 0")+(profile?.stretch?" -vf scale=trunc(ih*8/9)*2:ih,setsar=1":"")
  return {codec,format,args,pixel,stretch:!!profile?.stretch}
}
// Keep capture preferences separate from the shareable transition plan.
// Ranges, actors and the two demo clocks always come from the plan.
function capturePresentation(s){
  const opts=Object.fromEntries(Object.keys(DEFAULTS).filter(k=>/^(hud|radio)/.test(k)).map(k=>[k,s[k]]))
  opts.musicVolumes=s.musicVolumes||{}
  opts.grenadeTrail=s.grenadeTrail??0
  if(s.showOnlyDeathNotices)Object.assign(opts,{hudRadar:"off",hudScore:"off",hudCenter:"off",
    hudChat:false,hudWeapons:false,hudScoreboard:false,hudEnd:false,hudMvp:false})
  if(s.povMode==="spectator"&&opts.hudCenter==="pov")opts.hudCenter="off"
  return opts
}
function transitionRecording(s,plan,items){
  if(s.crosshairMode==="cfg"&&!parseCrosshairCfg(s.crosshairCfg).length)throw Error("请先在录制配置中导入有效的准星 CFG")
  if(Number(s.speed)>s.framerate)throw Error("请提高帧率，采集每秒至少需要一帧")
  const {width,height,framerate,ffmpegSettings}=config("",[],s)
  const {stretch}=videoCapture(s)
  const labels=items.map((item,i)=>{
    const {steamId:id,name}=plan[i?"B":"A"].player
    const rename=[]
    if(s.roundKillFeed&&s.stripPlatformTags)for(const p of readRoster(item.events)){
      const clean=feedPlayerName(p.name,true)
      if(clean&&clean!==p.name)rename.push({id:p.id,name:displayName({...p,name:clean})})
    }
    return {rename,badge:s.showPlayerInfo?playerFilter({id,name},s,stretch?2*Math.floor(height*8/9):width,height):""}
  })
  return {width,height,framerate,ffmpegSettings,stretch,labels,speed:Number(s.speed),finalCrf:s.finalCrf,
    presentation:capturePresentation(s),gameDisplay:s.gameDisplay,povMode:s.povMode,povHud:s.povHud,recordAudio:s.recordAudio,
    audioSampleRate:s.audioSampleRate||0,playerVoicesEnabled:s.recordAudio&&s.playerVoicesEnabled,
    showXRay:s.showXRay,showAssists:s.showAssists,roundKillFeed:s.roundKillFeed,feedRedBorder:s.feedRedBorder,
    feedDuration:s.roundKillFeed?s.feedDuration:5,crosshair:crosshairCommands(s)}
}
function estimatedVideoRate(options){
  const {codec,stretch}=videoCapture(options)
  const [width,height]=options.resolution.split("x").map(Number)
  const pixels=(stretch?2*Math.floor(height*8/9):width)*height
  const preset=options.encodingPreset
  const proresRates={p0:330,p0a:495,phq:220,p1:147,p1s:147,p2:102,p2s:102,p3:45,p3s:45}
  const quality=codec.startsWith("prores")?proresRates[preset]:
    preset.startsWith("c2")?16:/^(?:c|he|n|a|i)0/.test(preset)?120:
      preset==="custom"?Math.max(3,60*Math.pow(2,-options.captureCrf/8)):30
  return quality*1e6*pixels/(1920*1080)*options.framerate/30+
    (options.recordAudio?(options.audioBitrate??256)*1000:0)
}
function tickRate(settings,detected){
  return settings.tickrate || detected || 64
}
function timing(settings,rate){
  const ticks=seconds=>seconds>0 ? Math.max(1,Math.round(seconds*rate)) : 0
  return {
    before:ticks(settings.beforeSeconds),
    after:ticks(settings.afterSeconds)
  }
}

// SteamID64 exceeds the exact integer range of Number. Keep it as text at
// every boundary, including JSON, the camera selection and output folders.
function isPlayerId(id){
  return typeof id==="string" && /^[1-9]\d{16}$/.test(id)
}
function readRoster(rows){
  const roster=new Map()
  function add(id,name){
    if(!isPlayerId(id))return
    if(name || !roster.has(id))roster.set(id,{id,name:name||id})
  }
  for(const e of rows){
    add(e.user_steamid,e.user_name)
    if(e.event_name==="player_connect"||e.event_name==="player_disconnect")add(e.xuid,e.name)
    add(e.attacker_steamid,e.attacker_name)
    add(e.assister_steamid,e.assister_name)
  }
  return [...roster.values()]
}
function playerStats(roster,clips){
  const stats=new Map(roster.map(p=>[p.id,{...p,kills:0,clips:0}]))
  for(const c of clips){
    const player=stats.get(c.id)
    if(!player)continue
    player.clips++
    player.kills+=c.kills.length
  }
  return [...stats.values()].sort((a,b)=>b.kills-a.kills||a.name.localeCompare(b.name))
}
function matchPlayers(ids,players){
  return new Set(players.filter(p=>p.clips && ids.includes(p.id)).map(p=>p.id))
}

// Keep the original event as a stable identity when timing changes regroup
// kills. This also distinguishes two victims killed on the same tick.
const sourceEvent=new WeakMap()
function isEnemyKill(e){
  const id=e.attacker_steamid
  return !!id && id!=="0" && id!==e.user_steamid && !e.is_warmup_period &&
    (e.attacker_team_num==null || e.attacker_team_num!==e.user_team_num)
}
function plan(events,limit,rate=64,beforeSeconds=5,afterSeconds=5,rounds=[],clutches=[],stopAtDeath=false){
  const {before,after}=timing({beforeSeconds,afterSeconds},rate)
  const result=[], last=new Map()
  const bounds=(rounds||[]).filter(r=>Number.isInteger(r.start)).sort((a,b)=>a.start-b.start)
  const duels=new Map()
  for(const clutch of clutches){
    if(!isPlayerId(clutch.id)||!Number.isInteger(clutch.opponents)||clutch.opponents<1||
      !Number.isInteger(clutch.round)||!Number.isInteger(clutch.tick))continue
    const key=clutch.id+"/"+clutch.round
    const prior=duels.get(key)
    if(!prior||clutch.tick<prior.tick)duels.set(key,clutch)
  }
  let index=-1
  for(const e of [...events].sort((a,b)=>a.tick-b.tick)){
    const id=e.attacker_steamid
    if(!isEnemyKill(e))continue
    while(index+1<bounds.length && bounds[index+1].start<=e.tick)index++
    const round=bounds[index]?.round??((e.total_rounds_played??0)+1)
    const start=bounds[index]?.start??0
    const end=Math.min(limit||Infinity,bounds[index+1]?.start??Infinity,
      bounds[index]?.end>e.tick?bounds[index].end:Infinity)
    let c=last.get(id)
    if(!c || c.round!==round || c.roundStart!==start){
      const clutch=duels.get(id+"/"+round)
      c={id,name:e.attacker_name||id,round,roundStart:start,roundBounded:index>=0,
        startTick:Math.max(start,e.tick-before),kills:[],
        ...(clutch?{clutch}:{})}
      last.set(id,c)
      result.push(c)
    }
    const xyz=prefix=>["X","Y","Z"].map(axis=>e[prefix+"_"+axis]??null)
    c.kills.push({tick:e.tick,victim:e.user_name,weapon:e.weapon,headshot:e.headshot,from:xyz("attacker"),to:xyz("user")})
    sourceEvent.set(c.kills.at(-1),e)
    c.endTick=Math.min(end,e.tick+after)
  }
  if(stopAtDeath){
    // A grenade can kill after its owner dies. Never trim a planned kill.
    const deaths=new Map()
    for(const e of events){
      if(!isPlayerId(e.user_steamid)||e.is_warmup_period||e.event_name&&e.event_name!=="player_death")continue
      if(!deaths.has(e.user_steamid))deaths.set(e.user_steamid,[])
      deaths.get(e.user_steamid).push(e.tick)
    }
    for(const c of result)for(const tick of deaths.get(c.id)||[])
      if(tick>c.kills.at(-1).tick&&tick<c.endTick)c.endTick=tick
  }
  return result.filter(c=>c.endTick>c.startTick)
}
// CS:DM passes the name to mirv_replace_name inside a quoted console command.
function displayName(c){
  return String(c.name||c.id).replace(/["\\;\x00-\x1f\x7f\u2028\u2029]/g," ").trim()||c.id
}
// The same string reaches the game console, FFmpeg and Windows' command
// processor. Keep letters and digits, render special ASCII as visible
// full-width characters, and never interpolate console or filter syntax.
function playerLabel(player,includeId){
  const text=Array.from(String(player.name||"").trim()).slice(0,32).map(ch=>{
    if(/^[\p{L}\p{M}\p{N}_.-]$/u.test(ch))return ch
    if(ch===" ")return "\u3000"
    if(/^[!-~]$/.test(ch))return String.fromCharCode(ch.charCodeAt(0)+0xfee0)
    return /^[\p{S}\p{P}]$/u.test(ch)?ch:""
  }).join("")||"Player"
  return includeId&&isPlayerId(player.id)?text+"　·　"+player.id:text
}
function playerFilter(player,s,width,height){
  const label=playerLabel(player,s.showPlayerSteamId)
  const units=Array.from(label).reduce((n,ch)=>n+(/[a-z0-9]/i.test(ch)?0.68:1),0)
  const size=Math.max(12,Math.floor(Math.min(height*.028,width*.88/units)))
  const edge=Math.round(height*.046),pad=Math.max(5,Math.round(size*.44))
  const x=s.playerInfoPosition==="bottom-right"?"w-tw-"+edge:edge
  const y=s.playerInfoPosition==="top-left"?edge:"h-th-"+edge
  return "setsar=1,drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text="+label+
    ":expansion=none:fontsize="+size+":fontcolor=white:box=1:boxcolor=0x0d141d@0.76:boxborderw="+pad+
    ":x="+x+":y="+y
}
// Older saved profiles use "purple" for the fixed green crosshair.
const CROSSHAIR_CVARS=new Set([
  ...crosshairCommands({...DEFAULTS,crosshairMode:"custom"}).map(line=>line.split(" ")[0]),
  "cl_fixedcrosshairgap","cl_crosshair_dynamic_splitdist","cl_crosshair_dynamic_maxdist_splitratio",
  "cl_crosshair_dynamic_splitalpha_innermod","cl_crosshair_dynamic_splitalpha_outermod"
])
// Store only explicit gains. An untouched channel belongs to the game or the launch CFG.
const musicChannels={
  menumusic:"主菜单",roundstart:"回合开始",roundaction:"回合行动",roundend:"回合结束",
  mvp:"MVP",mapobjective:"地图目标",tensecondwarning:"十秒倒计时",deathcamera:"死亡镜头"
}
const musicSuffixes=["","_casual","_armsrace","_deathmatch","_rush"]
const musicVars=new Set(["volume","snd_musicvolume","snd_mute_mvp_music_live_players",
  ...musicSuffixes.flatMap(s=>Object.keys(musicChannels).map(k=>"snd_"+k+"_volume"+s))])
function audioCommands(s){
  return Object.entries(s.musicVolumes||{}).filter(([key,n])=>musicVars.has(key)&&Number.isFinite(n)&&n>=0&&n<=1)
    .map(([key,n])=>key+" "+Number(n.toFixed(6)))
}
// Split only real command boundaries, never semicolons inside binds, aliases or comments.
function cfgLines(text){
  const lines=[]
  let line="",quote=false,block=false
  for(let i=0;i<text.length;i++){
    const ch=text[i],next=text[i+1]
    if(block){if(ch==="*"&&next==="/"){block=false;i++}continue}
    if(ch==="\n"||ch==="\r"||!quote&&ch===";"){
      if(line.trim())lines.push(line.trim())
      line="";quote=false
    }else if(!quote&&ch==="/"&&next==="/"){
      while(i+1<text.length&&!/[\r\n]/.test(text[i+1]))i++
    }else if(!quote&&ch==="/"&&next==="*"){
      block=true;line+=" ";i++
    }else{
      if(quote&&ch==="\\"&&next==='"'){line+=ch+next;i++;continue}
      if(ch==='"')quote=!quote
      line+=ch
    }
  }
  if(line.trim())lines.push(line.trim())
  return lines
}
function recordingCfg(text,base){
  const values={},crosshair=new Map()
  const audio={...base.musicVolumes}
  let count=0
  const read=k=>values[k]??base[k]
  const flags={spec_show_xray:"showXRay",mp_display_kill_assists:"showAssists",
    voice_modenable:"playerVoicesEnabled",tv_listen_voice_indices:"playerVoicesEnabled",
    mirv_endofmatch:"hudEnd","mirv_streams record startmoviewav":"recordAudio"}
  const panels={hudchat:"hudChat",huddeathnotice:"hudFeed",hudweaponselection:"hudWeapons",
    scoreboard:"hudScoreboard",endofmatch:"hudEnd",hudwinpanel:"hudMvp",
    hudradar:"hudRadar",hudteamcounter:"hudScore",jshudhealtharmorammomore:"hudCenter"}
  const visibleModes={hudRadar:"round",hudScore:"avatars",hudCenter:"demo"}
  for(const line of cfgLines(text)){
    const panel=line.match(/^mirv_panorama\s+panelStyle\s+panelId=(\w+)\s+opacity=([01](?:\.0+)?)$/i)
    if(panel){
      const id=panel[1].toLowerCase()
      if(!Object.hasOwn(panels,id))continue
      const key=panels[id],visible=Number(panel[2])===1
      if(visible&&key!=="hudFeed")values.showOnlyDeathNotices=false
      values[key]=visibleModes[key]?(visible?(read(key)==="off"?visibleModes[key]:read(key)):"off"):visible
      count++
      continue
    }
    const m=line.match(/^(?:"([a-z_]\w*)"|([a-z_]\w*(?:\s+record\s+(?:fps|startmoviewav)|\s+lifetime)?))\s+("[^"]*"|\S+)$/i)
    if(!m)continue
    const key=(m[1]||m[2]).toLowerCase().replace(/\s+/g," ")
    const raw=m[3].replace(/^"|"$/g,"").toLowerCase()
    if(!/^(?:true|false|[+-]?(?:\d+\.?\d*|\.\d+))$/.test(raw))continue
    const n=raw==="true"?1:raw==="false"?0:Number(raw)
    if(!Number.isFinite(n))continue
    if(musicVars.has(key)&&n>=0&&n<=1&&(key!=="snd_mute_mvp_music_live_players"||Number.isInteger(n))){
      audio[key]=n
      values.musicVolumes=audio
    }else if(CROSSHAIR_CVARS.has(key)&&Math.abs(n)<=10000){
      crosshair.set(key,n)
    }else if(Object.hasOwn(flags,key)){
      values[flags[key]]=n!==0
    }else if(key==="sv_grenade_trajectory_time_spectator"&&n>=0&&n<=8){
      values.grenadeTrail=Math.round(n*10)/10
    }else if(key==="mirv_streams record fps"&&Number.isInteger(n)&&n>0&&n<=1000){
      values.framerate=n
    }else if(key==="mirv_deathmsg lifetime"&&Number.isInteger(n)&&n>0&&n<=3600){
      values.feedDuration=n
    }else if(key==="cl_draw_only_deathnotices"){
      values.showOnlyDeathNotices=!!n
    }else if(key==="cl_drawhud"){
      values.showOnlyDeathNotices=!n
      values.hudFeed=!!n
    }else if(key==="cl_drawhud_force_deathnotices"){
      values.hudFeed=n>=0
    }else if(key==="cl_drawhud_force_radar"){
      values.hudRadar=n<0?"off":read("hudRadar")==="off"?"round":read("hudRadar")
      if(n>0)values.showOnlyDeathNotices=false
    }else if(key==="cl_radar_square_always"||key==="cl_radar_square_when_spectating"){
      if(values.hudRadar!=="off"){
        values.hudRadar=n?"square":"round"
        if(values.showOnlyDeathNotices==null)values.showOnlyDeathNotices=false
      }
    }else if(key==="cl_teamcounter_playercount_instead_of_avatars"){
      if(values.hudScore!=="off"){
        values.hudScore=n?"numbers":"avatars"
        if(values.showOnlyDeathNotices==null)values.showOnlyDeathNotices=false
      }
    }else continue
    count++
  }
  if(crosshair.size){
    values.crosshairMode=crosshair.get("crosshair")===0?"hidden":"cfg"
    values.crosshairCfg=[...crosshair].map(([key,n])=>key+" "+n.toFixed(6)).join("\n")
    for(const [key,field,min,max] of [["cl_crosshairsize","crosshairSize",0,20],["cl_crosshairthickness","crosshairThickness",0,10],
      ["cl_crosshairgap","crosshairGap",-20,20],["cl_crosshairalpha","crosshairAlpha",0,255]]){
      const n=crosshair.get(key)
      if(n>=min&&n<=max)values[field]=max===255?Math.round(n):Math.round(n*10)/10
    }
    if(crosshair.has("cl_crosshairdot"))values.crosshairDot=!!crosshair.get("cl_crosshairdot")
    if(crosshair.has("cl_crosshair_drawoutline"))values.crosshairOutline=!!crosshair.get("cl_crosshair_drawoutline")
    const rgb=["r","g","b"].map(k=>crosshair.get("cl_crosshaircolor_"+k))
    if(rgb.every(n=>Number.isInteger(n)&&n>=0&&n<=255))values.crosshairColor="#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("")
  }
  return {values,count}
}
function parseCrosshairCfg(text){
  const values=new Map()
  for(const line of cfgLines(text)){
    const match=line.trim().match(/^([a-z_][a-z_0-9]*)\s+(?:"([+-]?(?:\d+\.?\d*|\.\d+))"|([+-]?(?:\d+\.?\d*|\.\d+)))$/i)
    const key=match?.[1].toLowerCase()
    if(!CROSSHAIR_CVARS.has(key))continue
    const value=Number(match[2]??match[3])
    if(Math.abs(value)<=10000)values.set(key,key+" "+value.toFixed(6).replace(/\.?0+$/,""))
  }
  return [...values.values()]
}
function crosshairCommands(s){
  if(s.crosshairMode==="game")return []
  if(s.crosshairMode==="hidden")return ["crosshair 0"]
  if(s.crosshairMode==="cfg")return [...crosshairCommands(DEFAULTS),...parseCrosshairCfg(s.crosshairCfg)]
  if(s.crosshairMode==="purple")s=DEFAULTS
  const rgb=s.crosshairColor.slice(1).match(/../g).map(hex=>parseInt(hex,16))
  return ["crosshair 1","cl_show_observer_crosshair 0","cl_crosshairstyle 4",
    "cl_crosshairsize "+s.crosshairSize,"cl_crosshairthickness "+s.crosshairThickness,
    "cl_crosshairgap "+s.crosshairGap,"cl_crosshairgap_useweaponvalue 0",
    "cl_crosshaircolor 5",...rgb.map((value,i)=>"cl_crosshaircolor_"+"rgb"[i]+" "+value),
    "cl_crosshairusealpha 1","cl_crosshairalpha "+s.crosshairAlpha,
    "cl_crosshairdot "+Number(s.crosshairDot),"cl_crosshair_drawoutline "+Number(s.crosshairOutline),
    "cl_crosshair_outlinethickness 0.5","cl_crosshair_t 0","cl_crosshair_recoil 0",
    "cl_crosshair_sniper_width 1","cl_crosshair_friendly_warning 1",
    ...["decoy","explosive","fire","flash","smoke"].map(grenade=>"cl_grenadecrosshair_"+grenade+" 0")]
}
function feedPlayerName(name,stripPlatformTags){
  if(!stripPlatformTags||!name)return name
  const prefix=/^\s*(?:(?:\[(?:5E|B5)[\s_-]*Player\]|【(?:5E|B5)[\s_-]*Player】|(?:5E|B5)[\s_-]*Player(?=$|[\s:：|]))[\s:：|]*)+/iu
  return name.replace(prefix,"")
}
function predominantWeapon(clips){
  const weapons=new Map()
  const engineNames={M4A1SILENCER:"M4A1S",USPSILENCER:"USPS",GALILAR:"GALIL",SG556:"SG553"}
  for(const c of clips)for(const kill of c.kills){
    const key=String(kill.weapon??"").replace(/^weapon_/i,"").replace(/_(?:txz\d+|vip)$/i,"")
      .replace(/[^a-z0-9]/gi,"").toUpperCase()
    if(!key||key==="UNKNOWN")continue
    const weapon=engineNames[key]??key
    weapons.set(weapon,(weapons.get(weapon)||0)+1)
  }
  let result="Unknown",max=0
  for(const [weapon,count] of weapons){
    if(count>max){result=weapon;max=count}
  }
  return result
}
function captureNames(demo,player,clips){
  const rounds=[...new Set(clips.map(c=>c.round))].sort((a,b)=>a-b)
  const describe=items=>({kills:items.reduce((total,c)=>total+c.kills.length,0),
    opponents:items.length===1?items[0].clutch?.opponents??0:0,weapon:predominantWeapon(items)})
  return {demo,player,clips:clips.map(c=>({...describe([c]),rounds:[c.round]})),
    combined:{...describe(clips),rounds}}
}
function config(demoPath,clips,s=DEFAULTS){
  const [width,height]=s.resolution.split("x").map(Number)
  const clean=s.roundKillFeed
  const voice=s.recordAudio&&s.playerVoicesEnabled
  const crosshair=crosshairCommands(s)
  const lifetime=clean?(s.feedDuration??DEFAULTS.feedDuration):5
  if(!Number.isInteger(lifetime)||lifetime<1||lifetime>3600)throw Error("击杀显示时长应为 1 至 3600 秒的整数")
  const cfg={demoPath,recordingSystem:"HLAE",framerate:s.framerate,width,height,
    concatenateSequences:s.concatenateSequences,sequences:clips.map((c,i)=>({
      number:i+1,startTick:c.startTick,endTick:c.endTick,showXRay:s.showXRay,showAssists:s.showAssists,
      showOnlyDeathNotices:clean||s.showOnlyDeathNotices,
      playersOptions:clean?[{steamId:c.id,playerName:displayName({...c,name:feedPlayerName(c.name,s.stripPlatformTags)}),
        showKill:true,highlightKill:s.feedRedBorder,isVoiceEnabled:voice}]:[],
      cameras:[],recordAudio:s.recordAudio,playerVoicesEnabled:voice,deathNoticesDuration:lifetime,
      cfg:[...(clean?["cl_draw_only_deathnotices 1","cl_showfps 0","cl_showpos 0","r_show_build_info 0",
        "cl_trueview_show_status 0","hud_showtargetid 0","mirv_deathmsg clear",
        "mirv_deathmsg lifetime "+lifetime,"mirv_deathmsg lifetimeMod 1"]:[]),
        "fps_max 0",...audioCommands(s),"sv_grenade_trajectory_time_spectator "+(s.grenadeTrail||0),...crosshair].join("\n"),
      playerCameras:[{tick:c.startTick,playerSteamId:c.id,playerName:c.name}]
    }))}
  const capture=videoCapture(s)
  cfg.recordingOutput="video"
  cfg.encoderSoftware="FFmpeg"
  cfg.ffmpegSettings={videoContainer:capture.format,videoCodec:capture.codec,audioCodec:"aac",
    constantRateFactor:s.captureCrf,audioBitrate:s.audioBitrate??256,customLocationEnabled:false,customExecutableLocation:"",
    inputParameters:"",outputParameters:capture.args}
  return cfg
}

function playerJobs(demoPath,clips,ids,options,output,sourceRate=64,allClips=clips,events=null){
  // One CS2 process per player. Register only changed names, once per process.
  const rename=[]
  if(events&&options.roundKillFeed&&options.stripPlatformTags){
    for(const {id,name} of readRoster(events)){
      const clean=feedPlayerName(name,true)
      if(clean&&clean!==name)rename.push('mirv_replace_name byXuid add x'+id+' "'+displayName({id,name:clean})+'"')
    }
  }
  // Never bridge a deliberately skipped shot with a continuous round capture.
  const previous=new Map(),lastClip=new Map()
  for(const c of allClips){
    previous.set(c,lastClip.get(c.id))
    lastClip.set(c.id,c)
  }
  const groups=new Map()
  for(const c of clips){
    if(!isPlayerId(c.id)||!ids.has(c.id))continue
    if(!groups.has(c.id))groups.set(c.id,[])
    groups.get(c.id).push(c)
  }
  return [...groups].map(([id,items])=>{
    // CS:DM clears the HUD before every sequence. Capture once per round to
    // retain the actual game feed across gaps, then cut on the original ticks.
    const spans=[],cuts=[]
    for(const [index,c] of items.entries()){
      const prev=spans.at(-1)
      if(options.roundKillFeed&&prev&&previous.get(c)===items[index-1]&&prev.round===c.round&&prev.roundStart===c.roundStart)
        prev.endTick=Math.max(prev.endTick,c.endTick)
      else spans.push({...c})
      cuts.push({sequence:spans.length,startTick:c.startTick,endTick:c.endTick})
    }
    const cfg=config(demoPath,spans,options)
    if(rename.length)cfg.sequences[0].cfg=rename.join("\n")+"\n"+cfg.sequences[0].cfg
    cfg.outputFolderPath=(output||demoPath.slice(0,-4)+"_clips")+"\\"+id
    cfg.outputFileName=id
    const {args,pixel,stretch}=videoCapture(options)
    const width=stretch?2*Math.floor(cfg.height*8/9):cfg.width
    const encoding={captureCrf:options.captureCrf,finalCrf:options.finalCrf,preset:options.capturePreset,
      chroma:options.chroma,args,pixel,stretch,audioSampleRate:options.audioSampleRate??0,
      badge:options.showPlayerInfo?playerFilter(items[0],options,width,cfg.height):""}
    return {id,name:items[0].name,cfg,encoding,clips:items,
      cuts:events===null&&!options.showPlayerInfo&&spans.length===items.length&&Number(options.speed)===1?null:cuts}
  })
}
