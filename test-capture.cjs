const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),os=require("node:os")
const assert=require("node:assert/strict"),cp=require("node:child_process")
vm.runInThisContext(fs.readFileSync(path.join(__dirname,"studio","plan.js"),"utf8"))
const probe=path.join(os.homedir(),".csdm","ffmpeg","bin","ffprobe.exe")
const ffmpeg=path.join(path.dirname(probe),"ffmpeg.exe")
function run(exe,args){
  return cp.execFileSync(exe,args,{windowsHide:true,encoding:"utf8",timeout:60000}).trim()
}
const id="76561198000000001"
for(const [join,speed] of [[false,1],[true,1],[false,.25],[true,.25],[false,.5],[false,2],[false,4]]){
  const source=fs.mkdtempSync(path.join(os.tmpdir(),"csdemo-capture-"))
  const clips=(speed===1?[[1,100,108],[1,117,126],[2,150,158]]:[[1,100,164],[1,180,244],[2,250,314]]).map(([round,startTick,endTick])=>({
    id,name:"示例 玩家 #12",round,startTick,endTick
  }))
  const options={...DEFAULTS,framerate:300,speed:String(speed),resolution:speed!==1?"480x270":join?"1280x720":"3840x2160",concatenateSequences:join,showPlayerSteamId:true}
  const [job]=playerJobs("D:\\match.dem",clips,new Set([id]),options)
  assert.equal(job.cfg.sequences.length,2)
  assert.equal(job.cuts.length,3)
  assert(!/[;"\\'\r\n$&#|,:% ]/.test(playerLabel({id,name:'A" ;$& # %x\\:\n|, 命令'},true)))
  fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify({...job.cfg,roundCuts:job.cuts,sourceRate:64,speed}))
  const dest=run(process.argv[2],["--capture",source])
  const files=fs.readdirSync(dest).filter(f=>f.endsWith(".mp4")).sort()
  assert.equal(files.length,join?1:3)
  const counts=[]
  for(const name of files){
    const meta=JSON.parse(run(probe,["-v","error","-show_entries","stream=codec_type,width,height,r_frame_rate,nb_frames,duration","-of","json",path.join(dest,name)]))
    const video=meta.streams.find(s=>s.codec_type==="video")
    const audio=meta.streams.find(s=>s.codec_type==="audio")
    assert.ok(audio)
    assert.equal(video.width+"x"+video.height,options.resolution)
    assert.equal(video.r_frame_rate,"300/1")
    assert.ok(Math.abs(Number(video.duration)-Number(audio.duration))<.025)
    counts.push(Number(video.nb_frames))
    console.log(speed+"x",name,video.width+"x"+video.height,video.r_frame_rate,video.nb_frames,"frames",video.duration,audio.duration)
    if(speed!==1){
      const samples=cp.execFileSync(ffmpeg,["-loglevel","error","-i",path.join(dest,name),"-t","0.20","-ar","48000","-ac","1","-f","s16le","pipe:1"],{windowsHide:true})
      let up=0
      for(let i=2;i<samples.length;i+=2)if(samples.readInt16LE(i-2)<0&&samples.readInt16LE(i)>=0)up++
      assert.ok(Math.abs(up-160)<10,"800 Hz tone changed: "+up)
    }
  }
  if(!join&&speed===1)run(ffmpeg,["-loglevel","error","-i",path.join(dest,files[0]),"-vf","crop=1800:240:0:1920,scale=900:120","-frames:v","1","-y",path.join(os.tmpdir(),"csdemo-capture-badge.png")])
  assert.deepEqual(counts,speed===1?(join?[118]:[38,42,38]):(join?[900/speed]:Array(3).fill(300/speed)))
  fs.rmSync(source,{recursive:true,force:true})
}
