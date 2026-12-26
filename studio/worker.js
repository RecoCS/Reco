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
self.onmessage=async({data:file})=>{
  try{
    await wasm_bindgen({module_or_path:"demoparser2_bg.wasm"})
    const b=new Uint8Array(await file.arrayBuffer())
    if(b.length<16 || new TextDecoder().decode(b.slice(0,7))!=="PBDEMS2")throw Error("请选择已解压的 CS2 Demo")
    const header=Object.fromEntries(wasm_bindgen.parseHeader(b))
    // A player with no kills still belongs on the roster. Use one parser pass.
    const rows=wasm_bindgen.parseEvents(b,["player_death","player_spawn","player_connect","player_disconnect","round_start","round_officially_ended"],
      ["X","Y","Z","team_num"],["total_rounds_played","is_warmup_period"]).map(e=>Object.fromEntries(e))
    const roster=readRoster(rows)
    const events=rows.filter(e=>e.event_name==="player_death")
    const rounds=[]
    for(const e of rows){
      if(e.event_name==="round_start")rounds.push({start:e.tick})
      if(e.event_name==="round_officially_ended"&&rounds.length)rounds.at(-1).end=e.tick
    }
    postMessage({header,events,roster,rounds,...demoTiming(b)})
  }catch(e){postMessage({error:String(e)})}
}
