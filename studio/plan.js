// All clip calculations, previews and exports use the same setting names and units.
const DEFAULTS=Object.freeze({
  framerate:300, tickrate:0, resolution:"3840x2160",
  beforeSeconds:5, afterSeconds:5, gapSeconds:6,
  recordAudio:true, playerVoicesEnabled:false, showXRay:false, showAssists:true,
  showOnlyDeathNotices:true, roundKillFeed:true, concatenateSequences:false,
  showPlayerInfo:true, showPlayerSteamId:false, playerInfoPosition:"bottom-left", autoVersion:true,speed:"1"
})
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
function plan(events,limit,gap=6,rate=64,beforeSeconds=5,afterSeconds=5,rounds=null){
  const {before,after}=timing({beforeSeconds,afterSeconds},rate)
  const result=[], last=new Map()
  const bounds=(rounds||[]).filter(r=>Number.isInteger(r.start)).sort((a,b)=>a.start-b.start)
  let index=-1
  for(const e of [...events].sort((a,b)=>a.tick-b.tick)){
    const id=e.attacker_steamid
    if(!id || id==="0" || id===e.user_steamid || e.is_warmup_period ||
      (e.attacker_team_num!=null && e.attacker_team_num===e.user_team_num)) continue
    const round=(e.total_rounds_played??0)+1
    while(index+1<bounds.length && bounds[index+1].start<=e.tick)index++
    const start=bounds[index]?.start??0
    const end=Math.min(limit||Infinity,bounds[index+1]?.start??Infinity,
      bounds[index]?.end>e.tick?bounds[index].end:Infinity)
    let c=last.get(id)
    if(!c || c.round!==round || c.roundStart!==start || e.tick-c.kills.at(-1).tick>=gap*rate){
      c={id,name:e.attacker_name||id,round,roundStart:start,startTick:Math.max(start,e.tick-before),kills:[]}
      last.set(id,c)
      result.push(c)
    }
    const xyz=prefix=>["X","Y","Z"].map(axis=>e[prefix+"_"+axis]??null)
    c.kills.push({tick:e.tick,victim:e.user_name,weapon:e.weapon,headshot:e.headshot,from:xyz("attacker"),to:xyz("user")})
    sourceEvent.set(c.kills.at(-1),e)
    c.endTick=Math.min(end,e.tick+after)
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
function config(demoPath,clips,s=DEFAULTS,sourceRate=64){
  const [width,height]=s.resolution.split("x").map(Number)
  const clean=s.roundKillFeed
  const voice=s.recordAudio&&s.playerVoicesEnabled
  // CS:DM writes the lifetime at tick 1. Use the same upper bound for all
  // sequences, then clear at each new round rather than waiting for a timeout.
  const lifetime=clean?Math.ceil(Math.max(0,...clips.map(c=>c.endTick-c.startTick))/sourceRate)+3:5
  const cfg={demoPath,recordingSystem:"HLAE",framerate:s.framerate,width,height,
    concatenateSequences:s.concatenateSequences,sequences:clips.map((c,i)=>({
      number:i+1,startTick:c.startTick,endTick:c.endTick,showXRay:!clean&&s.showXRay,showAssists:!clean&&s.showAssists,
      showOnlyDeathNotices:clean||s.showOnlyDeathNotices,
      playersOptions:clean?[{steamId:c.id,playerName:displayName(c),showKill:true,highlightKill:true,isVoiceEnabled:voice}]:[],
      cameras:[],recordAudio:s.recordAudio,playerVoicesEnabled:voice,deathNoticesDuration:lifetime,
      ...(clean?{cfg:["cl_draw_only_deathnotices 1","cl_showfps 0","cl_showpos 0","mirv_deathmsg clear",
        "mirv_deathmsg lifetime "+lifetime,"mirv_deathmsg lifetimeMod 1"].join("\n")}:{}),
      playerCameras:[{tick:c.startTick,playerSteamId:c.id,playerName:c.name}]
    }))}
  if(clean||s.showPlayerInfo||Number(s.speed)!==1){
    const filter=s.showPlayerInfo&&clips.length?" -vf "+playerFilter(clips[0],s,width,height):""
    cfg.recordingOutput="video"
    cfg.encoderSoftware="FFmpeg"
    cfg.ffmpegSettings={videoContainer:"mp4",videoCodec:"libx264",audioCodec:"aac",
      constantRateFactor:17,audioBitrate:256,customLocationEnabled:false,customExecutableLocation:"",
      inputParameters:"",outputParameters:"-preset veryfast -crf 17"+filter}
  }
  return cfg
}

function playerJobs(demoPath,clips,ids,options,output,sourceRate=64,allClips=clips){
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
    const cfg=config(demoPath,spans,options,sourceRate)
    cfg.outputFolderPath=(output||demoPath.slice(0,-4)+"_clips")+"\\"+id
    cfg.outputFileName=id
    return {id,name:items[0].name,cfg,cuts:!options.showPlayerInfo&&spans.length===items.length&&Number(options.speed)===1?null:cuts}
  })
}
