// The two sources have independent clocks. All arithmetic below uses integer
// ticks. The end of a range is the command that stops recording (exclusive).
const transitionDefaults={before:5,delay:1.5,deathOffset:0,flyOut:2.5,flyIn:2.5,lead:2,after:3}

function transitionWeapon(value){
  const key=String(value||"").toLowerCase().replace(/^weapon_/,"").replace(/_txz\d+$/,"").replace(/[^a-z0-9]/g,"")
  if(/knife|bayonet/.test(key))return "knife"
  return ({uspsilencer:"usps",glock18:"glock",dualberettas:"elite",deserteagle:"deagle",
    galilar:"galil",galilarifle:"galil",mp5sd:"mp5",m4a1silencer:"m4a1s",hkp2000:"p2000",
    incendiarygrenade:"incgrenade",zeusx27:"taser",ppbizon:"bizon",sg553:"sg556",cz75auto:"cz75a"})[key]||key
}

function transitionLife(model,event){
  return model.lives.find(l=>l.round===event.round&&l.start<=event.tick&&event.tick<=l.end)
}

function transitionEngagement(model,kill){
  const {rate,events}=model
  const life=transitionLife(model,kill)
  const weapon=transitionWeapon(kill.weapon)
  const victim=kill.source.user_steamid
  const same=e=>transitionWeapon(e.weapon)===weapon
  const rows=events.filter(e=>e.bounds===kill.bounds&&e.tick>=(life?.start??kill.bounds.start)&&e.tick<=kill.tick)
  const candidates=rows.filter(e=>e.kind==="shot"||e.kind==="use")
  const fallback=reason=>({method:"fallback",tick:kill.tick,reason,candidates})
  if(!weapon||!life)return fallback("无法确认武器或存活区间")
  const tolerance=Math.max(1,Math.round(rate*.05))
  if(["hegrenade","inferno","molotov","incgrenade"].includes(weapon)){
    const throws=candidates.filter(e=>kill.tick-e.tick<=rate*12&&
      (weapon==="hegrenade"?same(e):["molotov","incgrenade"].includes(transitionWeapon(e.weapon))))
    if(throws.length!==1)return fallback("无法唯一确定投掷记录")
    return {method:"throw",tick:throws[0].tick,candidates}
  }
  const lethal=rows.findLast(e=>e.kind==="hit"&&e.source.victim===victim&&same(e)&&kill.tick-e.tick<=tolerance)
  const last=candidates.findLast(e=>same(e)&&kill.tick-e.tick<=tolerance)
  if(!last)return fallback("击杀附近未找到对应的攻击记录")
  if(last.kind==="use")return {method:"attack",tick:last.tick,candidates}
  // Walk back through the burst, including misses. Do not cross a reload,
  // weapon switch, previous victim or a break in fire. A scoped bolt-action
  // shot starts its own burst. These thresholds are editorial heuristics.
  const gap=/^(awp|ssg08)$/.test(weapon)?0:
    /^(glock|usps|p2000|p250|deagle|revolver|elite|fiveseven|tec9|cz75a|xm1014|nova|mag7|sawedoff)$/.test(weapon) ? .65 : .4
  // The parsers send event kinds separately. A previous kill and its shot
  // can share a tick, so compare ticks rather than their array positions.
  const stop=rows.findLast(e=>e.tick<last.tick&&(
    ["reload","switch","use","spawn","disconnect","death","kill"].includes(e.kind)||
    (e.kind==="hit"&&e.source.victim!==victim)))
  let first=last,count=1
  for(let i=candidates.indexOf(last)-1;i>=0;i--){
    const e=candidates[i]
    if(e.tick<=stop?.tick||!same(e)||first.tick-e.tick>Math.round(rate*gap))break
    first=e
    count++
  }
  const hit=rows.find(e=>e.kind==="hit"&&e.source.victim===victim&&same(e)&&e.tick>=first.tick)
  return {method:"burst",tick:first.tick,lastTick:last.tick,firstHitTick:hit?.tick,hitTick:lethal?.tick,count,candidates}
}

function transitionTicks(side,seconds,reference){
  const {rate}=side.model
  const tick=side.anchor.tick
  const duration=key=>Math.round(seconds[key]*rate)
  if(reference==null){
    const leave=tick+duration(side.anchor.kind==="death"?"deathOffset":"delay")
    return {start:tick-duration("before"),leave,end:leave+duration("flyOut")}
  }
  const enter=reference-duration("lead")
  return {start:enter-duration("flyIn"),enter,end:tick+duration("after")}
}

