const fs=require("fs"),vm=require("vm"),assert=require("assert/strict")
global.self=global
global.importScripts=(...files)=>files.forEach(run)
function run(file){vm.runInThisContext(fs.readFileSync("studio/"+file,"utf8"))}
global.fetch=async file=>new Response(fs.readFileSync("studio/"+file),{headers:{"Content-Type":"application/wasm"}})
run("worker.js")
{
  assert.deepEqual(crosshairCommands(DEFAULTS),crosshairCommands({...DEFAULTS,crosshairMode:"custom"}))
  for(const encodingPreset of Object.keys(VIDEO_PRESETS)){
    const {codec,args}=videoCapture({...DEFAULTS,encodingPreset})
    assert(!args.includes("undefined"))
    if(codec==="libx264"||codec==="libx265")assert.match(args,/-crf \d+|-qp 0|lossless=1/)
  }
  const original={snd_musicvolume:.4}
  const imported=recordingCfg([
    'bind "f" "echo hi; spec_show_xray 1; snd_musicvolume 0"; // volume 0',
    '/* snd_musicvolume 1 */ "VOLUME" "0.16"; snd_mvp_volume .4; snd_mvp_volume 0.0529',
    'snd_mvp_volume_casual .25; snd_mvp_volume_foo .7; snd_roundend_volume -1; snd_musicvolume 2',
    'spec_show_xray true; spec_show_xray false; sv_grenade_trajectory_time_spectator 3.5',
    'mirv_streams record fps 120; cl_teamcounter_playercount_instead_of_avatars 1; cl_crosshairsize 2.5'
  ].join("\n"),{...DEFAULTS,musicVolumes:original}).values
  assert.deepEqual(imported.musicVolumes,{snd_musicvolume:.4,volume:.16,snd_mvp_volume:.0529,snd_mvp_volume_casual:.25})
  const panel=recordingCfg("mirv_panorama panelStyle panelId=HudChat opacity=1; mirv_panorama panelStyle panelId=HudRadar opacity=0",{...DEFAULTS,showOnlyDeathNotices:true})
  assert.deepEqual(panel.values,{showOnlyDeathNotices:false,hudChat:true,hudRadar:"off"})
  assert.deepEqual(original,{snd_musicvolume:.4})
  assert.deepEqual([imported.showXRay,imported.grenadeTrail,imported.framerate,imported.hudScore,imported.crosshairSize],[false,3.5,120,"numbers",2.5])
  assert.equal(recordingCfg('alias x "spec_show_xray 1; volume 0"; exec more.cfg',DEFAULTS).count,0)
}
global.postMessage=data=>{
  assert(!data.error,data.error)
  const {events,limit,header,detected}=data
  assert.equal(detected,64)
  const clips=plan(events,limit,detected,5,5,data.rounds,data.clutches)
  assert.equal(resolvePov("auto",{povFixed:true}),"native")
  assert.equal(resolvePov("auto",{}),"spectator")
  assert.equal(resolvePov("mod",{}),null)
  assert.equal(resolvePov("mod",{povMod:true}),"mod")
  const povKills=[{attacker_steamid:"76561198000000003",user_steamid:"76561198000000001",tick:3759},
    {attacker_steamid:"76561198000000002",user_steamid:"76561198000000003",tick:3821}]
  assert.equal(plan(povKills,6000,64,5,5,[],[],true)[0].endTick,3821)
  assert.equal(plan(povKills,6000,64,5,5,[],[],false)[0].endTick,4079)
  console.log(header.map_name,limit,events.length,clips.length,"round clips")
  assert(clips.length>0)
  assert.equal(data.roster.length,10)
  const players=playerStats(data.roster,clips)
  const ids=matchPlayers(players.slice(0,2).map(p=>p.id),players)
  assert.equal(ids.size,2)
  const jobs=playerJobs("D:\\match.dem",clips,ids,{...DEFAULTS,concatenateSequences:true})
  assert.equal(jobs.length,2)
  assert.notEqual(jobs[0].cfg.outputFolderPath,jobs[1].cfg.outputFolderPath)
  for(const {id,cfg} of jobs){
    assert(cfg.sequences.every(s=>s.playerCameras[0].playerSteamId===id))
    assert(cfg.outputFolderPath.endsWith("\\"+id))
    assert.equal(cfg.sequences.length,new Set(clips.filter(c=>c.id===id).map(c=>c.round)).size)
    assert(cfg.sequences.every(s=>s.playersOptions.length===1&&s.playersOptions[0].steamId===id
      &&s.playersOptions[0].showKill&&s.playersOptions[0].highlightKill&&s.showOnlyDeathNotices&&!s.showXRay&&s.showAssists))
  }
  assert.equal(matchPlayers(["76561198000000000"],players).size,0)
  assert.deepEqual(playerJobs("D:\\match.dem",clips,new Set(),DEFAULTS),[])
  const duplicate=readRoster([{user_name:"match",user_steamid:"76561198000000001",attacker_name:"match",attacker_steamid:"76561198000000002"}])
  assert.equal(duplicate.length,2)
  assert.equal(matchPlayers([duplicate[0].id],playerStats(duplicate,[])).size,0)
  assert(config("D:\\test.dem",clips).sequences[0].playerCameras[0].playerSteamId===clips[0].id)
  const exampleId="76561198000000001"
  const sample=[100,483,867].map(tick=>({tick,attacker_steamid:exampleId}))
  assert.equal(plan(sample,null).length,1)
  assert.equal(plan(sample,900)[0].endTick,900)
  const custom=plan(sample,1000,128,0.5,1,[],[{id:exampleId,round:1,tick:300,opponents:3,won:true}])
  assert.equal(custom.length,1)
  assert.deepEqual([custom[0].startTick,custom[0].endTick],[36,995])
  assert.equal(custom[0].kills.length,3)
  assert.equal(custom[0].clutch.opponents,3)
  const cfg=config("D:\\test.dem",custom,{...DEFAULTS,roundKillFeed:false,framerate:120,resolution:"2560x1440",recordAudio:false,playerVoicesEnabled:true,showXRay:true})
  assert.deepEqual([cfg.framerate,cfg.width,cfg.height],[120,2560,1440])
  assert.deepEqual([cfg.sequences[0].playerVoicesEnabled,cfg.sequences[0].showXRay],[false,true])
  const id="76561198000000001"
  const triples=[1000,2200,3400].map(tick=>plan([{tick,attacker_steamid:id}],5000)[0])
  const pick=[triples[0],triples[2]]
  const [partial]=playerJobs("test.dem",pick,new Set([id]),{...DEFAULTS,speed:"0.25"},null,64,triples)
  assert.deepEqual(partial.cfg.sequences.map(s=>[s.startTick,s.endTick]),[[680,1320],[3080,3720]])
  assert.deepEqual(partial.cuts.map(c=>c.sequence),[1,2])
  const events2=[110,1200,1340].map((tick,i)=>({tick,total_rounds_played:i<2?0:1,attacker_steamid:id,attacker_name:'a";\nname'}))
  const planned=plan(events2,3600,64,5,5,[{start:100,end:1300},{start:1300,end:3200}])
  assert.deepEqual(planned.map(c=>[c.startTick,c.endTick]),[[100,1300],[1300,1660]])
  const [job]=playerJobs("D:\\test.dem",planned,new Set([id]),{...DEFAULTS,framerate:300,resolution:"3840x2160"})
  assert.deepEqual(job.cfg.sequences.map(s=>[s.startTick,s.endTick]),[[100,1300],[1300,1660]])
  assert.deepEqual(job.cuts.map(c=>c.sequence),[1,2])
  assert(job.cfg.sequences.every(s=>s.deathNoticesDuration>1200/64&&s.cfg.includes("mirv_deathmsg clear")&&!/[";\n]/.test(s.playersOptions[0].playerName)))
  assert.deepEqual([job.cfg.width,job.cfg.height,job.cfg.framerate],[3840,2160,300])
  assert.equal(playerJobs("D:\\test.dem",planned,new Set([id]),{...DEFAULTS,roundKillFeed:false})[0].cfg.sequences.length,2)
  assert.equal(resolvePov("auto",{hlae:"2.194.0"}),"native")
  assert.equal(resolvePov("auto",{hlae:"2.193.2"}),"spectator")
  Object.assign(events2.at(-1),{attacker_name:" 5E-Player 寒王",user_name:"[B5-Player] 载物",user_steamid:"76561198000000002",
    assister_name:'B5player: 妮蔻";quit',assister_steamid:"76561198000000003"})
  for(const opts of [DEFAULTS,previewSettings(DEFAULTS),{...DEFAULTS,feedDuration:7,feedRedBorder:false,stripPlatformTags:false}]){
    const [native]=playerJobs("test.dem",planned,new Set([id]),opts,null,64,planned,events2)
    assert(!("feed" in native))
    assert(native.cfg.concatenateSequences)
    for(const seq of native.cfg.sequences){
      const [filter]=seq.playersOptions
      assert(filter.showKill&&filter.steamId===id)
      assert.equal(filter.highlightKill,opts.feedRedBorder)
      assert.equal(seq.deathNoticesDuration,opts.feedRedBorder?3000:7)
      assert(seq.cfg.includes("mirv_deathmsg lifetime "+opts.feedDuration+"\nmirv_deathmsg lifetimeMod 1"))
      assert(!seq.cfg.includes(";quit"))
    }
    const aliases=native.cfg.sequences[0].cfg.split("\n").filter(c=>c.startsWith("mirv_replace_name"))
    assert.equal(aliases.length,opts.stripPlatformTags?3:0)
    assert(!native.cfg.sequences[1].cfg.includes("mirv_replace_name"))
  }
  assert.throws(()=>config("test.dem",planned,{...DEFAULTS,feedDuration:-1}))
  assert.equal(cfg.sequences[0].playersOptions.length,0)
  assert.equal(feedPlayerName("5E_Player : 寒王",true),"寒王")
  assert.equal(feedPlayerName("B5 冠军 5E-Player",true),"B5 冠军 5E-Player")
}
const demoFile=process.argv[2]||"demoparser/src/parser/test_demo.dem"
if(process.argv[2]||fs.existsSync(demoFile))onmessage({data:new Blob([fs.readFileSync(demoFile)])})
else postMessage(require("./test-fixture.cjs")())
