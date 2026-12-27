// All clip calculations, previews and exports use the same setting names and units.
const DEFAULTS=Object.freeze({
  framerate:60, tickrate:0, resolution:"3840x2160",
  beforeSeconds:5, afterSeconds:5,
  povMode:"auto",povHud:"center",povStopAtDeath:true,
  recordAudio:true, playerVoicesEnabled:false, showXRay:false, showAssists:true,
  showOnlyDeathNotices:true, roundKillFeed:true, concatenateSequences:false,
  showPlayerInfo:true, showPlayerSteamId:false, playerInfoPosition:"bottom-left", autoVersion:true,speed:"1",
  feedRedBorder:true, feedComposite:true, feedKeepAlpha:false, stripPlatformTags:true,
  captureCrf:4, finalCrf:8, capturePreset:"superfast", chroma:"420",
  gameDisplay:"windowed", videoFormat:"auto", encodingPreset:"c1", previewFolder:"", recordingFolder:"",
  useCsdmLaunch:true, launchArgs:"", launchCfg:"", launchCfgName:"",
  crosshairMode:"purple", crosshairCfg:"", crosshairSize:3.5, crosshairThickness:1, crosshairGap:-0.5,
  crosshairColor:"#00ff00", crosshairAlpha:255, crosshairDot:false, crosshairOutline:false
})
function resolvePov(mode,profile){
  if(mode==="auto")return profile?.povFixed?"native":"spectator"
  if(mode==="fixed"&&profile?.povFixed||mode==="mod"&&profile?.povMod||mode==="spectator")return mode
  return null
}
const povNames={native:"原生第一人称观战",fixed:"固定 POV · SteamID64",mod:"增强 POV · WangChuDi",spectator:"第一人称观战"}
function previewSettings(settings){
  const [width,height]=settings.resolution.split("x").map(Number)
  return {...settings,resolution:width*3===height*4?"1440x1080":"1920x1080",
    framerate:Math.min(settings.framerate,30),encodingPreset:"c2",videoFormat:"mp4",
    audioSampleRate:24000,audioBitrate:96,finalCrf:18,concatenateSequences:true,
    feedComposite:true,feedKeepAlpha:false}
}
// Values are from Purple-CSGO/CS2-Config-Presets' ffmpeg.cfg. The capture
// pipeline supplies the output path, dimensions and frame rate separately.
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
const X264_DETAIL="ref=3:me=hex:subme=3:merange=12:aq-mode=2:aq-strength=0.9:no-fast-pskip=1"
for(const [id,label,crf,qmax,pixel,stretch] of [
  ["c0","无损",0,0,"yuv422p10le"],["c0p","无损 · 4:4:4",0,0,"yuv444p"],
  ["c1","高画质",4,20,"yuv420p"],["c1s","高画质 · 拉伸 16:9",4,20,"yuv420p",true],
  ["c1p","高画质 · 4:4:4",4,20,"yuv444p"],["c2","中画质",12,26,"yuv420p"],
  ["c2p","中画质 · 4:4:4",12,26,"yuv444p"]
])videoPreset("H.264 · x264",id,label,"libx264",pixel,
  "-g 120 -keyint_min 1 "+(crf?"-preset superfast -crf "+crf+" -qmax "+qmax+" -x264-params "+X264_DETAIL:"-preset ultrafast -qp 0"),stretch)
