module.exports=function fixture(){
  // Generated IDs and events only. No match data from a real player.
  const roster=Array.from({length:10},(_,i)=>({id:"7656119800000001"+i,name:"Player "+i}))
  const events=[]
  for(const [index,ticks] of [[0,[1000,1090,1700,3000,4800]],[1,[800,1650,3800]],[2,[5000]]]){
    const p=roster[index]
    for(const tick of ticks)events.push({tick,attacker_steamid:p.id,attacker_name:p.name,
      user_steamid:roster[9].id,user_name:roster[9].name,weapon:"ak47",headshot:tick===1000})
  }
  return {header:{map_name:"test",network_protocol:14141},roster,limit:6000,events,detected:64}
}
