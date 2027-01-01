const assert=require("node:assert/strict")
const fs=require("node:fs"),vm=require("node:vm")
global.self=global
function run(file){vm.runInThisContext(fs.readFileSync("studio/"+file,"utf8"))}
global.importScripts=(...names)=>names.forEach(run)
global.fetch=async file=>new Response(fs.readFileSync("studio/"+file),{headers:{"Content-Type":"application/wasm"}})
run("worker.js")
run("transition-events.js")
run("transition-plan.js")

const folders={previewFolder:"E:/Preview Export",recordingFolder:"D:/Formal Export"}
assert.deepEqual(recordingDestination(folders,true),{outputFolder:folders.previewFolder,previewSubfolder:false})
assert.deepEqual(recordingDestination(folders,false),{outputFolder:folders.recordingFolder,previewSubfolder:false})
assert.deepEqual(recordingDestination({...folders,previewFolder:""},true),{outputFolder:folders.recordingFolder,previewSubfolder:true})
assert.deepEqual(recordingDestination(DEFAULTS,true),{outputFolder:"",previewSubfolder:true})

const {roster}=require("./test-fixture.cjs")()
const [id,victim,other]=roster.map(p=>p.id)
const demoData={
  roster,limit:2200,detected:128,
  rounds:[{start:66,freezeEnd:100,end:1000,round:1},{start:1000,freezeEnd:1200,round:2}],
  events:[
    {tick:128,attacker_steamid:id,user_steamid:victim,is_warmup_period:true},
    {tick:250,attacker_steamid:id,user_steamid:victim,weapon:"AK-47"},
    {tick:250,attacker_steamid:id,user_steamid:other,weapon:"AK-47"},
    {tick:600,attacker_steamid:victim,user_steamid:id},
    {tick:1400,attacker_steamid:other,user_steamid:victim,assister_steamid:id}
  ],
  shots:[{id,tick:153,weapon:"Knife"},{id,tick:210,weapon:"AK-47"},{id:victim,tick:600,weapon:"AWP"}],
  damages:[{id,victim,tick:250,damage:85},{id:other,victim:id,tick:430,damage:7}],
  actions:[{id,tick:65,kind:"spawn"},{id,tick:105,kind:"equip",weapon:"knife"},
    {id,tick:174,kind:"equip",weapon:"ak47"},{id,tick:350,kind:"reload"},
    {id,tick:1000,kind:"spawn"},{id,tick:1800,kind:"disconnect"}]
}
const original=JSON.stringify(demoData)
const m=transitionPlayerData(demoData,id)
assert.equal(m.rate,128)
assert.equal(m.rounds[0].freezeEnd,100)
assert.deepEqual(m.lives.map(r=>[r.start,r.end,r.estimated]),[[66,600,false],[1000,1800,false]])
assert.deepEqual(m.markers.map(e=>[e.kind,e.tick]),[["kill",250],["kill",250],["death",600],["assist",1400]])
assert.deepEqual(m.events.filter(e=>e.kind==="shot").map(e=>e.tick),[210])
assert.equal(m.events.find(e=>e.kind==="switch").previous,"knife")
assert.equal(m.events.find(e=>e.kind==="reload").weapon,"ak47")
assert.equal(m.events.find(e=>e.kind==="hurt").source.damage,7)
assert.equal(m.events.find(e=>e.kind==="hit").source.damage,85)
assert.equal(transitionPlayerData(demoData,victim).lives[0].estimated,true)
assert.equal(JSON.stringify(demoData),original)
const streams=collectTransitionEvents([
  {event_name:"weapon_fire",tick:23,user_steamid:id,weapon:"weapon_ak47"},
  {event_name:"player_hurt",tick:23,user_steamid:victim,attacker_steamid:id,dmg_health:54},
  {event_name:"item_equip",tick:17,user_steamid:id,item:"ak47"},
  {event_name:"weapon_reload",tick:50,user_steamid:id},
  {event_name:"weapon_reload",tick:5,user_steamid:id,is_warmup_period:true}
])
assert.equal(streams.shots[0].weapon,"ak47")
assert.equal(streams.damages[0].victim,victim)
assert.deepEqual(streams.actions.map(e=>e.kind),["equip","reload"])
console.log("Player event, life interval and browser normalization tests passed")

