const fs=require("fs"),http=require("http"),cp=require("child_process"),os=require("os"),path=require("path")
const real=fs.existsSync("demoparser/src/parser/test_demo.dem")
const expected=real?"59-55":"8-7"
let child
const server=http.createServer((req,res)=>{
 const file=req.url.slice(1)
 if(file.startsWith("result?")){console.log(decodeURIComponent(file));process.exitCode=file==="result?"+expected+"-true-12-120-128-704-660-320-10-true-true-true"?0:1;res.end();child.kill();server.close();return}
 if(!/^(app.js|players.js|runtime.js|import.js|settings.js|radar.svg|hlae.js|worker.js|plan.js|style.css|index.html|demoparser2.js|demoparser2_bg.wasm|test.dem)$/.test(file)){res.writeHead(404).end();return}
 res.setHeader("Content-Type",file.endsWith("wasm")?"application/wasm":file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":file.endsWith("svg")?"image/svg+xml":"application/octet-stream")
 if(file==="index.html"){
 res.setHeader("Content-Type","text/html;charset=utf-8")
 res.end(fs.readFileSync("studio/index.html","utf8")+`<script>
 if(!${real})acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
 else fetch("test.dem").then(r=>r.blob()).then(b=>{load(new File([b],"test.dem"));worker.onerror=e=>fetch("result?"+e.message+e.filename+e.lineno)})
 const timer=setInterval(async()=>{
   if(!demo)return
   clearInterval(timer)
   let a=demo.clips.length
   const blocked=!selected.length && $("record").disabled
   $("players").children[1].click()
   let id=[...chosenIds][0]
   function change(name,value){$(name).value=value;$(name).dispatchEvent(new Event("input",{bubbles:true}))}
   change("speed","0.25")
   if($("seconds").textContent!=="40"||$("frames").textContent!=="12000"||settings.speed!=="0.25")return fetch("result?speed")
   change("speed","1")
   change("gap",12)
   let b=demo.clips.length
   change("before",2.5);change("after",3);change("fps",120);change("tickrate",128)
   const cache=JSON.parse(localStorage.getItem(cacheKey))
   const checks=[a,b,selected.every(c=>c.id===id),cache.gapSeconds,cache.framerate,cache.tickrate,$("ticks").textContent,$("frames").textContent,selected[0].kills[0].tick-selected[0].startTick,demo.players.length,blocked]
   const before=selected.length
   const toggle=name=>document.querySelector('input[name="'+name+'"]').click()
   toggle("showPlayerSteamId")
   change("badge-position","bottom-right")
   if(!$("badge-label").textContent.includes(id)||$("badge-preview").dataset.position!=="bottom-right")return fetch("result?badge")
   toggle("showPlayerInfo")
   if(!$("badge-options").hidden||!control("showPlayerSteamId").disabled)return fetch("result?hide")
   toggle("roundKillFeed")
   if(control("showXRay").disabled||settings.roundKillFeed)return fetch("result?clean-off")
   toggle("roundKillFeed")
   if(!control("showXRay").disabled||!control("showOnlyDeathNotices").checked||selected.length!==before)return fetch("result?clean-on")
   $("players").children[0].click()
   $("remember").click()
   const remembered=JSON.parse(localStorage.getItem(cacheKey)).favoriteSteamIds
   checks.push(remembered.length===2 && remembered.includes(id))
   loadFavorites(["76561198000000000"])
   checks.push(!selected.length&&$("record").disabled&&$("export").disabled)
   // Exercise the real UI and runJobs boundary without invoking any local application.
   loadFavorites([])
   beginImport("fixture.dem")
   acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
   fill(DEFAULTS)
   applySettings({...DEFAULTS})
   $("all").click()
   const fail=what=>fetch("result?"+what)
   if(selected.length!==8)return fail("all")
   $("clip-multi").click()
   if(selected.length!==1||selected[0].kills.length!==2)return fail("multi")
   $("clip-invert").click()
   if(selected.length!==7||!$("track").children[1].classList.contains("skipped"))return fail("invert")
   $("clip-none").click()
   if(selected.length||!$("record").disabled||!$("export").disabled||!$("save").disabled||!chosenIds.size)return fail("none")
   $("clip-all").click()
   document.querySelectorAll("#clips .solo")[1].click()
   const shot=selected[0].kills[0].tick
   if(shot!==1000||selected.length!==1||recordTargets().length!==1)return fail("solo")
   change("gap",12)
   if(selected.length||$("clip-note").hidden)return fail("regroup")
   change("gap",6)
   change("speed","0.25")
   change("before",2)
   if(selected.length!==1||selected[0].startTick!==872)return fail("preserve")
   const box=document.querySelectorAll("#clips input")[1]
   box.click()
   if(selected.length)return fail("uncheck")
   box.click()
   let saved,command
   download=data=>saved=JSON.parse(data)
   $("save").click()
   if(saved.clips.length!==1||saved.playerIds.length!==1)return fail("plan")
   sourcePath="fixture.dem"
   await runJobs(false)
   if(saved.sequences?.length!==1||saved.sequences[0].startTick!==872)return fail("export")
   demo.profile={ready:true}
   window.confirm=()=>true
   nativeTransfer=async data=>{command=data}
   await runJobs(true)
   if(command?.jobs.length!==1||command.jobs[0].roundCuts.length!==1||command.jobs[0].roundCuts[0].startTick!==872)return fail("record")
   fetch("result?"+checks.join("-"))
 },100)</script>`)
 }else fs.createReadStream(file==="test.dem"?"demoparser/src/parser/test_demo.dem":"studio/"+file).pipe(res)
})
server.listen(0,"127.0.0.1",()=>{
process.exitCode=1
child=cp.spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless","--no-first-run","--user-data-dir="+fs.mkdtempSync(path.join(os.tmpdir(),"studio-")),"http://127.0.0.1:"+server.address().port+"/index.html"],{windowsHide:true,timeout:12000})
child.on('exit',()=>server.close())
child.stderr.on('data',b=>{if(b.toString().includes("CONSOLE"))console.log(b.toString())})
})
