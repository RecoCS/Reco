const fs=require("fs"),http=require("http"),cp=require("child_process"),os=require("os"),path=require("path")
const real=fs.existsSync("demoparser/src/parser/test_demo.dem")
let child
const server=http.createServer((req,res)=>{
 const file=req.url.slice(1)
 if(file.startsWith("result?")){console.log(decodeURIComponent(file));process.exitCode=file==="result?ok"?0:1;res.end();child.kill();server.close();return}
 if(!/^(app.js|players.js|runtime.js|import.js|settings.js|radar.svg|hlae.js|csdm.js|library-ui.js|library-batch.js|theme.js|tools.js|worker.js|plan.js|style.css|index.html|demoparser2.js|demoparser2_bg.wasm|test.dem|icons\/reco-(16|32|48|128)\.png)$/.test(file)){res.writeHead(404).end();return}
 res.setHeader("Content-Type",file.endsWith("wasm")?"application/wasm":file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":file.endsWith("svg")?"image/svg+xml":file.endsWith("png")?"image/png":"application/octet-stream")
 if(file==="index.html"){
 res.setHeader("Content-Type","text/html;charset=utf-8")
 res.end(fs.readFileSync("studio/index.html","utf8")+`<script>
 const importEntrySize=$("drop").getBoundingClientRect()
 const rosterHeight=document.querySelector(".roster").getBoundingClientRect().height
 const cuts=document.querySelector(".cuts")
 const parameters=document.querySelector(".workbench-controls")
 const cutsAlign=()=>innerWidth<=860||Math.abs(cuts.getBoundingClientRect().bottom-parameters.getBoundingClientRect().bottom)<=1
 const placeholderAligned=cutsAlign()
 if($("picker-placeholder").hidden||$("clip-picker-placeholder").hidden||!$("picker").hidden||
    ! $("clip-picker").hidden)$("drop").dataset.invalidPlaceholder="true"
 const placeholderHeading=$("clip-picker-placeholder").querySelector(".placeholder-heading")
 if(parseFloat(getComputedStyle(placeholderHeading).fontSize)<18||
    $("clip-picker-placeholder").querySelectorAll(".clip-placeholder-list span").length<6)
   $("drop").dataset.invalidPlaceholder="true"
 if(!${real})acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
 else fetch("test.dem").then(r=>r.blob()).then(b=>{load(new File([b],"test.dem"));worker.onerror=e=>fetch("result?"+e.message+e.filename+e.lineno)})
 const timer=setInterval(async()=>{
   if(!demo)return
   clearInterval(timer)
   if(demo.players.length===10&&Math.abs(document.querySelector(".roster").getBoundingClientRect().height-rosterHeight)>1)
     return fetch("result?workbench-placeholder-size")
   if(!placeholderAligned||!cutsAlign()||$("players").scrollHeight>$("players").clientHeight)
     return fetch("result?workbench-column-heights")
   if($("drop").dataset.invalidPlaceholder)return fetch("result?workbench-placeholder")
   const clipCount=demo.clips.length
   const blocked=!selected.length && $("record").disabled
   $("players").children[1].click()
   let id=[...chosenIds][0]
   function change(name,value){$(name).value=value;$(name).dispatchEvent(new Event("input",{bubbles:true}))}
   const durationBefore=Number($("record-duration").getAttribute("aria-label"))
   change("speed","0.25")
   const slowDuration=Number($("record-duration").getAttribute("aria-label"))
   if(!(durationBefore>0)||Math.abs(slowDuration-4*durationBefore)>.25||settings.speed!=="0.25")return fetch("result?speed")
   change("speed","1")
   change("before",2.5);change("after",3);change("fps",120);change("tickrate",128)
   const cache=JSON.parse(localStorage.getItem(cacheKey))
   if(demo.clips.length!==clipCount||!selected.every(c=>c.id===id)||cache.framerate!==120||cache.tickrate!==128||
     cache.beforeSeconds!==2.5||cache.afterSeconds!==3||demo.players.length!==10||!blocked)
     return fetch("result?settings")
   const before=selected.length
   const toggle=name=>document.querySelector('input[name="'+name+'"]').click()
   const stripTags=control("stripPlatformTags")
   if(!stripTags.checked||parseFloat(getComputedStyle(stripTags).width)<52)return fetch("result?tag-switch-default")
   toggle("stripPlatformTags")
   if(settings.stripPlatformTags)return fetch("result?tag-switch-off")
   toggle("stripPlatformTags")
   if(!settings.stripPlatformTags)return fetch("result?tag-switch-on")
   $("pov-toggle").click()
   if(settings.povMode!=="spectator"||settings.povHud!=="hidden"||control("showPlayerInfo"))return fetch("result?pov-off")
   $("pov-toggle").click()
   if(settings.povMode!=="auto"||settings.povHud!=="center")return fetch("result?pov-on")
   toggle("roundKillFeed")
   if(control("showXRay").disabled||settings.roundKillFeed)return fetch("result?clean-off")
   toggle("roundKillFeed")
   if(control("showXRay").disabled||control("showAssists").disabled||control("showOnlyDeathNotices").disabled||
      !settings.roundKillFeed||selected.length!==before)return fetch("result?clean-on")
   $("players").children[0].click()
   if($("player-note")||!$("remember").classList.contains("ghost"))return fetch("result?favorite-action")
   $("remember").click()
   const remembered=JSON.parse(localStorage.getItem(cacheKey)).favoriteSteamIds
   if(remembered.length!==2||!remembered.includes(id))return fetch("result?favorites")
   loadFavorites(["76561198000000000"])
   if(selected.length||!$("record").disabled||!$("export").disabled)return fetch("result?unmatched")
   // Exercise the real UI and runJobs boundary without invoking any local application.
   loadFavorites([])
   const matchCard=$("match-card")
   const beforeImport=matchCard.getBoundingClientRect()
   if(!${real}&&(importEntrySize.width!==beforeImport.width||
      (innerWidth>600&&importEntrySize.height!==beforeImport.height)))
     return fetch("result?demo-entry-size")
   const receiveDemo=demoReceiver()
   receiveDemo({state:"parsing",name:"fixture.dem"})
   receiveDemo({state:"converting",message:"正在转换并校验"})
   const placeholder=$("demo-placeholder")
   const duringImport=matchCard.getBoundingClientRect()
   const bounds=placeholder.getBoundingClientRect()
   if(placeholder.hidden||!$("match-content").inert||!$("drop").hidden||
      $("import-progress").textContent!=="正在转换并校验"||
      beforeImport.width!==duringImport.width||beforeImport.height!==duringImport.height||
      bounds.width>duringImport.width||bounds.height>duringImport.height||
      getComputedStyle(placeholder).backdropFilter==="none"||
      getComputedStyle(placeholder.querySelector(".placeholder-track")).animationName!=="demo-pulse")
     return fetch("result?demo-placeholder")
   failImport("fixture error")
   if(!placeholder.hidden||!$("work").hidden||$("drop").hidden||$("message").textContent!=="fixture error")
     return fetch("result?demo-import-error")
   beginImport("fixture.dem")
   acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
   if(!placeholder.hidden||$("match-content").inert||$("work").hidden)return fetch("result?demo-import-ready")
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
   const track=$("track").getBoundingClientRect()
   $("track").children[1].click()
   if($("track-selection").hidden||!$("track-selection").textContent.includes(selected[0].kills.length+" 杀")||
      $("track-events").children.length!==selected[0].kills.length||$("record-duration").getAttribute("aria-label")==="—"||
      $("track").getBoundingClientRect().top!==track.top)return fail("workbench-timeline")
   change("speed","0.25")
   change("before",2)
   if(selected.length!==1||selected[0].startTick!==872)return fail("preserve")
   const box=document.querySelectorAll("#clips input")[1]
   box.click()
   if(selected.length)return fail("uncheck")
   box.click()
   const transfer=nativeTransfer
   let opened,lastTagChange,lastCreatedTag
   const tags=[{id:"1",name:"已观看",color:"#33ab84"}]
   const links=[{checksum:"c",tagId:"1"}]
   nativeTransfer=async (request,receive)=>{
     if(request.action==="openCsdmDemo"){opened=request.path;return receive({state:"cancel"})}
     if(request.action==="exportCsdm")return receive({state:"csdmExported",path:"fixture.jsonl"})
     if(request.action==="listCsdmTags"){
       receive({state:"csdmTags",rows:tags})
       receive({state:"csdmTagLinks",rows:links})
       return receive({state:"csdmTagsDone"})
     }
     if(request.action==="createCsdmTag"){
       lastCreatedTag=request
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
       modified:index===12?"2020-01-01T12:00:00Z":null,bytes:index===0?150000000:50000000,duration:120
     })).concat(
       {name:"missing.dem",checksum:"ff",game:"CS2",available:false,stored:true},
       {name:"fixture-12.dem",path:"Transferred/fixture-12-S2DVR-current.dem",checksum:"fe",available:true,bytes:10000000,duration:120},
       {name:"fixture-0-s2dvr-CURRENT.dem",checksum:"fd",available:false,stored:true})})
     return receive({state:"csdmDone",database:true})
   }
   await refreshCsdm()
   if($("csdm-entries").children.length!==12||$("csdm-export").disabled||
      $("library-count").ariaLabel!=="14 份 Demo"||$("library-duration").ariaLabel!=="26.0 分钟"||
      $("library-size").ariaLabel!=="750.0 MB"||$("csdm-details"))return fail("csdm-list")
   location.hash="csdm"
   showStudioPage()
   if($("csdm-library").hidden||!$("editor-page").hidden)return fail("csdm-route")
   const header=document.querySelector(".header-bar").getBoundingClientRect(),library=$("csdm-library").getBoundingClientRect()
   if(document.title!=="Reco · 录像库"||Math.abs(header.left-library.left)>.5||
      Math.abs(header.right-library.right)>.5||!document.querySelector(".brand img").naturalWidth)
     return fail("reco-header")
   if(getComputedStyle($("csdm-entries")).display!=="grid"||
      !$("csdm-entries").firstElementChild.querySelector(".csdm-card-actions"))return fail("csdm-cards")
   const [search,...filters]=[$("csdm-search"),$("csdm-tag-filter"),$("csdm-sort"),$("csdm-size-filter")].map(x=>x.getBoundingClientRect())
   if(filters.some(box=>box.width>=search.width))return fail("csdm-filters")
   const savedTimes=csdmEntries.slice(0,3).map(entry=>entry.time)
   const month=libraryMonth
   csdmEntries[0].time=+new Date(2020,1,5,12)
   csdmEntries[1].time=csdmEntries[2].time=+new Date(2022,3,6,12)
   renderCsdm()
   if(month!=="2020-01"||!$("library-month-prev").disabled)return fail("csdm-month-start")
   $("library-month-latest").click()
   const dotSize=day=>Number.parseFloat($("library-days").querySelector('[data-day="'+day+'"]').style.getPropertyValue("--day-dot"))
   const more=dotSize("2022-04-06")
   if(libraryMonth!=="2022-04"||!$("library-month-next").disabled)return fail("csdm-month-end")
   $("library-month-prev").click()
   if(libraryMonth!=="2020-02")return fail("csdm-month-skip")
   $("library-month-next").click()
   $("library-month-label").click()
   await new Promise(resolve=>setTimeout(resolve,30))
   $("library-year-prev").focus()
   $("library-year-prev").click()
   if(!$("library-month-picker").open||$("library-year-label").textContent!=="2020年"||!$("library-year-prev").disabled||
      !$("library-month-options").children[2].disabled)return fail("csdm-month-options")
   // A pointer press on a native disabled button can blur the focused month without moving focus to a new element.
   $("library-month-options").children[1].focus()
   document.activeElement.blur()
   $("library-year-prev").click()
   if(!$("library-month-picker").open||$("library-year-label").textContent!=="2020年")return fail("csdm-disabled-year")
   $("library-period-all").click()
   if($("library-month-picker").open)return fail("csdm-month-outside-click")
   $("library-month-label").click()
   await new Promise(resolve=>setTimeout(resolve,30))
   $("library-year-prev").click()
   $("library-month-options").children[1].click()
   if(libraryMonth!=="2020-02"||$("library-month-picker").open||
      $("library-month-label").textContent!=="2020年2月")return fail("csdm-month-picker")
   const fewer=dotSize("2020-02-05")
   if(!(fewer>0&&fewer<more&&more===14))return fail("csdm-calendar-dot")
   $("csdm-size-filter").value="medium"
   $("csdm-size-filter").onchange()
   if($("library-month-next").disabled||dotSize("2020-02-05")!==fewer)return fail("csdm-calendar-filter-scale")
   $("csdm-size-filter").value=""
   $("csdm-size-filter").onchange()
   const countDot=$("library-count").querySelector(".dot-glyph span")
   $("library-days").querySelector('[data-day="2020-02-05"]').click()
   if($("csdm-entries").children.length!==1||$("library-count").ariaLabel!=="1 份 Demo"||
      $("library-duration").ariaLabel!=="2.0 分钟"||$("library-size").ariaLabel!=="150.0 MB"||
      $("library-count").querySelector(".dot-glyph span")!==countDot)return fail("csdm-calendar")
   const savedEntries=csdmEntries
   csdmEntries=savedEntries.filter(entry=>!Number.isFinite(entry.time))
   renderCsdm()
   if(!$("library-month-nav").hidden||!$("library-calendar-grid").hidden||libraryDaySelected!==null||
      $("library-count").ariaLabel!=="1 份 Demo")return fail("csdm-calendar-no-dates")
   csdmEntries=savedEntries
   savedTimes.forEach((time,index)=>{csdmEntries[index].time=time})
   libraryMonth=month
   $("library-period-all").click()
   for(const mode of ["light","dark","schedule","system"]){
     $("theme-picker").querySelector('input[value="'+mode+'"]').click()
     const expected=mode==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):
       mode==="schedule"?(new Date().getHours()<7||new Date().getHours()>=19?"dark":"light"):mode
     if(document.documentElement.dataset.theme!==expected)return fail("appearance-"+mode)
   }
   $("csdm-size-filter").value="medium"
   $("csdm-size-filter").onchange()
   if($("csdm-entries").children.length!==1)return fail("csdm-size-filter")
   $("csdm-size-filter").value=""
   $("csdm-size-filter").onchange()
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
   $("csdm-prev").click()
   if(!csdmSelected.has("c"))return fail("csdm-page-selection")
   $("csdm-clear").click()
   if($("csdm-entries").children.length!==12||$("csdm-next").disabled)return fail("csdm-page-size")
   $("csdm-search").value="fixture-12"
   $("csdm-search").oninput()
   if($("csdm-entries").querySelector(".csdm-chip")?.textContent!=="已观看")return fail("csdm-tag-read")
   $("csdm-entries").querySelector(".csdm-card-select").click()
   $("csdm-tag-name").value="已录制"
   const preset=$("csdm-create-tag").querySelectorAll('input[type="radio"]')[1]
   preset.click()
   $("csdm-create").click()
   await new Promise(resolve=>setTimeout(resolve,30))
   if(lastCreatedTag?.color!=="#789eb6")return fail("csdm-tag-preset")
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
   const offline={ready:false,canInstall:true,canUseSteam:false,gameProtocol:14167,game:"1.41.6.7",demoGame:"1.41.6.7",plugin:"14168"}
   const folder="versions/1.41.6.7",steamExe="steamapps/common/CS2/game/bin/win64/cs2.exe"
   let gameRequest,folderSelected=false,confirmDownload=false,downloadPrompt,steamReady=false,offlineReady=false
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
   showProfile({...offline,canUseSteam:true})
   if(!$("game-install").hidden||!$("game-depot-help").hidden||$("game-steam").hidden)return fail("steam-suppresses-download")
   showProfile(offline)
   if($("game-install").hidden||!$("game-depot-help").hidden||!$("game-steam").hidden||
      !$("game-install").textContent.includes(offline.game))return fail("game-options")
   globalThis.chrome.runtime={connectNative(){}}
   window.confirm=message=>{downloadPrompt=message;return confirmDownload}
   nativeTransfer=async (data,receive)=>{
     gameRequest=data
     gameActions.push(data.action)
     const result={...offline,canUseSteam:steamReady,
       ...(folderSelected?{folder,downloadRoot:"versions",downloadRootAvailable:true}:{})}
     if(steamReady&&(data.steam===true||data.steam===undefined&&!offlineReady))
       Object.assign(result,{steam:true,ready:true,canInstall:false,canUseOffline:offlineReady,exe:steamExe})
     else if(offlineReady)Object.assign(result,{ready:true,canInstall:false,exe:"versions/cs2.exe"})
     return receive({state:"profile",profile:result})
   }
   await $("game-install").onclick()
   if(gameActions.join()!=="selectOfflineFolder"||downloadPrompt)return fail("game-folder-cancel")
   folderSelected=true
   gameActions.length=0
   await $("game-install").onclick()
   if(gameActions.join()!=="selectOfflineFolder"||!downloadPrompt?.includes(folder)||
      $("game-install").hidden)return fail("game-confirm-cancel")
   confirmDownload=true
   gameActions.length=0
   await $("game-install").onclick()
   if(gameActions.join()!=="installOffline"||gameRequest.gameProtocol!==14167||gameRequest.folder!==folder||gameRequest.steam)
     return fail("game-download")
   if($("game-folder")||!$("game-install").closest("#version-tools")||
      !$("version-tools").closest("#runtime"))
     return fail("game-card-options")
   steamReady=true
   await detectGame()
   if(gameRequest.steam!==undefined||!demo.profile.steam||!demo.profile.ready||
      !$("game-install").hidden||!$("game-steam").hidden)return fail("game-auto-steam")
   offlineReady=true
   await detectGame()
   if(demo.profile.steam||!demo.profile.ready||$("game-steam").hidden)return fail("game-prefer-offline")
   await $("game-steam").onclick()
   if(!gameRequest.steam||!demo.profile.steam||$("game-steam").textContent!=="切回离线匹配")return fail("game-steam")
   await $("game-steam").onclick()
   if(gameRequest.steam!==false||demo.profile.steam||!demo.profile.ready||!$("game-install").hidden)return fail("game-offline-switch")
   await $("game-steam").onclick()
   globalThis.chrome.runtime=runtime
   window.confirm=()=>true
   let sawLibraryRecording=false
   nativeTransfer=async (data,receive)=>{
     command=data
     if(data.action!=="recordBatch")return
     receive({state:"progress",message:"正在采集样例"})
     sawLibraryRecording=$("library-record").dataset.state==="active"&&
       $("library-record-detail").textContent==="正在采集样例"
     receive({state:"recorded",completed:1})
     return receive({state:"done"})
   }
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
   if(!settings.useCsdmLaunch)return fail("launch-default")
   change("launch-args","+worldwide")
   const picker=$("launch-cfg-file"),pickButton=$("launch-cfg-pick")
   let openedCfgPicker=false
   const openCfg=picker.click
   picker.click=()=>{openedCfgPicker=true}
   pickButton.click()
   picker.click=openCfg
   if(!openedCfgPicker||!picker.hidden||$("launch-cfg-name").textContent!=="未选择 CFG")return fail("launch-cfg-picker")
   await picker.onchange({target:{value:"startup.txt",files:[new File(["echo reco"],"startup.txt")]}})
   if(settings.launchCfg||!$("launch-cfg-status").classList.contains("warn"))return fail("launch-cfg-invalid")
   const launchCfg=new File(["echo reco"],"startup.cfg")
   await picker.onchange({target:{value:launchCfg.name,files:[launchCfg]}})
   if(settings.launchCfgName!==launchCfg.name||atob(settings.launchCfg)!=="echo reco"||
      $("launch-cfg-name").textContent!==launchCfg.name||!pickButton.textContent.includes("更换 CFG"))return fail("launch-cfg")
   await runJobs(true)
   if(!command.studioStartup.useCsdmLaunch||command.studioStartup.launchArgs!=="+worldwide"||
      atob(command.studioStartup.launchCfg)!=="echo reco")return fail("launch-record-message")
   $("launch-cfg-clear").click()
   if(settings.launchCfg||settings.launchCfgName||document.activeElement!==pickButton)return fail("launch-cfg-clear")
   if(!sawLibraryRecording||$("library-record").dataset.state!=="done"||
      !$("library-record-detail").textContent.includes("已完成 1 名玩家"))return fail("library-recording-status")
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
   const recordingCard=$("recording-card")
   if(recordingCard.previousElementSibling!==$("work")||!$("picker").closest(".clip-column")||
      !$("picker-placeholder").hidden||!$("clip-picker-placeholder").hidden||
      $("workbench-demos")||$("preview"))return fail("workbench-card-order")
   const workBounds=$("work").getBoundingClientRect(),clipBounds=$("picker").closest(".clip-column").getBoundingClientRect()
   const parameterBounds=$("settings").closest("aside").getBoundingClientRect()
   if((innerWidth>860&&(clipBounds.left<workBounds.right||Math.abs(parameterBounds.right-workBounds.right)>1||
       Math.abs(clipBounds.bottom-parameterBounds.bottom)>1))||
      Math.abs(parameterBounds.left-workBounds.left)>1||!$("hlae").closest("footer"))
     return fail("workbench-columns")
   if(!previewButton.closest("#recording-card")||previewButton.parentElement!==formalButton.parentElement||
     aRect.top>=$("settings").getBoundingClientRect().top||
     Math.abs(aRect.width-bRect.width)>.1||aRect.height!==bRect.height||aRect.top!==bRect.top||
     getComputedStyle(previewButton).backgroundColor===getComputedStyle(formalButton).backgroundColor)return fail("record-button-layout")
   demo.profile={ready:true,povFixed:true}
   recalculate()
   if(control("showOnlyDeathNotices").disabled)return fail("native HUD controls")
   await runJobs(true,true)
   if(command.jobs[0].studioPov!=="native"||command.jobs[0].studioPovHud!=="center"||
     !command.jobs[0].studioNativeInfo||command.jobs[0].studioEncoding.badge)return fail("native POV preview")
   if(command.outputFolder!=="E:/Preview Export"||command.previewSubfolder||
     command.jobs[0].width!==1920||command.jobs[0].height!==1080||command.jobs[0].framerate!==30||
     command.jobs[0].ffmpegSettings.videoContainer!=="mp4"||command.jobs[0].ffmpegSettings.audioBitrate!==96||
     command.jobs[0].studioEncoding.audioSampleRate!==24000||!command.jobs[0].studioFeed.composite||
     command.jobs[0].studioFeed.keepAlpha)return fail("preview-recording")
   demo.profile={ready:true}
   await runJobs(true)
   if(command.jobs[0].studioPov!=="spectator")return fail("old client fallback")
   if(command.outputFolder!=="D:/Formal Export"||command.previewSubfolder||
     command.jobs[0].width!==3840||!command.jobs[0].studioFeed.keepAlpha)return fail("formal-recording")
   globalThis.chrome.runtime={connectNative(){}}
   const batchFixture=${JSON.stringify(require("./test-fixture.cjs")())}
   const batchCommands=[]
   const convertedPath="Transferred/fixture-12-S2DVR-current.dem"
   let batchOriginal,batchProfile
   nativeTransfer=async (request,receive)=>{
     if(request.action==="openCsdmDemo"){
       batchOriginal=request.path
       return receive({...batchFixture,state:"ready",original:request.path,path:convertedPath,converted:true,
         header:{...batchFixture.header,network_protocol:"14155"}})
     }
     if(request.action==="resolveVersion"){
       batchProfile=request
       return receive({state:"profile",profile:{ready:true,gameProtocol:14155}})
     }
     if(request.action==="recordBatch"){
       batchCommands.push(request)
       receive({state:"recorded",completed:request.jobs.length,folder:"D:/Example"})
       return receive({state:"done"})
     }
   }
   const [otherPlayer,topPlayer]=batchFixture.roster
   const batchTransfer=nativeTransfer
   nativeTransfer=async (request,receive)=>{
     if(request.action!=="getCsdmPlayerNames")return batchTransfer(request,receive)
     receive({state:"csdmPlayerNames",rows:[{id:topPlayer.id,name:"常用队友"},{id:topPlayer.id,name:"历史昵称"}]})
     return receive({state:"csdmPlayerNamesDone"})
   }
   loadFavorites([otherPlayer.id,topPlayer.id],{
     [topPlayer.id]:{name:"旧手填昵称",uses:4}
   })
   await refreshFavoriteNames()
   $("library-batch-mode").click()
   const [topButton,otherButton]=$("library-batch-players").children
   if(topButton.textContent!=="常用队友"||topButton.getAttribute("aria-pressed")!=="true"||
      otherButton.getAttribute("aria-pressed")!=="false")return fail("csdm-batch-default-player")
   otherButton.click()
   await estimateLibraryBatch()
   if($("library-batch").hidden||$("library-batch-start").disabled||!libraryBatchPlan?.captureSeconds||
      !libraryBatchPlan?.bytes)return fail("csdm-batch-plan")
   await startLibraryBatch()
   if(batchOriginal!=="fixture-12.dem"||batchProfile?.convertedPath!==convertedPath||
      batchCommands.length!==1||batchCommands[0].jobs.length!==2||
      batchCommands[0].jobs.some(job=>job.demoPath!==convertedPath||job.width!==1920||
        job.height!==1080||job.framerate!==30||job.ffmpegSettings.videoContainer!=="mkv"||
        job.studioEncoding.audioSampleRate!==24000||job.studioRoundChapters.length!==job.roundCuts.length)||
      !$("library-batch-status").textContent.includes("2/2"))return fail("csdm-batch-recording")
   if(favoritePlayers.get(topPlayer.id).uses!==5)return fail("favorite-history")
   let useCsdm=true,autoAnalyze=true,directories={},analyses=0
   nativeTransfer=async (request,receive)=>{
     if(request.action==="checkDemoTools")return receive({state:"ok",s2:"S2DVR 1.11.0",manager:"CS:DM 已停用"})
     if(request.action==="pickTools"){
       directories[request.tool]="D:/Portable HLAE"
     }
     if(request.action==="setTools"){
       useCsdm=request.useCsdm
       autoAnalyze=request.autoAnalyze
     }
     if(request.action==="clearTools")delete directories[request.tool]
     if(request.action==="analyzeCsdm"){
       analyses++
       return receive({state:"csdmAnalysisBusy"})
     }
     if(request.action==="getCsdmPlayerNames")return receive({state:"cancel"})
     return receive({state:"tools",useCsdm,autoAnalyze,paths:{HLAE:"D:/Tools/HLAE"},directories})
   }
   await $("tools-detect").onclick()
   if($("tools-root")||analyses!==1||!$("tool-locations").textContent.includes("HLAE · 已找到"))
     return fail("tools-startup")
   await $("tool-locations").firstElementChild.querySelector("button").onclick()
   if($("tool-locations").querySelector("input").value!=="D:/Portable HLAE")return fail("tool-folder")
   $("tools-auto-analyze").checked=false
   await $("tools-auto-analyze").onchange()
   if(autoAnalyze||analyses!==1)return fail("tools-auto-analyze")
   $("tools-csdm").checked=false
   await $("tools-csdm").onchange()
   if(!$("nav-csdm").hidden||!$("tool-locations").textContent.includes("CS:DM · 已停用"))return fail("tools-csdm")
   location.hash="#settings"
   showStudioPage()
   if($("settings-page").hidden||!$("editor-page").hidden||
      $("settings-page").lastElementChild!==$("project-credits").closest("section")||
      $("project-credits").querySelectorAll("a").length!==10||
      $("preview-folder").closest("main")!==$("settings-page")||
      $("favorite-cards").firstElementChild.querySelector("strong").textContent!=="常用队友"||
      !$("favorite-cards").firstElementChild.textContent.includes("历史昵称")||$("id-nickname"))
     return fail("settings-page")
   const indicator=$("tool-locations").querySelector(".tool-indicator")
   if(indicator.dataset.state!=="available"||!indicator.closest("li").querySelector("label").control)
     return fail("tool-indicator")
   if(innerWidth>860){
     const favoriteList=$("favorite-cards")
     const favoritesPanel=favoriteList.closest(".favorites")
     const leftColumn=document.querySelector(".settings-main")
     const bottom=element=>element.getBoundingClientRect().bottom
     if(!$("preview-folder").closest(".settings-main")||bottom(favoritesPanel)>=bottom(leftColumn))
       return fail("settings-short-column")
     const card=favoriteList.firstElementChild
     for(let i=0;i<32;i++)favoriteList.append(card.cloneNode(true))
     if(Math.abs(bottom(favoritesPanel)-bottom(leftColumn))>1||favoriteList.scrollHeight<=favoriteList.clientHeight)
       return fail("settings-scroll-column")
     renderFavorites()
   }
   const writes=[]
   chrome.runtime.sendMessage=async ({settings:payload})=>{
     writes.push(payload)
     if(Object.hasOwn(payload,"favoritePlayers"))return {state:"error",message:"录制配置格式有误"}
     return {state:"ok",path:"fixture-recording.json"}
   }
   nativeSettingsKeys=undefined
   await persist(settings)
   if(writes.length!==2||Object.hasOwn(writes[1],"favoritePlayers")||localStorage.getItem(dirtyKey)||
      !JSON.parse(localStorage.getItem(cacheKey)).favoritePlayers[topPlayer.id])
     return fail("legacy-recording-settings")
   const unsupported=["favoritePlayers","stripPlatformTags","useCsdmLaunch","launchArgs","launchCfg","launchCfgName"]
   let savedLegacy
   chrome.runtime.sendMessage=async ({settings:payload})=>{
     if(!payload)return {state:"ok",path:"fixture-recording.json",settings:savedLegacy}
     writes.push(payload)
     if(unsupported.some(key=>Object.hasOwn(payload,key)))
       return {state:"error",message:"录制配置格式有误"}
     savedLegacy=payload
     return {state:"ok",path:"fixture-recording.json"}
   }
   writes.length=0
   await persist({...settings,framerate:120,launchArgs:"-console"})
   if(writes.length!==2||savedLegacy?.framerate!==120||
      localStorage.getItem(dirtyKey)||$("saved").textContent!=="录制参数已保存")
     return fail("strict-legacy-recording-settings")
   await initSettings()
   if(settings.framerate!==120||settings.launchArgs!=="-console"||!favoriteDetails()[topPlayer.id])
     return fail("strict-legacy-recording-settings-reload")
   writes.length=0
   await persist({...settings,framerate:60})
   if(writes.length!==1||savedLegacy.framerate!==60||unsupported.some(key=>Object.hasOwn(savedLegacy,key)))
     return fail("strict-legacy-recording-settings-resave")
   chrome.runtime.sendMessage=async ()=>({state:"error",message:"文件写入失败"})
   await persist({...settings,framerate:30})
   if($("saved").textContent!=="配置文件保存失败"||$("preferences-saved").textContent||
      localStorage.getItem(dirtyKey)!=="1"||JSON.parse(localStorage.getItem(cacheKey)).framerate!==30)
     return fail("recording-settings-write-failure")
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
