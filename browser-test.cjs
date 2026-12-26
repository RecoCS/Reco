const fs=require("fs"),http=require("http"),cp=require("child_process"),os=require("os"),path=require("path")
const real=fs.existsSync("demoparser/src/parser/test_demo.dem")
let child
const server=http.createServer((req,res)=>{
 const file=req.url.slice(1)
 if(file.startsWith("result?")){console.log(decodeURIComponent(file));process.exitCode=file==="result?ok"?0:1;res.end();child.kill();server.close();return}
 if(!/^(app.js|players.js|runtime.js|import.js|settings.js|radar.svg|hlae.js|csdm.js|worker.js|plan.js|style.css|index.html|demoparser2.js|demoparser2_bg.wasm|test.dem)$/.test(file)){res.writeHead(404).end();return}
 res.setHeader("Content-Type",file.endsWith("wasm")?"application/wasm":file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":file.endsWith("svg")?"image/svg+xml":"application/octet-stream")
 if(file==="index.html"){
 res.setHeader("Content-Type","text/html;charset=utf-8")
 res.end(fs.readFileSync("studio/index.html","utf8")+`<script>
 if(!${real})acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
 else fetch("test.dem").then(r=>r.blob()).then(b=>{load(new File([b],"test.dem"));worker.onerror=e=>fetch("result?"+e.message+e.filename+e.lineno)})
 const timer=setInterval(async()=>{
   if(!demo)return
   clearInterval(timer)
   const clipCount=demo.clips.length
   const blocked=!selected.length && $("record").disabled
   $("players").children[1].click()
   let id=[...chosenIds][0]
   function change(name,value){$(name).value=value;$(name).dispatchEvent(new Event("input",{bubbles:true}))}
   change("speed","0.25")
   if($("seconds").textContent!=="40"||$("frames").textContent!=="2400"||settings.speed!=="0.25")return fetch("result?speed")
   change("speed","1")
   change("before",2.5);change("after",3);change("fps",120);change("tickrate",128)
   const cache=JSON.parse(localStorage.getItem(cacheKey))
   if(demo.clips.length!==clipCount||!selected.every(c=>c.id===id)||cache.framerate!==120||cache.tickrate!==128||
     $("ticks").textContent!=="704"||$("frames").textContent!=="660"||demo.players.length!==10||!blocked)
     return fetch("result?settings")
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
   if(remembered.length!==2||!remembered.includes(id))return fetch("result?favorites")
   loadFavorites(["76561198000000000"])
   if(selected.length||!$("record").disabled||!$("export").disabled)return fetch("result?unmatched")
   // Exercise the real UI and runJobs boundary without invoking any local application.
   loadFavorites([])
   beginImport("fixture.dem")
   acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
   fill(DEFAULTS)
   applySettings({...DEFAULTS})
   $("all").click()
   const fail=what=>fetch("result?"+what)
   if(selected.length!==7)return fail("all")
   $("clip-multi").click()
   if(selected.length!==1||selected[0].kills.length!==3||!$("clips").textContent.includes("1v3 胜"))return fail("multi")
   $("clip-invert").click()
   if(selected.length!==6||!$("track").children[1].classList.contains("skipped"))return fail("invert")
   $("clip-none").click()
   if(selected.length||!$("record").disabled||!$("export").disabled||!$("save").disabled||!chosenIds.size)return fail("none")
   $("clip-all").click()
   document.querySelectorAll("#clips .solo")[1].click()
   const shot=selected[0].kills[0].tick
   if(shot!==1000||selected.length!==1||recordTargets().length!==1)return fail("solo")
   change("speed","0.25")
   change("before",2)
   if(selected.length!==1||selected[0].startTick!==872)return fail("preserve")
   const box=document.querySelectorAll("#clips input")[1]
   box.click()
   if(selected.length)return fail("uncheck")
   box.click()
   const transfer=nativeTransfer
   let opened,lastTagChange
   const tags=[{id:"1",name:"已观看",color:"#33ab84"}]
   const links=[{checksum:"c",tagId:"1"}]
   nativeTransfer=async (request,receive)=>{
     if(request.action==="openCsdmDemo"){opened=request.path;return receive({state:"cancel"})}
     if(request.action==="exportCsdm")return receive({state:"csdmExported",path:"fixture.jsonl"})
     if(request.action==="getCsdmDetails"){
       if(request.checksums.includes("c")){
         receive({state:"csdmDetailMatches",rows:[{checksum:"c",match:{checksum:"c"},demo:{tickrate:64}}]})
         receive({state:"csdmDetailPlayers",rows:[{match_checksum:"c",steam_id:"76561198000000001"}]})
         receive({state:"csdmDetailRounds",rows:[{match_checksum:"c",number:1,start_tick:10}]})
         receive({state:"csdmDetailKills",rows:[{match_checksum:"c",id:"9007199254740993",tick:128,round_number:1,
           killer_name:"Player A",victim_name:"Player B",weapon_name:"AK-47",killer_steam_id:"76561198000000001"}]})
       }
       return receive({state:"csdmDetailsDone"})
     }
     if(request.action==="listCsdmTags"){
       receive({state:"csdmTags",rows:tags})
       receive({state:"csdmTagLinks",rows:links})
       return receive({state:"csdmTagsDone"})
     }
     if(request.action==="createCsdmTag"){
       tags.push({id:"2",name:request.name,color:request.color})
       return receive({state:"csdmTagSaved",id:"2"})
     }
     if(request.action==="changeCsdmTag"){
       lastTagChange=request
       if(request.add)links.push({checksum:request.checksums[0],tagId:request.tagId})
       else links.splice(links.findIndex(link=>link.checksum===request.checksums[0]&&link.tagId===request.tagId),1)
       return receive({state:"csdmTagSaved"})
     }
     receive({state:"csdmDetected",manager:"cs-demo-manager.exe",configured:true})
     receive({state:"csdmEntries",entries:Array.from({length:13},(_,index)=>({
       name:"fixture-"+index+".dem",checksum:index.toString(16),game:"CS2",
       available:true,path:"fixture-"+index+".dem",map:"de_mirage",
       date:index===12?null:"2020-01-"+String(index===0?14:index+1).padStart(2,"0")+"T12:00:00Z",
       modified:index===12?"2020-01-01T12:00:00Z":null
     })).concat({name:"missing.dem",checksum:"ff",game:"CS2",available:false,stored:true})})
     return receive({state:"csdmDone",database:true})
   }
   await refreshCsdm()
   if($("csdm-entries").children.length!==12||$("csdm-export").disabled)return fail("csdm-list")
   location.hash="csdm"
   showStudioPage()
   if($("csdm-library").hidden||!$("editor-page").hidden)return fail("csdm-route")
   if(getComputedStyle($("csdm-entries")).display!=="grid"||
      !$("csdm-entries").firstElementChild.querySelector(".csdm-card-actions"))return fail("csdm-cards")
   const filters=[$("csdm-search"),$("csdm-tag-filter"),$("csdm-sort")].map(x=>x.getBoundingClientRect())
   if(filters.some(box=>box.y!==filters[0].y)||filters.slice(1).some(box=>box.width>=filters[0].width))return fail("csdm-filters")
   const firstDemo=()=>$("csdm-entries").querySelector("strong").textContent
   const sortCsdm=value=>{$("csdm-sort").value=value;$("csdm-sort").onchange()}
   if(firstDemo()!=="fixture-0.dem")return fail("csdm-newest")
   $("csdm-entries").querySelector(".csdm-card-select").click()
   const card=$("csdm-entries").firstElementChild
   const circle=card.querySelector(".csdm-card-select")
   const border=getComputedStyle(card)
   if(circle.getAttribute("aria-pressed")!=="true"||getComputedStyle(circle).position!=="absolute"||
      circle.getBoundingClientRect().left<card.getBoundingClientRect().left+card.offsetWidth/2||
      border.borderTopColor!==border.borderBottomColor||border.borderTopColor!==border.borderRightColor||
      border.borderTopColor===getComputedStyle(card.nextElementSibling).borderTopColor)return fail("csdm-selection-style")
   await new Promise(requestAnimationFrame)
   if(!$("csdm-detail-status").textContent.includes("尚无"))return fail("csdm-detail-missing")
   sortCsdm("date-asc")
   if(firstDemo()!=="fixture-12.dem"||!$("csdm-entries").firstElementChild.textContent.includes("文件修改")
      ||!csdmSelected.has("0"))return fail("csdm-oldest")
   sortCsdm("name-desc")
   if(firstDemo()!=="missing.dem")return fail("csdm-name-desc")
   sortCsdm("name-asc")
   if(firstDemo()!=="fixture-0.dem"||$("csdm-entries").children[2].querySelector("strong").textContent!=="fixture-2.dem")
     return fail("csdm-name-asc")
   $("csdm-select-page").click()
   if(csdmSelected.size!==12||$("csdm-select-page").textContent!=="取消本页选择")return fail("csdm-select-page")
   $("csdm-select-page").click()
   if(csdmSelected.size!==0)return fail("csdm-deselect-page")
   sortCsdm("date-desc")
   $("csdm-next").click()
   if($("csdm-entries").children.length!==2||$("csdm-entries").querySelectorAll('[data-demo-key^="open:"]').length!==1
      ||$("csdm-entries").lastElementChild.querySelector("strong").textContent!=="missing.dem")return fail("csdm-page")
   $("csdm-entries").querySelector(".csdm-card-select").click()
   await new Promise(requestAnimationFrame)
   if($("csdm-details").hidden||$("csdm-detail-content").hidden||
      !$("csdm-detail-counts").textContent.includes("1 条击杀事件")||
      !$("csdm-detail-kills").textContent.includes("Tick 128")||
      csdmDetails.get("c")?.kills[0].id!=="9007199254740993")return fail("csdm-match-details")
   const pageSize=value=>{$("csdm-page-size").value=value;$("csdm-page-size").onchange()}
   pageSize("24")
   if($("csdm-entries").children.length!==14||$("csdm-pages").hidden||$("csdm-page").textContent!=="1 / 1"
      ||!$("csdm-prev").disabled||!$("csdm-next").disabled||!csdmSelected.has("c"))return fail("csdm-page-size")
   $("csdm-clear").click()
   pageSize("12")
   if($("csdm-entries").children.length!==12||$("csdm-next").disabled)return fail("csdm-page-size-reset")
   $("csdm-search").value="fixture-12"
   $("csdm-search").oninput()
   if($("csdm-entries").querySelector(".csdm-chip")?.textContent!=="已观看")return fail("csdm-tag-read")
   $("csdm-entries").querySelector(".csdm-card-select").click()
   await saveCsdmTag({action:"createCsdmTag",name:"已录制",color:"#6677ee"})
   if($("csdm-tag").value!=="2"||$("csdm-add-tag").disabled)return fail("csdm-create")
   await changeCsdmTag(true)
   if(lastTagChange?.checksums.join()!=="c"||!$("csdm-entries").textContent.includes("已录制"))return fail("csdm-add-tag")
   await changeCsdmTag(false)
   if(lastTagChange.add||$("csdm-entries").textContent.includes("已录制")||!$("csdm-entries").textContent.includes("已观看"))return fail("csdm-remove-tag")
   links.push({checksum:"c",tagId:"2"})
   await pollCsdmTags()
   if(!$("csdm-entries").textContent.includes("已录制"))return fail("csdm-sync-from-manager")
   const runtime=globalThis.chrome.runtime
   globalThis.chrome.runtime={connectNative(){}}
   $("csdm-entries").querySelector('[data-demo-key^="open:"]').click()
   globalThis.chrome.runtime=runtime
   await $("csdm-export").onclick()
   if(opened!=="fixture-12.dem"||!$("csdm-export-status").textContent.includes("fixture.jsonl"))return fail("csdm-actions")
   if(!$("csdm-library").hidden||$("editor-page").hidden||selected.length!==1)return fail("csdm-editor-state")
   nativeTransfer=transfer
   let saved,command
   download=data=>saved=JSON.parse(data)
   $("save").click()
   if(saved.clips.length!==1||saved.playerIds.length!==1)return fail("plan")
   sourcePath="fixture.dem"
   await runJobs(false)
   if(saved.sequences?.length!==1||saved.sequences[0].startTick!==872)return fail("export")
   const offline={ready:false,canInstall:true,canUseSteam:true,gameProtocol:14167,game:"1.41.6.7",demoGame:"1.41.6.7",plugin:"14168"}
   const folder="versions/1.41.6.7",steamExe="steamapps/common/CS2/game/bin/win64/cs2.exe"
   let gameRequest,folderSelected=false,confirmDownload=false,downloadPrompt
   const gameActions=[]
   showProfile({gameProtocol:13992,commonManifest:"6535426252465670104",windowsManifest:"1582393735542174870",canInstall:true,canDownloadDepots:true,game:"1.39.9.2",demoGame:"1.39.9.2",plugin:"14030"})
   if($("game-install").hidden||!$("game-install").textContent.includes("自动安装")||
      $("game-depot-help").hidden)return fail("historical installer with manual fallback")
   showProfile({gameProtocol:13992,game:"1.39.9.2",demoGame:"1.39.9.2",plugin:"14030",
     commonManifest:"6535426252465670104",windowsManifest:"1582393735542174870"})
   if(!$("game-install").hidden||$("game-depot-help").hidden||!$("game-depots").hidden)return fail("game-depot-help")
   $("game-depot-help").click()
   if($("game-depots").hidden||$("game-depot-build").hidden||!$("game-depot-version").textContent.includes("1.39.9.2")||
      $("game-depot-common").value!=="6535426252465670104"||$("game-depot-windows").value!=="1582393735542174870"||
      $("game-depots").querySelector('a[href="steam://open/console"]')===null)return fail("game-depot-panel")
   change("game-depot-common","18446744073709551616")
   if(!$("game-depot-copy-common").disabled)return fail("game-depot-id-overflow")
   const clipboardWrite=navigator.clipboard.writeText
   let copiedCommand
   navigator.clipboard.writeText=async text=>{copiedCommand=text}
   change("game-depot-common","12345678901234567890")
   change("game-depot-windows","9876543210987654321")
   await $("game-depot-copy-common").onclick()
   navigator.clipboard.writeText=clipboardWrite
   if(copiedCommand!=="download_depot 730 2347770 12345678901234567890"||$("game-depot-import").disabled)
     return fail("game-depot-command")
   const old={gameProtocol:13992,game:"1.39.9.2",demoGame:"1.39.9.2",plugin:"14030",
     folder:"versions/1.39.9.2",downloadRoot:"versions",downloadRootAvailable:true}
   demo.profile=old
   globalThis.chrome.runtime={connectNative(){}}
   window.confirm=()=>true
   nativeTransfer=async (data,receive)=>{
     gameRequest=data
     return receive({state:"profile",profile:{...old,ready:true,exe:"versions/1.39.9.2/game/bin/win64/cs2.exe"}})
   }
   await $("game-depot-import").onclick()
   if(gameRequest.action!=="importSteamDepots"||gameRequest.commonManifest!=="12345678901234567890"||
      gameRequest.windowsManifest!=="9876543210987654321"||gameRequest.gameProtocol!==13992||!$("game-depots").hidden)
     return fail("game-depot-import")
   demo.profile=offline
   showProfile(offline)
   if($("game-install").hidden||!$("game-depot-help").hidden||$("game-steam").hidden||
      !$("game-install").textContent.includes(offline.game))return fail("game-options")
   globalThis.chrome.runtime={connectNative(){}}
   window.confirm=message=>{downloadPrompt=message;return confirmDownload}
   nativeTransfer=async (data,receive)=>{
     gameRequest=data
     gameActions.push(data.action)
     const result=folderSelected?{...offline,folder,downloadRoot:"versions",downloadRootAvailable:true}:offline
     if(data.steam)Object.assign(result,{steam:true,ready:true,canInstall:false,exe:steamExe})
     return receive({state:"profile",profile:result})
   }
   await $("game-install").onclick()
   if(gameActions.join()!=="selectOfflineFolder"||downloadPrompt)return fail("game-folder-cancel")
   folderSelected=true
   gameActions.length=0
   await $("game-install").onclick()
   if(gameActions.join()!=="selectOfflineFolder"||!downloadPrompt?.includes(folder)||
      $("game-install").hidden||$("game-folder").textContent!=="更改下载目录")return fail("game-confirm-cancel")
   confirmDownload=true
   gameActions.length=0
   await $("game-install").onclick()
   if(gameActions.join()!=="installOffline"||gameRequest.gameProtocol!==14167||gameRequest.folder!==folder||gameRequest.steam)
     return fail("game-download")
   await $("game-folder").onclick()
   if(gameRequest.action!=="selectOfflineFolder")return fail("game-folder")
   await $("game-steam").onclick()
   if(!gameRequest.steam||!demo.profile.steam||$("game-steam").textContent!=="切回离线匹配")return fail("game-steam")
   await $("game-steam").onclick()
   if(gameRequest.steam||demo.profile.steam||$("game-install").hidden)return fail("game-offline-switch")
   await $("game-steam").onclick()
   globalThis.chrome.runtime=runtime
   window.confirm=()=>true
   nativeTransfer=async data=>{command=data}
   const compose=control("feedComposite"),keepAlpha=control("feedKeepAlpha")
   if(!compose.checked||keepAlpha.checked)return fail("feed-default")
   compose.click()
   if($("feed-output-note").hidden||!$("record").disabled)return fail("feed-no-output")
   keepAlpha.click()
   if(compose.checked||!keepAlpha.checked||!$("feed-output-note").hidden||$("record").disabled)return fail("feed-alpha")
   compose.click()
   if(settings.crosshairMode!=="purple"||settings.encodingPreset!=="c1")return fail("purple-defaults")
   change("game-display","borderless")
   change("video-format","mkv")
   change("encoding-preset","he1")
   change("crosshair-mode","cfg")
   if(!$("record").disabled)return fail("cfg-required")
   await $("crosshair-file").onchange({target:{value:"sample.cfg",files:[
     new File(['cl_crosshairsize "2"; cl_crosshair_recoil 1 // example\\nexec other.cfg'],
       "sample.cfg",{type:"text/plain"})
   ]}})
   if($("record").disabled||!settings.crosshairCfg.includes("cl_crosshairsize 2")||settings.crosshairCfg.includes("exec"))return fail("cfg-import")
   await runJobs(true)
   if(command?.jobs.length!==1||command.jobs[0].roundCuts.length!==1||command.jobs[0].roundCuts[0].startTick!==872
      ||command.steam!==true||command.steamExe!==steamExe)return fail("record")
   if(command.jobs[0].studioFeed.composite!==true||command.jobs[0].studioFeed.keepAlpha!==true)return fail("feed-both")
   const videoJob=command.jobs[0]
   if(videoJob.studioFeed.style!=="purple"||videoJob.studioNames.clips[0].kills!==3||
     videoJob.studioNames.clips[0].opponents!==3||videoJob.studioNames.clips[0].weapon!=="AK47"||
     videoJob.studioNames.clips[0].rounds[0]!==2)return fail("asset-source-and-output-names")
   if(videoJob.studioDisplay!=="borderless"||videoJob.ffmpegSettings.videoContainer!=="mkv"||
     videoJob.ffmpegSettings.videoCodec!=="libx265"||!videoJob.sequences[0].cfg.endsWith("cl_crosshair_recoil 1"))return fail("video-launch")
   nativeTransfer=async (data,receive)=>{
     if(data.action==="pickRecordingFolder")return receive({state:"recordingFolder",path:data.preview?"E:/Preview Export":"D:/Formal Export"})
     if(data.action==="recordBatch")command=data
   }
   await $("pick-preview-folder").onclick()
   await $("pick-recording-folder").onclick()
   if(settings.previewFolder!=="E:/Preview Export"||settings.recordingFolder!=="D:/Formal Export")return fail("output-settings")
   const previewButton=$("record-preview"),formalButton=$("record")
   const aRect=previewButton.getBoundingClientRect(),bRect=formalButton.getBoundingClientRect()
   if(!previewButton.closest("aside")||previewButton.parentElement!==formalButton.parentElement||
     Math.abs(aRect.width-bRect.width)>.1||aRect.height!==bRect.height||aRect.top!==bRect.top||
     getComputedStyle(previewButton).backgroundColor===getComputedStyle(formalButton).backgroundColor)return fail("record-button-layout")
   demo.profile={ready:true,povFixed:true}
   settings.showPlayerInfo=true
   recalculate()
   if(!$("badge-options").hidden)return fail("native HUD controls")
   await runJobs(true,true)
   if(command.jobs[0].studioPov!=="native"||command.jobs[0].studioPovHud!=="center"||
     !command.jobs[0].studioNativeInfo||command.jobs[0].studioEncoding.badge)return fail("native POV preview")
   if(command.outputFolder!=="E:/Preview Export"||command.previewSubfolder||
     command.jobs[0].width!==1280||command.jobs[0].height!==720||command.jobs[0].framerate!==30||
     command.jobs[0].ffmpegSettings.videoContainer!=="mp4"||command.jobs[0].ffmpegSettings.audioBitrate!==96||
     command.jobs[0].studioEncoding.audioSampleRate!==24000||!command.jobs[0].studioFeed.composite||
     command.jobs[0].studioFeed.keepAlpha)return fail("preview-recording")
   demo.profile={ready:true}
   await runJobs(true)
   if(command.jobs[0].studioPov!=="spectator")return fail("old client fallback")
   if(command.outputFolder!=="D:/Formal Export"||command.previewSubfolder||
     command.jobs[0].width!==3840||!command.jobs[0].studioFeed.keepAlpha)return fail("formal-recording")
   fetch("result?ok")
 },100)</script>`)
 }else fs.createReadStream(file==="test.dem"?"demoparser/src/parser/test_demo.dem":"studio/"+file).pipe(res)
})
server.listen(0,"127.0.0.1",()=>{
process.exitCode=1
child=cp.spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless","--no-first-run","--user-data-dir="+fs.mkdtempSync(path.join(os.tmpdir(),"studio-")),"http://127.0.0.1:"+server.address().port+"/index.html"],{windowsHide:true,timeout:12000})
child.on('exit',()=>server.close())
child.stderr.on('data',b=>{if(b.toString().includes("CONSOLE"))console.log(b.toString())})
})
