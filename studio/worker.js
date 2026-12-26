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
self.onmessage=async({data:file})=>{
  try{
    await wasm_bindgen({module_or_path:"demoparser2_bg.wasm"})
    const b=new Uint8Array(await file.arrayBuffer())
    if(b.length<16 || new TextDecoder().decode(b.slice(0,7))!=="PBDEMS2")throw Error("请选择已解压的 CS2 Demo")
    const header=Object.fromEntries(wasm_bindgen.parseHeader(b))
    // A player with no kills still belongs on the roster. Use one parser pass.
    const rows=wasm_bindgen.parseEvents(b,["player_death","player_spawn","player_connect","player_disconnect",
      "round_start","round_freeze_end","round_end","round_officially_ended"],
      ["X","Y","Z","team_num"],["total_rounds_played","is_warmup_period"]).map(e=>Object.fromEntries(e)).sort((a,z)=>a.tick-z.tick)
    const roster=readRoster(rows)
    const events=rows.filter(e=>e.event_name==="player_death")
    const rounds=[]
    for(const e of rows){
      if(e.is_warmup_period)continue
      if(e.event_name==="round_start")rounds.push({start:e.tick,round:(e.total_rounds_played??rounds.length)+1})
      e.playbackRound=rounds.at(-1)?.round
      if(e.event_name==="round_officially_ended"&&rounds.length)rounds.at(-1).end=e.tick
    }
    postMessage({header,events,roster,rounds,clutches:demoClutches(rows),...demoTiming(b)})
  }catch(e){postMessage({error:String(e)})}
}
