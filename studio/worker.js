importScripts("demoparser2.js","plan.js")

// The PBDEMS2 header points at DEM_FileInfo. Its protobuf contains playback
// time (float, field 1) and playback ticks (varint, field 2).
function demoTiming(b){
  const v=new DataView(b.buffer,b.byteOffset,b.length)
  let i=v.getUint32(8,true), end=b.length, limit=null
  function read(){
    let value=0
    for(let j=0;j<5 && i<end;j++){
      const byte=b[i++]
      value+=(byte&127)*2**(7*j)
      if(byte<128)return value
    }
    throw Error("invalid varint")
  }
  try{
    const cmd=read()
    if((cmd&~64)!==2)return {limit}
    const last=read()
    if(last>0 && last<2147483648)limit=last
    const size=read()
    if(cmd!==2 || i+size>end)return {limit}
    end=i+size
    let seconds,ticks
    while(i<end){
      const tag=read()
      if(tag===13 && i+4<=end){seconds=v.getFloat32(i,true);i+=4}
      else if(tag===16)ticks=read()
      else if((tag&7)===0)read()
      else if((tag&7)===1)i+=8
      else if((tag&7)===2){const length=read();i+=length}
      else if((tag&7)===5)i+=4
      else break
    }
    const rate=Math.round(ticks/seconds)
    if(rate>=1 && rate<=512 && Math.abs(ticks/seconds-rate)<0.1)
      return {limit:limit||ticks,detected:rate}
  }catch{/* Some recordings omit or compress the final message. */}
  return {limit}
}
// Match ReadCsdmDemoHeader for drag-and-drop files before a native copy exists.
function sourceChecksum(b){
  let i=16
  function read(){
    let n=0
    for(let shift=0;shift<=28&&i<b.length;shift+=7){
      const byte=b[i++]
      n+=(byte&127)*2**shift
      if(byte<128)return n
    }
    throw Error("Demo 文件头不完整")
  }
  try{
    if(read()!==1)return
    read()
    const length=read(),end=i+length,fields={},decoder=new TextDecoder()
    if(length>65536||end>b.length)return
    while(i<end){
      const key=read(),field=key>>3
      switch(key&7){
        case 0:fields[field]=read()|0;break
        case 1:i+=8;break
        case 2:{
          const size=read()
          fields[field]=decoder.decode(b.subarray(i,i+size))
          i+=size
          break
        }
        case 5:i+=4;break
        default:return
      }
    }
    if(i!==end||![2,3,4,5,11,12,13].every(k=>fields[k]))return
    const identity=[5,3,4,2,13,12,11].map(k=>[3,4].includes(k)?fields[k].replaceAll("\ufffd",""):fields[k]).join("")+b.length
    let crc=0xffffffffffffffffn
    for(const byte of new TextEncoder().encode(identity)){
      crc^=BigInt(byte)
      for(let bit=0;bit<8;bit++)crc=(crc>>1n)^(crc&1n?0xc96c5795d7870f42n:0n)
    }
    return BigInt.asUintN(64,~crc).toString(16)
  }catch{return undefined}
}
function demoClutches(rows){
  const rounds=new Map()
  for(const e of rows){
    if(e.is_warmup_period||!Number.isInteger(e.total_rounds_played))continue
    const number=e.event_name==="player_spawn"?e.total_rounds_played+1:
      (e.playbackRound??e.total_rounds_played+1)
    if(!rounds.has(number))rounds.set(number,{alive:new Map(),entries:new Map(),valid:true})
    const round=rounds.get(number)
    if(round.finished)continue
    const team=e.user_team_num,id=e.user_steamid
    if(e.event_name==="player_spawn"){
      if(!round.live&&(team===2||team===3)){
        if(isPlayerId(id))round.alive.set(id,team)
        else round.valid=false
      }
      continue
    }
    if(e.event_name==="round_end"){
      round.finished=true
      if(e.winner===2||e.winner==="T")round.winner=2
      if(e.winner===3||e.winner==="CT")round.winner=3
      continue
    }
    if(e.event_name==="round_freeze_end"){
      const sides=[...round.alive.values()]
      round.live=sides.includes(2)&&sides.includes(3)
    }else if(round.live&&e.event_name==="player_death"){
      if(!round.alive.delete(id))round.valid=false
    }else if(round.live&&e.event_name==="player_disconnect"){
      if(!round.alive.delete(id??e.xuid))continue
    }else continue
    if(!round.live||!round.valid)continue
    const alive={2:[],3:[]}
    for(const [player,side] of round.alive)alive[side].push(player)
    for(const side of [2,3]){
      const opponents=alive[5-side].length
      if(alive[side].length!==1||!opponents)continue
      const player=alive[side][0]
      if(!round.entries.has(player))
        round.entries.set(player,{id:player,round:number,tick:e.tick,opponents,side})
    }
  }
  return [...rounds.values()].filter(r=>r.valid&&r.live).flatMap(r=>[...r.entries.values()].map(entry=>({
    ...entry,won:r.winner==null?null:r.winner===entry.side
  })))
}
function collectTransitionEvents(rows){
  const shots=[],damages=[],actions=[]
  const types={weapon_reload:"reload",item_equip:"equip",player_spawn:"spawn",player_disconnect:"disconnect"}
  for(const e of rows){
    if(e.is_warmup_period)continue
    const tick=e.tick,id=e.user_steamid||e.xuid,round=e.playbackRound,weapon=e.weapon?.replace(/^weapon_/,"")
    if(e.event_name==="weapon_fire")shots.push({tick,id,round,weapon,x:e.user_X,y:e.user_Y,z:e.user_Z})
    if(e.event_name==="player_hurt")damages.push({tick,id:e.attacker_steamid,victim:id,round,weapon,
      damage:e.dmg_health,armor:e.dmg_armor,health:e.health,hitgroup:e.hitgroup})
    if(types[e.event_name])actions.push({tick,id,kind:types[e.event_name],weapon:e.item})
  }
  return {shots,damages,actions}
}
self.onmessage=async({data})=>{
  try{
    const timeline=data.timeline===true,file=timeline?data.file:data
    await wasm_bindgen({module_or_path:"demoparser2_bg.wasm"})
    const b=new Uint8Array(await file.arrayBuffer())
    if(b.length<16 || new TextDecoder().decode(b.slice(0,7))!=="PBDEMS2")throw Error("请选择已解压的 CS2 Demo")
    const header=Object.fromEntries(wasm_bindgen.parseHeader(b))
    // A player with no kills still belongs on the roster. Use one parser pass.
    const names=["player_death","player_spawn","player_connect","player_disconnect",
      "round_start","round_freeze_end","round_end","round_officially_ended"]
    if(timeline)names.push("weapon_fire","player_hurt","weapon_reload","item_equip")
    const rows=wasm_bindgen.parseEvents(b,names,
      ["X","Y","Z","team_num"],["total_rounds_played","is_warmup_period"]).map(e=>Object.fromEntries(e)).sort((a,z)=>a.tick-z.tick)
    const roster=readRoster(rows)
    const opening=new Map()
    for(const e of rows)if(!e.is_warmup_period&&e.event_name==="player_spawn"&&[2,3].includes(e.user_team_num)&&
      !opening.has(e.user_steamid))opening.set(e.user_steamid,e.user_team_num)
    for(const p of roster)p.side=opening.get(p.id)
    const rounds=[]
    for(const e of rows){
      if(e.is_warmup_period)continue
      if(e.event_name==="round_start")rounds.push({start:e.tick,round:(e.total_rounds_played??rounds.length)+1})
      e.playbackRound=rounds.at(-1)?.round
      if(e.event_name==="round_freeze_end"&&rounds.length)rounds.at(-1).freezeEnd=e.tick
      if(e.event_name==="round_end"&&rounds.length)rounds.at(-1).wonAt=e.tick
      if(e.event_name==="round_officially_ended"&&rounds.length)rounds.at(-1).end=e.tick
    }
    // A match can end without round_officially_ended. Ignore post-match
    // disconnect deaths and weapon events after the final round was won.
    const last=rounds.at(-1)
    if(timeline&&last?.wonAt&&!last.end)last.end=last.wonAt
    const played=timeline&&last?.end?rows.filter(e=>e.tick<=last.end):rows
    const events=played.filter(e=>e.event_name==="player_death")
    postMessage({header,sourceKey:sourceChecksum(b),events,roster,rounds,clutches:demoClutches(rows),...demoTiming(b),
      ...(timeline?collectTransitionEvents(played):{})})
  }catch(e){postMessage({error:String(e)})}
}