const matchData={...demoData,header:{map_name:"de_nuke"},detected:64,
  shots:[190,224,230,237,244,250].map(tick=>({id,tick,weapon:"weapon_ak47"})),
  damages:[{id,tick:230,victim:other,weapon:"ak47"},{id,tick:250,victim,weapon:"AK-47"}]}
function detect(changes={}){
  const model=transitionPlayerData({...matchData,...changes},id)
  return transitionEngagement(model,model.markers.find(e=>e.tick===250))
}
const burst=detect()
assert.equal(burst.tick,237)
assert.equal(burst.count,3)
assert.equal(burst.hitTick,250)
assert.equal(detect({damages:[]}).tick,224)
assert.equal(detect({shots:[]}).method,"fallback")
assert.equal(detect({actions:[...demoData.actions,{id,kind:"reload",tick:242}]}).tick,244)
assert.equal(detect({actions:[...demoData.actions,{id,kind:"equip",weapon:"knife",tick:242}]}).tick,244)
assert.equal(detect({events:[demoData.events[1],{...demoData.events[2],tick:244}]}).tick,250)
function utility(weapon,used){
  return detect({events:[{...demoData.events[1],weapon}],shots:used.map(tick=>({id,tick,weapon}))})
}
assert.equal(utility("hegrenade",[140]).tick,140)
assert.equal(utility("hegrenade",[140,160]).method,"fallback")
assert.equal(utility("knife",[200,250]).method,"attack")
assert.equal(utility("awp",[240,250]).tick,250)
const modelB=transitionPlayerData(matchData,id)
const sides=[
  {item:{...demoData,header:{map_name:"de_mirage"}},model:m,anchor:m.markers[2]},
  {item:matchData,model:modelB,anchor:modelB.markers[0]}
]
const ref={mode:"auto",tick:burst.tick}
const a=transitionTicks(sides[0],transitionDefaults),b=transitionTicks(sides[1],transitionDefaults,ref.tick)
assert.deepEqual(a,{start:-40,leave:600,end:920})
assert.deepEqual(b,{start:-51,enter:109,end:442})
const calculate=(a,b)=>transitionPlan(sides,a,b,burst,ref)
const blocked=calculate(a,b)
assert.ok(!blocked.plan&&blocked.checks.every(c=>c.errors.length))
const fitted=blocked.checks.map(c=>c.fit)
const {plan:output}=calculate(...fitted)
assert.equal(output.A.povSampleTick,599)
assert.equal(output.mode,"cross_map")
assert.equal(output.B.reference.tick,237)
assert.equal(output.seconds.flyIn,13/64)
assert.equal(output.durationSeconds,(920-96)/128+(442-96)/64)
assert.deepEqual(output.segments.map(s=>s.kind),["pov","flyOut","flyIn","pov"])
assert.equal(output.segments[2].offsetSeconds,(920-96)/128)
assert.ok(!calculate({...a,start:96,leave:601},fitted[1]).plan)
assert.ok(!calculate({...a,start:96,end:1001},fitted[1]).plan)
assert.ok(!calculate(fitted[0],{...b,start:96,end:601}).plan)
assert.ok(!calculate(fitted[0],{...b,start:96,enter:238}).plan)
assert.ok(!calculate(fitted[0],{...b,start:96.5}).plan)
assert.ok(!transitionRange({...sides[0],item:{...demoData,limit:600}},a).fit)
assert.equal(transitionRange({...sides[0],item:{...demoData,limit:800}},a).fit.end,800)
const earlier=transitionTicks(sides[0],{...transitionDefaults,before:2,deathOffset:-.1})
assert.equal(earlier.leave,587)
assert.equal(calculate(earlier,fitted[1]).plan.A.povSampleTick,587)
assert.equal(JSON.stringify(demoData),original)
console.log("Transition recognition, timing, interval validation and export tests passed")