for(const [id,label,crf,qmax,pixel,stretch] of [
  ["he0","无损",0,0,"yuv422p"],["he0p","无损 · 4:4:4",0,0,"yuv444p"],
  ["he1","高画质",8,20,"yuv422p"],["he1s","高画质 · 拉伸 16:9",8,20,"yuv422p",true],
  ["he1p","高画质 · 4:4:4",8,20,"yuv444p"],["he2","中画质",16,28,"yuv422p"],
  ["he2p","中画质 · 4:4:4",16,28,"yuv444p"]
])videoPreset("HEVC · x265",id,label,"libx265",pixel,
  "-g 120 -keyint_min 1 -x265-params no-sao=1"+(crf?":bframes=0 -preset superfast -crf "+crf+" -qmax "+qmax:":bframes=0:lossless=1 -preset ultrafast"),stretch)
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
    " -g 120 -keyint_min 1 -x264-params "+X264_DETAIL)+" -pix_fmt "+pixel+
    (prores?"":" -bf 0")+(profile?.stretch?" -vf scale=trunc(ih*8/9)*2:ih,setsar=1":"")
  return {codec,format,args,pixel,stretch:!!profile?.stretch}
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
  const layers=options.roundKillFeed?Number(options.feedComposite||options.feedKeepAlpha)+Number(options.feedKeepAlpha):1
  return layers*quality*1e6*pixels/(1920*1080)*options.framerate/30+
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
const PURPLE_CROSSHAIR=[
  "crosshair 1","cl_show_observer_crosshair 0","cl_crosshair_drawoutline 0",
  "cl_crosshair_dynamic_maxdist_splitratio 0.3","cl_crosshair_dynamic_splitalpha_innermod 1",
  "cl_crosshair_dynamic_splitalpha_outermod 0.5","cl_crosshair_dynamic_splitdist 7",
  "cl_crosshair_friendly_warning 1","cl_crosshair_outlinethickness 0.5",
  "cl_crosshair_sniper_width 1","cl_crosshair_t 0","cl_crosshairalpha 255","cl_crosshaircolor 1",
  "cl_crosshaircolor_b 50","cl_crosshaircolor_g 250","cl_crosshaircolor_r 50","cl_crosshairdot 0",
  "cl_crosshairgap -0.5","cl_crosshairgap_useweaponvalue 0","cl_crosshairsize 3.5","cl_crosshairstyle 4",
  "cl_crosshairthickness 1","cl_crosshairusealpha 1","cl_fixedcrosshairgap 3","cl_crosshair_recoil 0",
  ...["decoy","explosive","fire","flash","smoke"].map(grenade=>"cl_grenadecrosshair_"+grenade+" 0")
]
const CROSSHAIR_CVARS=new Set(PURPLE_CROSSHAIR.map(line=>line.split(" ")[0]))
function parseCrosshairCfg(text){
  const values=new Map()
  for(const line of text.replace(/\/\*[^]*?\*\//g,"").replace(/\/\/[^\r\n]*/g,"").split(/[;\r\n]/)){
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
  if(s.crosshairMode==="purple")return PURPLE_CROSSHAIR
  if(s.crosshairMode==="cfg")return [...PURPLE_CROSSHAIR,...parseCrosshairCfg(s.crosshairCfg)]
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
function feedEvents(clip,events,{showAssists,stripPlatformTags}){
  return events.filter(e=>e.attacker_steamid===clip.id && isEnemyKill(e) &&
    (clip.roundBounded||(e.total_rounds_played??0)+1===clip.round) &&
    e.tick>=clip.roundStart && e.tick<clip.endTick)
    .sort((a,b)=>a.tick-b.tick).map(e=>({
      tick:e.tick,
      attacker:feedPlayerName(e.attacker_name||clip.name,stripPlatformTags)||"?",
      victim:feedPlayerName(e.user_name,stripPlatformTags)||"?",
      weapon:e.weapon||"?",
      assister:showAssists?feedPlayerName(e.assister_name,stripPlatformTags)||"":"",
      attackerTeam:e.attacker_team_num??0, victimTeam:e.user_team_num??0,
      headshot:!!e.headshot, smoke:!!e.thrusmoke, penetration:Number(e.penetrated)||0,
      blind:!!e.attackerblind, airborne:!!e.attackerinair, noScope:!!e.noscope,
      domination:!!e.dominated, revenge:!!e.revenge, spin:!!e.kill360
    }))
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
function config(demoPath,clips,s=DEFAULTS,sourceRate=64,rebuild=false){
  const [width,height]=s.resolution.split("x").map(Number)
  const clean=s.roundKillFeed
  const voice=s.recordAudio&&s.playerVoicesEnabled
  const crosshair=crosshairCommands(s)
  // CS:DM writes the lifetime at tick 1. Use the same upper bound for all
  // sequences, then clear at each new round rather than waiting for a timeout.
  const lifetime=clean?Math.ceil(Math.max(0,...clips.map(c=>c.endTick-c.startTick))/sourceRate)+3:5
  const cfg={demoPath,recordingSystem:"HLAE",framerate:s.framerate,width,height,
    concatenateSequences:s.concatenateSequences,sequences:clips.map((c,i)=>({
      number:i+1,startTick:c.startTick,endTick:c.endTick,showXRay:!clean&&s.showXRay,showAssists:!clean&&s.showAssists,
      showOnlyDeathNotices:clean||s.showOnlyDeathNotices,
      playersOptions:clean?[{steamId:c.id,playerName:displayName(c),showKill:!rebuild,highlightKill:!rebuild,isVoiceEnabled:voice}]:[],
      cameras:[],recordAudio:s.recordAudio,playerVoicesEnabled:voice,deathNoticesDuration:lifetime,
      cfg:[...(clean?["cl_draw_only_deathnotices 1","cl_showfps 0","cl_showpos 0","r_show_build_info 0",
        "cl_trueview_show_status 0","hud_showtargetid 0","mirv_deathmsg clear",
        "mirv_deathmsg lifetime "+(rebuild?0:lifetime),"mirv_deathmsg lifetimeMod 1"]:[]),
        "fps_max 0",...crosshair].join("\n"),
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
  const rebuild=options.roundKillFeed && events!==null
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
      if(!rebuild&&options.roundKillFeed&&prev&&previous.get(c)===items[index-1]&&prev.round===c.round&&prev.roundStart===c.roundStart)
        prev.endTick=Math.max(prev.endTick,c.endTick)
      else spans.push({...c})
      cuts.push({sequence:spans.length,startTick:c.startTick,endTick:c.endTick})
    }
    const cfg=config(demoPath,spans,options,sourceRate,rebuild)
    cfg.outputFolderPath=(output||demoPath.slice(0,-4)+"_clips")+"\\"+id
    cfg.outputFileName=id
    const feed=rebuild?{style:"purple",composite:options.feedComposite,keepAlpha:options.feedKeepAlpha,redBorder:options.feedRedBorder,
      clips:items.map(c=>feedEvents(c,events,options))}:null
    const {args,pixel,stretch}=videoCapture(options)
    const width=stretch?2*Math.floor(cfg.height*8/9):cfg.width
    const encoding={captureCrf:options.captureCrf,finalCrf:options.finalCrf,preset:options.capturePreset,
      chroma:options.chroma,args,pixel,stretch,audioSampleRate:options.audioSampleRate??0,
      badge:options.showPlayerInfo?playerFilter(items[0],options,width,cfg.height):""}
    return {id,name:items[0].name,cfg,feed,encoding,clips:items,
      cuts:events===null&&!feed&&!options.showPlayerInfo&&spans.length===items.length&&Number(options.speed)===1?null:cuts}
  })
}