function transitionRange(side,points,reference){
  const {item,anchor,model}=side
  const {tick,bounds}=anchor
  const outgoing=points.leave!=null
  const life=transitionLife(model,anchor)
  // DirectCapture.FirstPlaybackTick is the earliest schedulable tick.
  const min=Math.max(96,bounds.start)
  const max=Math.min(bounds.end,item.limit>0?item.limit:model.limit)
  const aliveFrom=Math.max(min,life?.start??min)
  const aliveTo=Math.min(max,life?.end??max)
  const errors=[],warnings=[]
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
  if(!life)errors.push("事件不在可用的玩家存活区间，请更换事件")
  else if(life.estimated)warnings.push("出生时间由回合起点估算")
  if(!item.detected)warnings.push("未检测到 Tick 率，按 64 Tick/s 估算")
  if(bounds.unknown)warnings.push("缺少回合信息，按录像范围校验")
  if(!item.limit)warnings.push("缺少录像总长度，按已知事件范围估算")
  if(!Object.values(points).every(Number.isSafeInteger)){
    return {errors:["请输入有效秒数或整数 Tick"],warnings}
  }
  const {start,end,leave,enter}=points
  if(tick<aliveFrom||tick>aliveTo)errors.push("事件超出可录制范围")
  if(start<min)errors.push("起点早于回合或可录制起点 "+min)
  if(end>max)errors.push("终点超出回合或 Demo 终点 "+max)
  if(start<bounds.freezeEnd)warnings.push("录制包含冻结时间，冻结结束于 "+bounds.freezeEnd)
  let fit
  if(outgoing){
    if(start<aliveFrom&&aliveFrom>min)errors.push("录制开始时尚未出生，最早 "+aliveFrom)
    if(start>tick)errors.push("录制开始晚于所选事件")
    if(start>=leave)errors.push("飞出前至少保留 1 Tick 的 POV")
    if(anchor.kind==="kill"&&leave<tick)errors.push("飞出不能早于击杀")
    if(leave>aliveTo)errors.push("飞出晚于死亡或存活终点 "+aliveTo)
    if(end<=leave)errors.push("飞出时长必须大于 0")
    if(end<=tick)errors.push("飞出结束前必须包含所选事件")
    if(life&&tick>=aliveFrom&&tick<max&&aliveTo>aliveFrom&&max>aliveFrom+1){
      const at=clamp(leave,anchor.kind==="death"?aliveFrom+1:Math.max(tick,aliveFrom+1),Math.min(max-1,aliveTo))
      fit={start:clamp(start,aliveFrom,Math.min(tick,at-1)),leave:at,end:clamp(at+(end-leave),Math.max(at,tick)+1,max)}
    }
  }else{
    if(start>=enter)errors.push("飞入时长必须大于 0")
    if(enter<aliveFrom&&aliveFrom>min)errors.push("接管 POV 时尚未出生，最早 "+aliveFrom)
    if(start<aliveFrom&&aliveFrom>min)errors.push("飞入早于本次出生 "+aliveFrom)
    const latest=reference?.tick??tick
    if(enter>latest)errors.push("接管 POV 晚于参考点 "+latest)
    if(latest<=aliveFrom)errors.push("参考点之前没有飞入空间，请更换参考点")
    if(end<=tick)errors.push("击杀后至少保留 1 Tick")
    if(end>aliveTo&&aliveTo<max)errors.push("录像结束晚于死亡或存活终点 "+aliveTo)
    if(life&&latest>aliveFrom&&latest<=tick&&tick<aliveTo){
      const at=clamp(enter,aliveFrom+1,latest)
      fit={start:clamp(at-(enter-start),aliveFrom,at-1),enter:at,end:clamp(end,tick+1,aliveTo)}
    }
  }
  return {errors,warnings,fit,life,min,max}
}

function transitionPlan(sides,a,b,engagement,reference){
  const checks=[transitionRange(sides[0],a),transitionRange(sides[1],b,reference)]
  if(reference.mode==="auto"&&engagement.method==="fallback")checks[1].warnings.push(engagement.reason+"，已按击杀计算")
  if(checks.some(c=>c.errors.length))return {checks}
  const segments=[]
  let duration=0
  function segment(source,kind,startTick,endTick){
    const seconds=(endTick-startTick)/sides[source].model.rate
    segments.push({source:source?"B":"A",kind,startTick,endTick,seconds,offsetSeconds:duration})
    duration+=seconds
  }
  segment(0,"pov",a.start,a.leave)
  segment(0,"flyOut",a.leave,a.end)
  segment(1,"flyIn",b.start,b.enter)
  segment(1,"pov",b.enter,b.end)
  function clip({item,model,anchor},points,i){
    const {start,end,round,freezeEnd}=anchor.bounds
    const source=anchor.source
    const handoff=i?points.enter:points.leave
    const life=checks[i].life
    return {
      demo:{name:item.name,sourceKey:item.sourceKey,path:item.path||null,original:item.original||null,checksum:item.header.checksum,
        map:item.header.map_name,protocol:item.header.network_protocol,tickRate:model.rate,tickCount:item.limit||null},
      player:{steamId:model.id,name:model.name},round:{number:round,start,end,freezeEnd},life,
      event:{kind:anchor.kind,tick:anchor.tick,weapon:anchor.weapon,attacker:source.attacker_steamid,victim:source.user_steamid,
        headshot:!!source.headshot},
      recording:{startTick:points.start,endTick:points.end},handoffTick:handoff,
      // At the death boundary the last available in-eye sample is one tick earlier.
      povSampleTick:!i&&handoff===life.end?handoff-1:handoff,
      warnings:checks[i].warnings
    }
  }
  const out=clip(sides[0],a,0),into=clip(sides[1],b,1)
  const {candidates,...evidence}=engagement
  const mode=out.demo.map&&into.demo.map?(out.demo.map===into.demo.map?"same_map":"cross_map"):"unknown"
  const [ra,rb]=sides.map(s=>s.model.rate)
  const seconds={before:(out.event.tick-a.start)/ra,
    [out.event.kind==="death"?"deathOffset":"delay"]:(a.leave-out.event.tick)/ra,
    flyOut:(a.end-a.leave)/ra,flyIn:(b.enter-b.start)/rb,lead:(reference.tick-b.enter)/rb,after:(b.end-into.event.tick)/rb}
  return {checks,plan:{version:1,mode,interval:"[startTick,endTick)",durationSeconds:duration,seconds,
    A:out,B:{...into,reference,automaticDetection:evidence},segments}}
}