// Optional read-only checks for the local Mirage samples. Use the helper's
// actual framed response to catch changes in message size, types and IDs.
if(process.argv.includes("--samples"))checkSamples().catch(e=>{console.error(e);process.exitCode=1})
async function checkSamples(){
  const path=require("node:path"),cp=require("node:child_process")
  const sample=version=>path.resolve("Sample",fs.readdirSync("Sample").find(n=>n.startsWith(version)&&n.endsWith(".dem")))
  let browser
  global.postMessage=data=>{browser=data}
  await self.onmessage({data:{file:new Blob([fs.readFileSync(sample("1.41.2.9"))]),timeline:true}})
  assert.ifError(browser.error)
  assert.equal(browser.events.length,134)
  assert.equal(browser.damages.length,496)
  assert.equal(browser.rounds[0].freezeEnd,1180)
  assert.ok(browser.actions.some(e=>e.kind==="reload"))
  const match=transitionPlayerData(browser,browser.events.find(e=>e.tick===5898).attacker_steamid)
  assert.deepEqual(match.events.filter(e=>e.kind==="shot"&&e.tick>=5872&&e.tick<=5898).map(e=>e.tick),
    [5872,5876,5881,5885,5889,5894,5898])
  const anchor=match.markers.find(e=>e.kind==="kill"&&e.tick===5898)
  const first=transitionEngagement(match,anchor)
  assert.equal(first.tick,5872)
  assert.equal(first.count,7)
  assert.equal(first.firstHitTick,5894)
  assert.deepEqual(transitionTicks({model:match,anchor},transitionDefaults,first.tick),{start:5584,enter:5744,end:6090})
  console.log("WASM sample passed, MP9 burst starts at",first.tick)
  for(const [version,kills,shots,damages,reloads] of [["1.41.6.7",183,3590,698,165],["1.42.0.2",125,2343,506,253]]){
    const json=Buffer.from(JSON.stringify({action:"openCsdmDemo",path:sample(version),timeline:true}))
    const frame=Buffer.alloc(4+json.length)
    frame.writeUInt32LE(json.length)
    json.copy(frame,4)
    const output=cp.execFileSync(path.resolve("bridge/RecoCS.Host.exe"),["chrome-extension://nhkdimhkniogbpffhggkanemmhmnfkll/"],
      {input:frame,windowsHide:true,maxBuffer:16*1024*1024,timeout:60000})
    let data
    const extra={},events=[]
    for(let i=0;i<output.length;){
      const len=output.readUInt32LE(i)
      assert.ok(len<1024*1024)
      i+=4
      const msg=JSON.parse(output.subarray(i,i+len))
      i+=len
      if(msg.state==="error")throw Error(msg.message)
      if(msg.state==="transitionEvents")(extra[msg.kind]??=[]).push(...msg.rows)
      if(msg.events)events.push(...msg.events)
      if(msg.state==="ready")data={...msg,...extra,events}
    }
    assert.ok(data&&!data.timelineWarning)
    assert.equal(sourceChecksum(fs.readFileSync(sample(version))),data.sourceKey)
    assert.equal(data.sourceKey,data.header.checksum)
    for(const side of [2,3])assert.equal(data.roster.filter(p=>p.side===side).length,5)
    assert.equal(events.length,kills)
    assert.equal(data.shots.length,shots)
    assert.equal(data.damages.length,damages)
    assert.equal(data.actions.filter(e=>e.kind==="reload").length,reloads)
    const counts={}
    for(const p of data.roster){
      const player=transitionPlayerData(data,p.id)
      assert.equal(player.lives.length,data.rounds.length)
      assert.ok(player.lives.every(e=>!e.estimated))
      assert.ok(player.events.some(e=>e.kind==="switch"))
      assert.equal(player.markers.filter(e=>e.kind==="death").length,events.filter(e=>e.user_steamid===p.id).length)
      for(const anchor of player.markers.filter(e=>e.kind==="kill")){
        const shot=transitionEngagement(player,anchor)
        counts[shot.method]=(counts[shot.method]||0)+1
        assert.ok(shot.tick<=anchor.tick&&shot.tick>=anchor.bounds.start)
        if(shot.method!=="fallback")assert.ok(shot.candidates.some(e=>e.tick===shot.tick))
        const side={item:data,model:player,anchor}
        for(const ref of [undefined,shot]){
          const pts=transitionTicks(side,transitionDefaults,ref?.tick)
          const {fit}=transitionRange(side,pts,ref)
          if(fit)assert.deepEqual(transitionRange(side,fit,ref).errors,[])
        }
      }
    }
    assert.ok(counts.burst>100)
    console.log(version,"native sample passed",counts)
  }
}
