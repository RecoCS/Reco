// Keep imported data immutable: both sides may reference this same match.
function transitionPlayerData(item,id){
  const rate=Number(item.detected)>0?Number(item.detected):64
  const roster=new Map(item.roster.map(p=>[p.id,p.name||p.id]))
  const ordered=(item.rounds||[]).filter(r=>Number.isInteger(r.start)&&r.start>=0).sort((a,b)=>a.start-b.start)
  const raw=[],add=(kind,source,other="",weapon=source.weapon)=>{
    if(Number.isInteger(source.tick)&&source.tick>=0)
      raw.push({kind,tick:source.tick,weapon,other,source})
  }
  for(const e of item.events){
    if(e.is_warmup_period)continue
    const enemy=isEnemyKill(e)
    if(e.user_steamid===id)add("death",e,e.attacker_steamid===id?"自杀":e.attacker_name||roster.get(e.attacker_steamid)||"环境")
    else if(enemy&&e.attacker_steamid===id)add("kill",e,e.user_name||roster.get(e.user_steamid))
    else if(enemy&&e.assister_steamid===id)add("assist",e,e.user_name||roster.get(e.user_steamid))
  }
  for(const e of item.shots||[]){
    if(e.id!==id)continue
    const utility=/knife|bayonet|grenade|molotov|flashbang|decoy|incendiary|inferno|incgrenade|^c4$|healthshot|taser|zeus/i.test(e.weapon)
    add(utility?"use":"shot",e)
  }
  for(const e of item.damages||[]){
    if(e.id===id)add("hit",e,roster.get(e.victim))
    if(e.victim===id)add("hurt",e,roster.get(e.id)||"环境")
  }
  for(const e of item.actions||[])if(e.id===id)add(e.kind,e)
  raw.sort((a,b)=>a.tick-b.tick)
  const lastRound=ordered.at(-1)
  const limit=Math.max(1,Number(item.limit)||0,raw.at(-1)?.tick||0,lastRound?.end||0,(lastRound?.start||0)+1)
  if(!ordered.length)ordered.push({start:0,round:1,unknown:true})
  const rounds=ordered.map((r,i)=>{
    const next=ordered[i+1]?.start??limit
    const end=r.end>r.start?Math.min(next,r.end):next
    const freezeEnd=Number.isInteger(r.freezeEnd)&&r.freezeEnd>=r.start&&r.freezeEnd<=end?r.freezeEnd:null
    return {...r,round:r.round??i+1,end,freezeEnd}
  })
  const participants=new Set((item.playerEconomies||[]).filter(e=>e.id===id).map(e=>e.round))
  const events=[],lives=[]
  let index=0
  for(const [i,r] of rounds.entries()){
    const next=rounds[i+1]?.start??limit+1
    const rows=[]
    while(index<raw.length&&raw[index].tick<next){
      const e=raw[index++]
      // The initial spawn in Valve demos can precede round_start by a tick.
      if((e.tick>=r.start&&e.tick<=r.end)||(e.kind==="spawn"&&e.tick===r.start-1))rows.push(e)
    }
    let start=null,estimated=false,weapon=""
    if(!rows.some(e=>e.kind==="spawn")&&(participants.has(r.round)||rows.some(e=>["death","kill","shot","equip","hurt"].includes(e.kind)))){
      start=r.start
      estimated=true
    }
    function close(end){
      if(start!=null&&end>=start)lives.push({round:r.round,start,end,estimated})
      start=null
    }
    for(const e of rows){
      e.round=r.round
      e.bounds=r
      if(e.kind==="spawn"){
        close(e.tick)
        start=Math.max(e.tick,r.start)
        estimated=false
        weapon=""
      }else if(e.kind==="death"||e.kind==="disconnect"){
        close(e.tick)
        weapon=""
      }else if(e.kind==="equip"){
        if(weapon&&weapon!==e.weapon){
          e.previous=weapon
          e.kind="switch"
        }
        weapon=e.weapon
      }else if(e.kind==="reload"&&!e.weapon)e.weapon=weapon
      events.push(e)
    }
    close(r.end)
  }
  const markers=events.filter(e=>["kill","death","assist"].includes(e.kind))
  const warning=item.timelineWarning||(!item.shots||!item.damages?"缺少开火或伤害数据，请更新本机助手或使用浏览器导入":"")
  return {id,name:roster.get(id),rate,limit,rounds,lives,events,markers,warning}
}
