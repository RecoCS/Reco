const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),os=require("node:os")
const assert=require("node:assert/strict"),cp=require("node:child_process")
vm.runInThisContext(fs.readFileSync(path.join(__dirname,"studio","plan.js"),"utf8"))
function run(exe,args){
  return cp.execFileSync(exe,args,{windowsHide:true,encoding:"utf8",timeout:60000}).trim()
}
const ffmpeg=run(process.argv[2],["--ffmpeg"])
const probe=path.join(path.dirname(ffmpeg),"ffprobe.exe")
const id="76561198000000001"
if(process.argv.includes("--chapters-only")){
  const source=fs.mkdtempSync(path.join(os.tmpdir(),"reco-chapters-"))
  try{
    const clips=[[2,64,128],[2,160,224],[4,320,384]].map(([round,startTick,endTick])=>({id,name:"Test",round,startTick,endTick}))
    const options={...previewSettings(DEFAULTS),resolution:"320x180",videoFormat:"mkv",roundKillFeed:false,showPlayerInfo:false}
    const [job]=playerJobs("D:\\match.dem",clips,new Set([id]),options)
    const cuts=clips.map(({startTick,endTick},i)=>({sequence:i+1,startTick,endTick}))
    fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify({...job.cfg,roundCuts:cuts,
      sourceRate:64,studioEncoding:job.encoding,studioRoundChapters:clips.map(clip=>clip.round)}))
    const dir=run(process.argv[2],["--capture",source])
    const file=path.join(dir,id+".mkv")
    const meta=JSON.parse(run(probe,["-v","error","-show_chapters","-show_streams","-of","json",file]))
    assert.deepEqual(meta.chapters.map(chapter=>[chapter.tags.title,Number(chapter.start_time),Number(chapter.end_time)]),
      [["Round 2",0,2],["Round 4",2,3]])
    assert.equal(meta.streams.find(stream=>stream.codec_type==="audio").sample_rate,"24000")
    console.log("MKV chapters preserve round numbers and frame boundaries")
  }finally{fs.rmSync(source,{recursive:true,force:true})}
  process.exit(0)
}
{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),"reco-motion-"))
  try{
    for(const [source,result] of [["color=gray","static"],["testsrc2","motion"]]){
      const video=path.join(folder,result+".mp4")
      run(ffmpeg,["-v","error","-f","lavfi","-i",source+(result==="static"?":":"=")+"size=320x180:rate=30",
        "-vf","drawbox=x=4:y=4:w=32:h=12:color=white:t=fill:enable=lt(t\\,1)","-t","3","-g","250","-c:v","libx264",video])
      assert.equal(run(process.argv[2],["--motion",video]),result)
    }
    console.log("Static scene detection ignores moving HUD and checks long GOP footage")
  }finally{fs.rmSync(folder,{recursive:true,force:true})}
}
const previewOnly=process.argv.includes("--preview-only")
const namesOnly=process.argv.includes("--names-only")
for(const [join,speed] of previewOnly||namesOnly?[]:[[false,1],[true,1],[false,.25],[true,.25],[false,.5],[false,2],[false,4]]){
  const source=fs.mkdtempSync(path.join(os.tmpdir(),"csdemo-capture-"))
  const clips=(speed===1?[[1,100,108],[1,117,126],[2,150,158]]:[[1,100,164],[1,180,244],[2,250,314]]).map(([round,startTick,endTick])=>({
    id,name:"示例 玩家 #12",round,startTick,endTick
  }))
  const options={...DEFAULTS,encodingPreset:"custom",framerate:300,speed:String(speed),resolution:speed!==1?"480x270":join?"1280x720":"3840x2160",concatenateSequences:join,showPlayerSteamId:true}
  const [job]=playerJobs("D:\\match.dem",clips,new Set([id]),options)
  assert.equal(job.cfg.sequences.length,2)
  assert.equal(job.cuts.length,3)
  assert(!/[;"\\'\r\n$&#|,:% ]/.test(playerLabel({id,name:'A" ;$& # %x\\:\n|, 命令'},true)))
  fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify({...job.cfg,roundCuts:job.cuts,sourceRate:64,speed,
    studioEncoding:job.encoding}))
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

for(const [composite,keepAlpha,redBorder,speed,format="mp4",preset="custom",preview=false] of [
  [false,true,true,1],[false,true,false,1],[true,false,true,2],[true,true,true,2],
  [true,true,true,2,"auto","p1s"],[false,true,true,1,"mkv","c1"],[true,false,true,1,"mp4","c2",true],
  [true,false,true,2,"mp4","c2",true]
]){
  if(namesOnly||(previewOnly&&!preview))continue
  const source=fs.mkdtempSync(path.join(os.tmpdir(),"csdemo-feed-"))
  const events=[128,256,384,640].map((tick,i)=>({
    tick,attacker_steamid:id,user_steamid:"76561198000000002",attacker_name:"5E-Player 录制玩家",user_name:"[B5-Player] 对手 "+i,
    attacker_team_num:2,user_team_num:3,weapon:"ak47_txz01",headshot:true,thrusmoke:i===1,
    total_rounds_played:i===3?1:0
  }))
  const rounds=[{start:64,end:512},{start:576,end:768}]
  const all=events.map(event=>plan([event],768,64,.5,.5,rounds)[0])
  const settings={...DEFAULTS,encodingPreset:preset,videoFormat:format,framerate:300,
    resolution:preset==="p1s"?"240x180":"320x180",feedRedBorder:redBorder,
    speed:String(speed),chroma:"444"}
  if(preview)Object.assign(settings,previewSettings(settings),{resolution:"320x180"})
  const [job]=playerJobs("D:\\match.dem",[all[0],all[2],all[3]],new Set([id]),settings,null,64,all,events)
  const container=job.cfg.ffmpegSettings.videoContainer
  assert(!job.feed)
  assert(job.cfg.sequences.every(sequence=>sequence.playersOptions[0].showKill&&
    sequence.cfg.includes("cl_crosshairsize 3.5")))
  // Old extensions can still send a studioFeed. Exercise that bridge contract
  // with an explicit fixture independent of the native recording planner.
  const clips=[[128],[128,256,384],[640]].map(ticks=>ticks.map(tick=>({
    tick,attacker:"录制玩家",victim:"对手 "+tick,weapon:"ak47",attackerTeam:2,victimTeam:3,
    revenge:false,domination:false,blind:false,noScope:false,airborne:false,smoke:tick===256,
    penetration:0,headshot:true,spin:false
  })))
  fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify({...job.cfg,roundCuts:job.cuts,
    sourceRate:64,speed,studioFeed:{clips,composite,keepAlpha,redBorder},studioEncoding:job.encoding}))
  try{
    const dest=run(process.argv[2],["--capture",source])
    const files=fs.readdirSync(dest).sort()
    const stream=file=>JSON.parse(run(probe,["-v","error","-select_streams","v","-show_entries",
      "stream=width,height,pix_fmt,nb_frames,r_frame_rate","-of","json",path.join(dest,file)])).streams[0]
    const layers=files.filter(file=>file.endsWith("-alpha.mov"))
    assert.equal(layers.length,keepAlpha?3:0)
    if(composite){
      assert.deepEqual(files.filter(file=>!file.endsWith("-alpha.mov")),[id+"."+container])
      assert.equal(Number(stream(files[0]).nb_frames),settings.framerate*3/speed)
      assert.equal(stream(files[0]).pix_fmt,preview?"yuv420p":preset==="p1s"?"yuv422p10le":"yuv444p")
      assert.equal(stream(files[0]).width,320)
      for(const layer of layers)assert.equal(stream(layer).nb_frames,"150")
      if(preview){
        const final=path.join(dest,files[0])
        assert.equal(stream(files[0]).r_frame_rate,"30/1")
        assert.equal(run(probe,["-v","error","-select_streams","a","-show_entries","stream=sample_rate",
          "-of","csv=p=0",final]),"24000")
        function pixels(frame){
          const image=cp.execFileSync(ffmpeg,["-v","error","-i",final,"-vf","select=eq(n\\,"+frame+")",
            "-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","pipe:1"],{windowsHide:true})
          assert.equal(image.length,320*180*3)
          return image
        }
        const blank=pixels(0)
        function changedPixels(frame){
          const current=pixels(frame)
          let changed=0
          // Only inspect the feed area. Compression can change pixels in the lower player label.
          for(let j=0;j<current.length/2;j+=3)
            if(Math.abs(current[j]-blank[j])+Math.abs(current[j+1]-blank[j+1])+Math.abs(current[j+2]-blank[j+2])>30)changed++
          return changed
        }
        const firstKill=Math.ceil(15/speed)
        assert.equal(changedPixels(firstKill-1),0)
        const changed=changedPixels(firstKill)
        assert(changed>25,"expected visible kill feed at frame "+firstKill+", changed "+changed+" pixels")
      }
    }else{
      assert.equal(files.length,6)
      for(const layer of layers){
        assert.deepEqual(stream(layer),{width:320,height:180,pix_fmt:"argb",r_frame_rate:"300/1",nb_frames:"300"})
        const base=layer.replace("-alpha.mov","."+container)
        assert.equal(container!=="mkv"?stream(base).nb_frames:run(probe,["-v","error","-count_frames",
          "-select_streams","v","-show_entries","stream=nb_read_frames","-of","csv=p=0",path.join(dest,base)]),"300")
      }
      const pixels=(layer,frame)=>cp.execFileSync(ffmpeg,["-v","error","-i",path.join(dest,layer),
        "-vf","select=eq(n\\,"+frame+")","-frames:v","1","-pix_fmt","rgba","-f","rawvideo","pipe:1"],{windowsHide:true})
      function ink(image){
        let visible=0,red=0
        for(let i=0;i<image.length;i+=4){
          if(image[i+3]>0)visible++
          if(image[i]>130&&image[i]>2*image[i+1]&&image[i+3]>60)red++
        }
        return {visible,red}
      }
      assert.equal(ink(pixels(layers[0],149)).visible,0)
      const first=ink(pixels(layers[0],150))
      assert(first.visible>0)
      assert.equal(first.red>0,redBorder)
      assert(ink(pixels(layers[1],0)).visible>first.visible*1.7)
      assert.equal(ink(pixels(layers[2],0)).visible,0)
    }
    console.log("Kill feed composite",composite,"retain alpha",keepAlpha,"red border",redBorder,"speed",speed)
  }finally{
    fs.rmSync(source,{recursive:true,force:true})
  }
}

if(!previewOnly){
  const source=fs.mkdtempSync(path.join(__dirname,"csdemo-named-"))
  try{
    const title="match730_003861602987004657916_1005857914_308"
    const makeClip=(round,startTick,count,opponents)=>({id,name:"Mads",round,roundStart:startTick,
      startTick,endTick:startTick+64,kills:Array.from({length:count},(_,i)=>({tick:startTick+10+i,weapon:"AK-47"})),
      ...(opponents?{clutch:{opponents}}:{})})
    const clips=[makeClip(22,128,5,3),makeClip(24,320,1,0)]
    const events=clips.flatMap(c=>c.kills.map(k=>({tick:k.tick,attacker_steamid:id,attacker_name:"Mads",user_name:"Target",
      user_steamid:"76561198000000002",attacker_team_num:2,user_team_num:3,weapon:"ak47",total_rounds_played:c.round-1})))
    const [job]=playerJobs("E:\\sample.dem",clips,new Set([id]),{...DEFAULTS,framerate:30,
      resolution:"320x180",concatenateSequences:false},null,64,clips,events)
    fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify({...job.cfg,roundCuts:job.cuts,sourceRate:64,speed:1,
      studioEncoding:job.encoding,studioNames:captureNames(title+".dem","Mads",clips)}))
    const folder=run(process.argv[2],["--capture",source])
    assert.equal(folder,path.join(source,title))
    assert.deepEqual(fs.readdirSync(folder).sort(),[
      "1k_R24_AK47_Mads_"+title+".mp4","5k_1v3_R22_AK47_Mads_"+title+".mp4"
    ].sort())
    console.log("Round videos published directly inside the Demo folder")
    const fixture=JSON.parse(fs.readFileSync(path.join(source,"fixture.json"),"utf8"))
    fixture.concatenateSequences=DEFAULTS.concatenateSequences
    fixture.studioNames.demo="merged.dem"
    fs.writeFileSync(path.join(source,"fixture.json"),JSON.stringify(fixture))
    const merged=run(process.argv[2],["--capture",source])
    const outputs=fs.readdirSync(merged)
    assert.equal(outputs.filter(file=>file.endsWith(".mp4")).length,1)
    assert.equal(outputs.length,1)
    console.log("One merged video without alpha layers")
  }finally{
    fs.rmSync(source,{recursive:true,force:true})
  }
}
