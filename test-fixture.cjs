module.exports=function fixture(){
  // Generated IDs and events only. No match data from a real player.
  const roster=Array.from({length:10},(_,i)=>({id:"7656119800000001"+i,name:"Player "+i}))
  const rounds=[0,840,2300,3600,4500,4900].map((start,i)=>({start,round:i+1}))
  const events=[]
  for(const [index,ticks] of [[0,[1000,1090,1700,3000,4800]],[1,[800,1650,3800]],[2,[5000]]]){
    const p=roster[index]
    for(const tick of ticks)events.push({tick,total_rounds_played:rounds.findLast(r=>r.start<=tick).round-1,
      attacker_steamid:p.id,attacker_name:p.name,
      user_steamid:roster[9].id,user_name:roster[9].name,weapon:"ak47",headshot:tick===1000})
  }
  const clutches=[{id:roster[0].id,round:2,tick:1020,opponents:3,won:true}]
  return {header:{map_name:"test",network_protocol:14141},roster,limit:6000,events,rounds,clutches,detected:64}
}
