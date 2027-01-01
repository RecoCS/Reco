const fs=require("fs"),http=require("http"),cp=require("child_process"),os=require("os"),path=require("path")
const real=fs.existsSync("demoparser/src/parser/test_demo.dem")
let child
const server=http.createServer((req,res)=>{
 const file=req.url.slice(1)
 if(file.startsWith("result?")){console.log(decodeURIComponent(file));process.exitCode=file==="result?ok"?0:1;res.end();child.kill();server.close();return}
 if(!/^(history.js|app.js|players.js|runtime.js|import.js|settings.js|radar.svg|hlae.js|csdm.js|library-ui.js|library-batch.js|theme.js|tools.js|worker.js|plan.js|style.css|transition.css|transition.js|transition-events.js|transition-timeline.js|transition-plan.js|transition-timing.js|index.html|demoparser2.js|demoparser2_bg.wasm|test.dem|icons\/reco-(16|32|48|128)\.png)$/.test(file)){res.writeHead(404).end();return}
 res.setHeader("Content-Type",file.endsWith("wasm")?"application/wasm":file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":file.endsWith("svg")?"image/svg+xml":file.endsWith("png")?"image/png":"application/octet-stream")
 if(file==="index.html"){
 res.setHeader("Content-Type","text/html;charset=utf-8")
 res.end(fs.readFileSync("studio/index.html","utf8").replace("<head>",`<head><script>
 addEventListener("error",e=>fetch("result?"+encodeURIComponent([e.message,e.filename,e.lineno].join(" "))))
 addEventListener("unhandledrejection",e=>fetch("result?"+encodeURIComponent(e.reason?.stack||e.reason)))
 </script>`)+`<script>
 const importEntrySize=$("drop").getBoundingClientRect()
 const roster=document.querySelector(".roster")
 const rosterAligned=()=>innerWidth<=860||Math.abs(roster.getBoundingClientRect().bottom-$("recording-card").getBoundingClientRect().bottom)<=1
 if(!rosterAligned()||$("picker-placeholder").hidden||!$("picker").hidden||
    !$("record-history").hidden||!document.querySelector(".cuts").hidden||$("all")||
    $("picker-placeholder").querySelectorAll(".roster-placeholder-grid span").length!==10)
   $("drop").dataset.invalidPlaceholder="true"
 if(!${real})acceptDemo(${JSON.stringify(require("./test-fixture.cjs")())})
 else fetch("test.dem").then(r=>r.blob()).then(b=>{load(new File([b],"test.dem"));worker.onerror=e=>fetch("result?"+e.message+e.filename+e.lineno)})
 const timer=setInterval(async()=>{
   if(!demo)return
   clearInterval(timer)
   if(!rosterAligned()||$("players").scrollHeight>$("players").clientHeight)
     return fetch("result?workbench-column-heights")
   if($("drop").dataset.invalidPlaceholder)return fetch("result?workbench-placeholder")
   const clipCount=demo.clips.length
   const blocked=!selected.length && $("record").disabled
   $("players").children[1].click()
   let id=chosenId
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
   const hudMode=(key,value)=>{
     control(key).value=hudModes[key].indexOf(value)
     control(key).dispatchEvent(new Event("input",{bubbles:true}))
   }
   for(const key of Object.keys(hudModes)){
     const slider=control(key)
     if(slider.role!=="slider"||slider.getAttribute("aria-valuemax")!=="2"||slider.offsetWidth!==58||slider.offsetHeight!==28)
       return fetch("result?hud-slider-size")
   }
   if($("pov-toggle")||control("hudCenter").getAttribute("aria-label")!=="仿POV视角"||
      control("hudRadar").offsetTop!==control("hudScore").offsetTop)return fetch("result?hud-layout")
   for(const key of Object.keys(hudModes)){
     const slider=control(key)
     for(let i=0;i<3;i++){
       const next=(Number(slider.value)+1)%3
       slider.click()
       if(slider.value!==String(next)||slider.getAttribute("aria-valuenow")!==String(next)||
         capturePresentation(settings)[key]!==hudModes[key][next])return fetch("result?cycle-"+key)
     }
   }
   hudMode("hudRadar","round")
   if($("hudRadar").hidden||getComputedStyle($("hudRadar")).borderRadius!=="50%")return fetch("result?round-radar")
   hudMode("hudRadar","square")
   hudMode("hudScore","numbers")
   hudMode("hudCenter","demo")
   toggle("radioBomb")
   toggle("hudFeed")
   const layout=capturePresentation(settings)
   if($("hudRadar").dataset.mode!=="square"||$("hudScore").hidden||!$("hudFeed").hidden||
     layout.hudCenter!=="demo"||layout.radioBomb||!layout.radioGrenade||!layout.radioWin)return fetch("result?hud-groups")
   toggle("showOnlyDeathNotices")
   if(!$("hudRadar").hidden||!$("hudCenter").hidden||control("hudScore").disabled||otherHud.some(hudVisible)||
      $("hud-map").textContent.trim())return fetch("result?hud-override")
   fill(JSON.parse(localStorage.getItem(cacheKey)))
   if(otherHud.some(hudVisible)||!control("showOnlyDeathNotices").checked)return fetch("result?hud-hidden-reload")
   toggle("showOnlyDeathNotices")
   if(readHud("hudCenter")!=="demo"||readHud("hudRadar")!=="square")return fetch("result?hud-restore")
   toggle("showOnlyDeathNotices")
   hudMode("hudScore","numbers")
   if(settings.showOnlyDeathNotices||$("hudScore").hidden||!$("hudRadar").hidden||
      control("hudScore").getAttribute("aria-valuetext")!=="数字")return fetch("result?hud-release")
   hudMode("hudScore","off")
   if(!settings.showOnlyDeathNotices||!control("showOnlyDeathNotices").checked)return fetch("result?hud-auto-hide")
   toggle("radioBomb")
   toggle("hudFeed")
   hudMode("hudRadar","off")
   hudMode("hudScore","off")
   hudMode("hudCenter","pov")
   if($("tp-unchecked").role!=="switch")return fetch("result?transition-switch")
   const stripTags=control("stripPlatformTags")
   if(!stripTags.checked||parseFloat(getComputedStyle(stripTags).width)<52)return fetch("result?tag-switch-default")
   toggle("stripPlatformTags")
   if(settings.stripPlatformTags)return fetch("result?tag-switch-off")
   toggle("stripPlatformTags")
   if(!settings.stripPlatformTags)return fetch("result?tag-switch-on")
   control("hudCenter").click()
   if(settings.povMode!=="spectator"||settings.povHud!=="hidden"||settings.hudCenter!=="demo"||control("showPlayerInfo"))return fetch("result?pov-demo")
   control("hudCenter").click()
   if(settings.povMode!=="spectator"||!$("hudCenter").hidden)return fetch("result?pov-off")
   control("hudCenter").click()
   if(settings.povMode!=="auto"||settings.povHud!=="center")return fetch("result?pov-on")
   toggle("roundKillFeed")
   if(control("showXRay").disabled||settings.roundKillFeed)return fetch("result?clean-off")
   toggle("roundKillFeed")
   if(control("showXRay").disabled||control("showAssists").disabled||control("showOnlyDeathNotices").disabled||
      !settings.roundKillFeed||selected.length!==before)return fetch("result?clean-on")
   $("remember").click()
   $("players").children[0].click()
   if(chosenId===id||$("players").querySelectorAll('[aria-pressed=true]').length!==1||
      !selected.every(c=>c.id===chosenId))return fetch("result?single-player")
   if($("player-note")||!$("remember").classList.contains("ghost"))return fetch("result?favorite-action")
   $("remember").click()
   const remembered=JSON.parse(localStorage.getItem(cacheKey)).favoriteSteamIds
   if(remembered.length!==2||!remembered.includes(id)||chosenId===id)return fetch("result?favorites")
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
   demo.roster.forEach((p,i)=>p.side=i<5?3:2)
   demo.events[0].assister_steamid=demo.roster[8].id
   fill(DEFAULTS)
   applySettings({...DEFAULTS})
   const cards=[...$("players").children]
   if(cards.some((el,i)=>el.dataset.camp!==(i<5?"CT":"T")||el.offsetTop!==cards[i<5?0:5].offsetTop)||
      cards[0].offsetTop===cards[5].offsetTop||cards[0].offsetLeft!==cards[5].offsetLeft||
      cards[0].querySelector("code")||!cards[9].textContent.includes("T · 0/9"))return fetch("result?team-roster")
   cards[8].click()
   if($("history-track").querySelectorAll(".tl-assist").length!==1)return fetch("result?assist-events")
   cards[9].click()
   if($("history-track").querySelector(".tl-assist"))return fetch("result?stale-events")
   if($("history-track").querySelectorAll(".tl-death").length!==9||selected.length)return fetch("result?death-events")
   cards[0].click()
   const fail=what=>fetch("result?"+what)
   if(selected.length!==3||$("clips").children.length!==3||document.querySelector(".cuts").hidden||
      $("history-labels").querySelectorAll(".history-player").length!==1)return fail("all")
   $("clip-multi").click()
   if(selected.length!==1||selected[0].kills.length!==3||!shotRows[0].bar.title.includes("1v3 胜"))return fail("multi")
   $("clip-invert").click()
   if(selected.length!==2||shotRows[0].bar.getAttribute("aria-pressed")!=="false")return fail("invert")
   $("clip-none").click()
   if(selected.length||!$("record").disabled||!$("export").disabled||!$("save").disabled||!chosenId)return fail("none")
   $("clip-all").click()
   const track=$("history-track").getBoundingClientRect()
   $("history-track").querySelector(".tl-kill").click()
   if($("history-event").hidden||!$("event-summary").textContent.includes("1000")||
      !$("clips").textContent.includes("1090"))return fail("kill-details")
   $("clip-solo").click()
   const shot=selected[0].kills[0].tick
   if(shot!==1000||selected.length!==1||recordTargets().length!==1)return fail("solo")
   if($("shot-inspector").hidden||!$("shot-summary").textContent.includes(selected[0].kills.length+" 杀")||
      $("history-track").querySelectorAll(".tl-kill").length!==5||$("record-duration").getAttribute("aria-label")==="—"||
      $("history-track").getBoundingClientRect().top!==track.top)return fail("workbench-timeline")
   $("history-in").click()
   if($("history-track").offsetWidth<track.width*1.9||$("history-track").querySelectorAll(".history-clip").length!==3)
     return fail("workbench-zoom")
   $("history-fit").click()
   change("speed","0.25")
   change("before",2)
   if(selected.length!==1||selected[0].startTick!==872)return fail("preserve")
   const box=shotRows[0].bar
   box.click()
   if(selected.length||shotRows[0].box.checked)return fail("uncheck")
   shotRows[0].box.click()
   if(box.getAttribute("aria-pressed")!=="true"||!box.classList.contains("current")||selected.length!==1)return fail("clip-sync")
   shotRows[1].solo.click()
   if(selected.length!==1||selected[0]!==shotRows[1].clip)return fail("list-solo")
   shotRows[0].solo.click()
   $("players").children[1].click()
   $("players").children[0].click()
   if(selected.length!==1||selected[0].kills[0].tick!==1000)return fail("preserve-player")
   const transfer=nativeTransfer
   {
     // Synthetic Perfect World IDs. The newer match has an older file timestamp.
     const date="2025-01-01T12:00:00Z",modified="2024-10-01T12:00:00Z"
     const entries=[
       {game:"cs2",name:"9207920090185289740_0",date,modified},
       {game:"CS2",name:"renamed",path:"C:/demos/9207920549986889774_0.DEM",modified},
       {game:"CS2",name:"9207920095868489769_0.dem",modified}
     ]
     nativeTransfer=async(request,receive)=>{
       receive({state:"csdmEntries",entries})
       return receive({state:"csdmDone",database:false})
     }
     await refreshCsdm()
     const expected=[Date.UTC(2024,5,13,15,55),Date.UTC(2024,6,25,5,45),Date.UTC(2024,5,14,4,15)]
     if(csdmEntries.length!==3||csdmEntries.some((entry,i)=>entry.time!==expected[i]||!entry.estimated)||
        csdmEntries[0].date!==date||csdmEntries[0].modified!==modified||
        csdmVisible[0]?.name!=="renamed"||!$("csdm-entries").textContent.includes("比赛（推算）"))
       return fail("perfect-world-priority")
     $("library-days").querySelector('[data-day="'+libraryDate(expected[1])+'"]').click()
     if(csdmVisible.length!==1||csdmVisible[0].name!=="renamed")return fail("perfect-world-calendar")
     $("library-period-all").click()
     for(const name of ["match730_9207920090185289740_0.dem","9207920090185289740_1.dem",
       "9207920090185289741_0.dem","9207907284591689740_0.dem","9189905691675807756_0.dem"]){
       const fallback=withLibraryTime({game:"CS2",name,date,modified})
       if(fallback.estimated||fallback.time!==Date.parse(date))return fail("perfect-world-fallback")
     }
     if(perfectWorldTime(entries[0],expected[0]-1)!==null)return fail("perfect-world-future")
     if(withLibraryTime({...entries[2],game:"CSGO"}).time!==Date.parse(modified))return fail("perfect-world-game")
   }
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
   {
     const original=demo,chosen=selected[0],fixture=${JSON.stringify(require("./test-fixture.cjs")())}
     const requests=[],profiles=[]
     const player=fixture.roster[0].id,enemy=fixture.roster[9].id
     fixture.rounds[1].freezeEnd=890
     fixture.events.push({...fixture.events[0],user_steamid:fixture.roster[8].id,user_name:"Second"})
     fixture.events.push({tick:1220,user_steamid:player,attacker_steamid:enemy,weapon:"AWP"})
     fixture.events[5].assister_steamid=player
     globalThis.chrome.runtime={connectNative(){}}
     nativeTransfer=async (command,receive)=>{
       if(command.action==="resolveVersion"){
         profiles.push(command)
         return receive({state:"profile",profile:{ready:true,game:"game-"+command.protocol,hlae:"2.190",plugin:"14168"}})
       }
       if(command.action==="pickDemo")return receive({state:"cancel"})
       if(command.action!=="openCsdmDemo")throw Error(command.action)
       if(!command.timeline)throw Error("No timeline requested")
       requests.push(command.path)
       if(command.path==="fixture-2.dem")throw Error("test failure")
       const converted=command.path==="fixture-12.dem"
       receive({state:"parsing",name:command.path})
       receive({state:"transitionEvents",kind:"shots",rows:[{tick:960,id:player,weapon:"AK-47"},
         ...[785,793,800].map(tick=>({tick,id:fixture.roster[1].id,weapon:"AK-47"}))]})
       receive({state:"transitionEvents",kind:"shots",rows:[{tick:970,id:player,weapon:"AK-47"}]})
       receive({state:"transitionEvents",kind:"damages",rows:[{tick:970,id:player,victim:enemy,damage:55}]})
       receive({state:"transitionEvents",kind:"actions",rows:[{tick:840,id:player,kind:"spawn"},
         {tick:917,id:player,kind:"equip",weapon:"ak47"},{tick:925,id:player,kind:"reload"}]})
       return receive({...fixture,state:"ready",name:command.path,original:command.path,converted,
         path:converted?"converted.dem":command.path,header:{map_name:"de_mirage",network_protocol:converted?14155:14167}})
     }
     location.hash="transition"
     showStudioPage()
     const side=(letter,query)=>$("transition-"+letter).querySelector(query)
     const choose=(letter,name)=>{
       side(letter,".tr-content").hidden?side(letter,".tr-add").click():side(letter,".tr-change").click()
       change("transition-search",name)
       return $("transition-results").firstElementChild
     }
     if($("transition-page").hidden||!$("editor-page").hidden||!$("transition-swap").disabled||
        $("nav-transition").getAttribute("aria-current")!=="page")return fail("transition-route")
     if(choose("a","missing"))return fail("transition-missing")
     change("transition-search","mirage")
     if(!$("transition-picker").open||$("transition-results").childElementCount!==13)return fail("transition-library")
     change("transition-search","FIXTURE-12")
     await $("transition-results").firstElementChild.onclick()
     side("a","input[type=radio]").click()
     if($("transition-picker").open||profiles[0]?.convertedPath!=="converted.dem"||
        side("a",".tr-players").childElementCount!==10||!side("b",".tr-content").hidden)return fail("transition-first")
     await choose("b","fixture-12").onclick()
     side("b",".tr-players label:nth-child(2) input").click()
     if(requests.length!==1||profiles.length!==2||side("a",":checked").value===side("b",":checked").value)
       return fail("transition-cached")
     const lines=$("transition-lines"),[a,b]=lines.children
     const aq=q=>a.querySelector(q),bq=q=>b.querySelector(q)
     const marks=a.querySelectorAll(".tl-track button.tl-kill")
     if(lines.childElementCount!==2||marks.length!==6||marks[0].style.top===marks[1].style.top||
        !aq(".tl-assist")||!aq(".tl-life")||!aq(".tl-round[title*='890']"))return fail("timeline-stacked")
     marks[1].click()
     if(!aq(".tl-selection").textContent.includes("Second")||!aq(".tl-window")||!aq(".tl-local .tl-reload")||
        a.querySelectorAll(".tl-local .tl-shot").length!==2||!aq(".tl-local .tl-hit").title.includes("55")||
        !bq(".tl-local").hidden)return fail("timeline-detail")
     aq(".tl-local .tl-hit").dispatchEvent(new Event("pointerenter"))
     if(!aq(".tl-hint").textContent.includes("Tick 970"))return fail("timeline-hover")
     aq(".tl-in").click()
     if(aq("output").textContent!=="2×"||bq("output").textContent!=="1×")return fail("timeline-zoom")
     aq(".tl-reset").click()
     aq(".tl-round").click()
     if(aq("output").textContent==="1×"||aq("select").value!=="1")return fail("timeline-round")
     const viewport=aq(".tl-scroll")
     viewport.scrollLeft=0
     viewport.setPointerCapture=()=>{}
     for(const [name,x] of [["pointerdown",185],["pointermove",95],["pointerup",95]])
       viewport.dispatchEvent(new PointerEvent(name,{clientX:x,buttons:name==="pointerup"?0:1}))
     if(viewport.scrollLeft<80)return fail("timeline-pan")
     aq(".tl-reset").click()
     aq(".tl-track button.tl-death").click()
     bq(".tl-next").click()
     if($("transition-plan").hidden||$("tp-deathOffset-tick").value!=="1220"||$("tp-lead-tick").value!=="657"||
        !bq(".tl-reference")||$("tp-fit").hidden||!$("tp-save").disabled)return fail("timing-detection")
     $("tp-fit").click()
     if($("tp-save").disabled||$("tp-after-tick").value!=="840"||$("tp-segments").childElementCount!==4)
       return fail("timing-fit")
     change("tp-before-tick","907")
     change("tp-deathOffset-sec","-0.5")
     if($("tp-before-sec").value!=="4.890625"||$("tp-flyOut-tick").value!=="1348")return fail("timing-offset")
     change("tp-lead-tick","")
     if(!$("tp-save").disabled||!$("tp-preview").hidden)return fail("timing-invalid")
     change("tp-lead-tick","670")
     $("tp-reference").value="793"
     $("tp-reference").onchange()
     const originalDownload=download
     let exported
     download=data=>exported=JSON.parse(data)
     $("tp-save").click()
     download=originalDownload
     if(exported?.B.reference.mode!=="manual"||exported.B.handoffTick!==678||exported.B.recording.startTick!==518||
        exported.A.povSampleTick!==1188||exported.A.recording.startTick!==907)return fail("timing-export")
     if(exported.route!=="auto"||exported.entryMode!=="soul"||exported.editHandles?.tailSeconds!==1||exported.editHandles?.headSeconds!==1||
        !$("tp-overlap").textContent.includes("2 秒"))return fail("transition-handle-default")
     change("tp-tail","-1")
     if(!$("tp-save").disabled||!$("tp-test").disabled)return fail("transition-handle-invalid")
     change("tp-tail","0.5")
     change("tp-head","1.2")
     $("tp-unchecked").checked=true
     $("tp-route").value="interior"
     $("tp-route").onchange()
     if($("tp-handles").hidden||!$("tp-unchecked").disabled)return fail("transition-interior-controls")
     if($("tp-preset").hidden||$("tp-preset").value||$("tp-preset").options.length!==3)return fail("transition-map-presets")
     $("tp-preset").value="de_mirage/site-a"
     $("tp-preset").onchange()
     download=data=>exported=JSON.parse(data)
     $("tp-save").click()
     download=originalDownload
     if(exported.routePreset!=="de_mirage/site-a"||exported.route!=="interior")return fail("transition-preset-export")
     const restoreTransfer=nativeTransfer,flights=[]
     nativeTransfer=async(command,receive)=>{
       flights.push(command)
       receive({state:"progress",message:"test"})
       return receive({state:"done",file:"mix_R7_A_R12_B_demoA_demoB.mp4",flight:"mix_flight_R7_A_R12_B_demoA_demoB.mp4"})
     }
     const priorSettings=settings
     settings={...settings,previewFolder:"E:/Preview Export",recordingFolder:"D:/Formal Export"}
     await $("tp-test").onclick()
     $("tp-entry").value="direct"
     $("tp-entry").onchange()
     $("tp-route").value="sky"
     $("tp-route").onchange()
     if(flights[0].plan.route!=="interior"||flights[0].plan.routePreset!=="de_mirage/site-a"||
        !$("tp-preset").hidden||flights[0].sky||flights[0].allowUnchecked||
        !$("tp-handles").hidden||flights[0].plan.editHandles.tailSeconds!==.5||
        flights[0].plan.editHandles.headSeconds!==1.2)return fail("transition-handles")
     settings={...settings,musicVolumes:{snd_musicvolume:.25},grenadeTrail:1.5,showXRay:false,framerate:240,resolution:"1440x1080",encodingPreset:"p1s",crosshairMode:"hidden",
       povMode:"spectator",gameDisplay:"borderless",speed:"0.5",recordAudio:false,playerVoicesEnabled:true,
       feedDuration:22,roundKillFeed:true,feedRedBorder:false}
     await $("tp-record").onclick()
     if(!["1920 × 1080","240 FPS","0.5×","MOV","无声","第一人称观战"].every(v=>$("tp-spec").textContent.includes(v))||
        !$("tp-info").textContent.includes("穿行时隐藏击杀条"))return fail("transition-visible-specs")
     settings=priorSettings
     nativeTransfer=restoreTransfer
     const prev=flights[0].recording,rec=flights[1].recording
     if(prev.framerate!==Math.min(settings.framerate,30)||prev.height!==1080||prev.ffmpegSettings.videoContainer!=="mp4"||
        rec.width!==1440||rec.height!==1080||rec.framerate!==240||rec.speed!==.5||rec.gameDisplay!=="borderless"||
        !rec.stretch||rec.ffmpegSettings.videoCodec!=="prores"||rec.ffmpegSettings.videoContainer!=="mov"||
        rec.crosshair[0]!=="crosshair 0"||rec.povMode!=="spectator"||rec.recordAudio||rec.playerVoicesEnabled||
        rec.showXRay||rec.presentation.musicVolumes.snd_musicvolume!==.25||rec.presentation.grenadeTrail!==1.5||
        rec.feedDuration!==22||rec.feedRedBorder||flights[1].plan.recording||flights[1].plan.studioStartup)
       return fail("transition-capture-settings")
     if(flights.length!==2||flights[0].action!=="recordTransition"||!flights[0].preview||
        flights[0].outputFolder!=="E:/Preview Export"||flights[0].previewSubfolder||
        flights[1].outputFolder!=="D:/Formal Export"||flights[1].previewSubfolder||
        flights[0].plan.entryMode!=="soul"||flights[1].plan.entryMode!=="direct"||
        flights[1].preview||!flights[1].sky||flights[1].plan.route!=="sky"||flights[1].plan.routePreset||
        flights[1].plan.editHandles||flights[1].plan.B.handoffTick!==678||
        flights[1].plan.A.demo.path!=="converted.dem"||!$("tp-progress").textContent.includes("mix_flight_R7_A_R12_B_demoA_demoB.mp4"))
       return fail("transition-capture-request")
     $("tp-reference").value="kill"
     $("tp-reference").onchange()
     if($("tp-lead-tick").value!=="685")return fail("timing-kill")
     $("tp-reset").click()
     if($("tp-preset").value||!$("tp-preset").hidden||$("tp-entry").value!=="soul"||
        $("tp-reference").value!=="auto"||$("tp-before-sec").value!=="5"||$("tp-deathOffset-sec").value!=="0")
       return fail("timing-reset")
     $("transition-swap").click()
     if(!$("transition-plan").hidden||!$("tp-save").disabled)return fail("timing-swap")
     if(lines.firstElementChild!==b||!aq(".tl-local").hidden||aq("button.tl-death")||
        !bq(".tl-selection").textContent.includes("800"))return fail("timeline-swap-roles")
     $("transition-swap").click()
     aq(".tl-next").click()
     aq(".tl-next").click()
     if(!aq(".tl-selection").textContent.includes("Second"))return fail("timeline-next-same-tick")
     if($("transition-plan").hidden||$("tp-delay-tick").value!=="1096")return fail("timing-kill-delay")
     await choose("b","fixture-1.dem").onclick()
     if(lines.childElementCount!==1||!aq(".tl-selection").textContent.includes("Second"))return fail("timeline-preserve")
     if(side("b",":checked")||side("a",":checked").value!==fixture.roster[0].id)return fail("transition-replace")
     const find=side("b","input[type=search]")
     find.value=fixture.roster[9].id
     find.oninput()
     side("b","label:not([hidden]) input").click()
     $("transition-swap").click()
     if(side("a",":checked").value!==fixture.roster[9].id||side("b",":checked").value!==fixture.roster[0].id||
        !side("a",".tr-runtime").textContent.includes("game-14167")||!side("b",".tr-runtime").textContent.includes("game-14155")||
        side("a",".tr-name").textContent!=="fixture-1.dem"||side("a","input[type=search]")!==find)return fail("transition-swap")
     await choose("a","fixture-2.dem").onclick()
     if(!side("a",".tr-progress").textContent.includes("test failure")||side("a",":checked").value!==fixture.roster[9].id)
       return fail("transition-error-preserve")
     side("b",".tr-change").click()
     await $("transition-local").onclick()
     if(side("b",":checked").value!==fixture.roster[0].id)return fail("transition-cancel")
     side("a",".tr-clear").click()
     side("a",".tr-add").click()
     await $("transition-reuse").onclick()
     if(side("a",".tr-name").textContent!=="fixture-12.dem"||side("a",":checked")||requests.length!==3)
       return fail("transition-reuse")
     const [left,right]=["a","b"].map(letter=>choose(letter,"fixture-3.dem").onclick())
     await Promise.all([left,right])
     if(requests.length!==4||["a","b"].some(letter=>side(letter,".tr-name").textContent!=="fixture-3.dem"))
       return fail("transition-concurrent")
     const parse=parseInBrowser
     let separate
     parseInBrowser=async (file,standalone,timeline)=>{separate=standalone&&timeline;return fixture}
     side("a",".tr-change").click()
     await $("transition-file").onchange({target:{files:[new File(["test"],"browser.dem")]}})
     if(!separate||side("a",".tr-name").textContent!=="browser.dem"||side("b",".tr-name").textContent!=="fixture-3.dem")
       return fail("transition-browser-file")
     const mock=nativeTransfer
     let uploaded=false,wasm=false
     nativeTransfer=async (request,receive)=>{
       if(request.action==="importDemo"&&request.timeline){
         uploaded=true
         receive({state:"analyzing"})
         return receive({...fixture,state:"ready",name:"cache.dem",path:"cache.dem"})
       }
       if(request.action==="pickDemo"&&request.timeline){
         receive({state:"browserChunk",chunk:"AQID"},{postMessage(){}})
         return receive({state:"browserReady",name:"fallback.dem",path:"fallback.dem"})
       }
       return mock(request,receive)
     }
     parseInBrowser=async()=>{throw Error("EntityNotFound")}
     await $("transition-file").onchange({target:{files:[new File(["test"],"official.dem")]}})
     if(!uploaded||side("a",".tr-name").textContent!=="official.dem")return fail("transition-fallback-native")
     parseInBrowser=async (blob,standalone,timeline)=>{wasm=blob.size===3&&standalone&&timeline;return fixture}
     side("b",".tr-change").click()
     await $("transition-local").onclick()
     if(!wasm||side("b",".tr-name").textContent!=="fallback.dem")return fail("transition-fallback-wasm")
     parseInBrowser=parse
     location.hash="edit"
     showStudioPage()
     globalThis.chrome.runtime=runtime
     if(!$("transition-page").hidden||demo!==original||selected[0]!==chosen)return fail("transition-isolation")
   }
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
   if(control("feedComposite")||control("feedKeepAlpha")||settings.feedDuration!==3000||
      !settings.feedRedBorder||!settings.concatenateSequences)return fail("native-feed-default")
   change("feed-duration",12)
   toggle("feedRedBorder")
   toggle("concatenateSequences")
   const nativeJobs=playerJobs("fixture.dem",selected,new Set([chosenId]),settings,null,64,demo.clips,demo.events)
   const nativeJob=recordDemoCommand(demo,demo.profile,nativeJobs,settings).jobs[0],seq=nativeJob.sequences[0]
   if(nativeJob.studioFeed||nativeJob.concatenateSequences||seq.deathNoticesDuration!==12||
      !seq.playersOptions[0].showKill||seq.playersOptions[0].highlightKill)return fail("native-feed-options")
   change("feed-duration",3000)
   toggle("feedRedBorder")
   toggle("concatenateSequences")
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
   if(settings.useCsdmLaunch||settings.launchArgs!=="-worldwide -insecure"||
      $("launch-args").value!==settings.launchArgs)return fail("launch-default")
   fill({...settings,useCsdmLaunch:true,launchArgs:""})
   if(collect().useCsdmLaunch||collect().launchArgs!==DEFAULTS.launchArgs)return fail("launch-migrate")
   control("useCsdmLaunch").click()
   change("launch-args","-console")
   const picker=$("launch-cfg-file"),pickButton=$("launch-cfg-pick")
   let openedCfgPicker=false
   const openCfg=picker.click
   picker.click=()=>{openedCfgPicker=true}
   pickButton.click()
   picker.click=openCfg
   if(!openedCfgPicker||!picker.hidden||$("launch-cfg-name").textContent!=="未选择 CFG")return fail("launch-cfg-picker")
   await picker.onchange({target:{value:"startup.txt",files:[new File(["echo reco"],"startup.txt")]}})
   if(settings.launchCfg||!$("launch-cfg-status").classList.contains("warn"))return fail("launch-cfg-invalid")
   const beforeImportCfg=settings
   const audioCfg="volume 0.49; snd_musicvolume 0.36; snd_mvp_volume 0.09; snd_tensecondwarning_volume 0.04; snd_roundend_volume_casual 0.25; snd_mute_mvp_music_live_players 1; spec_show_xray 1; mp_display_kill_assists 0; sv_grenade_trajectory_time_spectator 3.5; cl_crosshairsize 2.5; mirv_streams record fps 120; mirv_streams record startMovieWav 1"
   await picker.onchange({target:{value:"audio.cfg",files:[new File([audioCfg],"audio.cfg")]}})
   if($("gain-mvp").value!=="30"||$("gain-volume").value!=="70"||$("gain-snd_musicvolume").value!=="60"||
      !$("mute-mvp").checked||settings.framerate!==120||!settings.showXRay||settings.showAssists||
      settings.grenadeTrail!==3.5||settings.crosshairSize!==2.5||settings.crosshairMode!=="cfg")return fail("cfg-sync")
   change("music-mode","_casual")
   if($("gain-roundend").value!=="50")return fail("cfg-music-mode")
   change("music-mode","")
   $("music-mute").click()
   if(settings.musicVolumes.snd_musicvolume!==0)return fail("cfg-music-mute")
   $("music-mute").click()
   control("showXRay").click()
   change("gain-mvp",50)
   $("gain-mvp").dispatchEvent(new Event("change",{bubbles:true}))
   fill(JSON.parse(JSON.stringify(settings)))
   const importedJobs=playerJobs("fixture.dem",selected,new Set([chosenId]),settings,null,64,demo.clips,demo.events)
   const importedCommand=recordDemoCommand(demo,demo.profile,importedJobs,settings)
   const afterImport=importedCommand.jobs[0].studioPresentation
   if(afterImport.musicVolumes.snd_musicvolume!==.36||afterImport.musicVolumes.snd_mvp_volume!==.25||
      afterImport.grenadeTrail!==0||importedCommand.jobs[0].sequences[0].showXRay||
      atob(importedCommand.studioStartup.launchCfg)!==audioCfg)return fail("cfg-manual-override")
   $("launch-cfg-apply").click()
   if(settings.musicVolumes.snd_mvp_volume!==.09||!settings.showXRay||settings.grenadeTrail!==3.5)return fail("cfg-reapply")
   fill(beforeImportCfg)
   applySettings(beforeImportCfg)
   const launchCfg=new File(["echo reco"],"startup.cfg")
   await picker.onchange({target:{value:launchCfg.name,files:[launchCfg]}})
   if(settings.launchCfgName!==launchCfg.name||atob(settings.launchCfg)!=="echo reco"||
      $("launch-cfg-name").textContent!==launchCfg.name||!pickButton.textContent.includes("更换 CFG"))return fail("launch-cfg")
   await runJobs(true)
   if(!command.studioStartup.useCsdmLaunch||command.studioStartup.launchArgs!=="-console"||
      atob(command.studioStartup.launchCfg)!=="echo reco")return fail("launch-record-message")
   $("launch-cfg-clear").click()
   if(settings.launchCfg||settings.launchCfgName||document.activeElement!==pickButton)return fail("launch-cfg-clear")
   if(!sawLibraryRecording||$("library-record").dataset.state!=="done"||
      !$("library-record-detail").textContent.includes("已完成 1 名玩家"))return fail("library-recording-status")
   if(command?.jobs.length!==1||command.jobs[0].roundCuts.length!==1||command.jobs[0].roundCuts[0].startTick!==872
      ||command.steam!==true||command.steamExe!==steamExe)return fail("record")
   if(command.jobs[0].studioFeed||!command.jobs[0].concatenateSequences)return fail("native-merged")
   const videoJob=command.jobs[0]
   if(videoJob.sequences[0].deathNoticesDuration!==3000||videoJob.studioNames.clips[0].kills!==3||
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
   if(!recordingCard.previousElementSibling.contains($("work"))||!$("picker").closest(".clip-column")||
      !$("picker-placeholder").hidden||!document.querySelector(".cuts").contains($("clip-picker"))||
      $("workbench-demos")||$("preview"))return fail("workbench-card-order")
   const workBounds=recordingCard.getBoundingClientRect(),clipBounds=$("picker").closest(".clip-column").getBoundingClientRect()
   const parameterBounds=$("settings").closest("aside").getBoundingClientRect()
   if((innerWidth>860&&(clipBounds.left<workBounds.right||Math.abs(parameterBounds.right-clipBounds.right)>1||
       clipBounds.width<workBounds.width||clipBounds.bottom>$("record-history").getBoundingClientRect().top||
       $("record-history").getBoundingClientRect().bottom>parameterBounds.top))||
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
   if(command.jobs.length!==1||command.jobs[0].outputFileName!==chosenId||command.jobs[0].studioPov!=="native"||command.jobs[0].studioPovHud!=="center"||
     command.jobs[0].studioNativeInfo||command.jobs[0].studioEncoding.badge)return fail("native POV preview")
   if(command.outputFolder!=="E:/Preview Export"||command.previewSubfolder||
     command.jobs[0].width!==1920||command.jobs[0].height!==1080||command.jobs[0].framerate!==30||
     command.jobs[0].ffmpegSettings.videoContainer!=="mp4"||command.jobs[0].ffmpegSettings.audioBitrate!==96||
     command.jobs[0].studioEncoding.audioSampleRate!==24000||command.jobs[0].studioFeed||
     !command.jobs[0].sequences[0].playersOptions[0].highlightKill)return fail("preview-recording")
   demo.profile={ready:true}
   await runJobs(true)
   if(command.jobs[0].studioPov!=="spectator")return fail("old client fallback")
   if(command.outputFolder!=="D:/Formal Export"||command.previewSubfolder||
     command.jobs[0].width!==3840||command.jobs[0].studioFeed)return fail("formal-recording")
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
   $("none").click()
   loadFavorites([otherPlayer.id,topPlayer.id],{
     [topPlayer.id]:{name:"旧手填昵称",uses:4}
   })
   if(chosenId!==topPlayer.id||recordTargets().length!==1)return fail("single-favorite")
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
      !["awpy-data","cs-demo-analyzer","SteamCMD","DepotDownloader","ffmpeg.org","licenses/wasm-notices.txt","licenses/demoparser2-MIT.txt"]
        .every(url=>[...$("project-credits").querySelectorAll("a")].some(link=>link.href.includes(url)))||
      !$("project-credits").querySelector("details").textContent.includes("TakeSense")||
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
   const unsupported=["favoritePlayers","feedDuration","stripPlatformTags","useCsdmLaunch","launchArgs","launchCfg","launchCfgName"]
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
   const historyFixture=demo
   historyFixture.sourceKey="abc"
   $("players").children[0].click()
   const activePlayer=chosenId
   const calls=[]
   chrome.runtime.connectNative=()=>{}
   nativeTransfer=async(q,receive)=>{
     calls.push(q)
     if(q.action==="recordingHistory")for(const [kind,name] of [
       ["clip","clip.mp4"],["flight","mix_flight_R2_A_R3_B_demoA_demoB.mp4"],
       ["review","mix_R2_A_R3_B_demoA_demoB.mp4"],["transition","preview.mp4"]
     ]){
       const source={key:"abc",steamId:activePlayer,player:"A",name:"demo-a",rounds:[2,3]}
       receive({state:"recordingItem",id:kind,kind,created:"2026-12-31T00:00:00Z",name,linked:true,
         preview:kind==="clip",sources:kind==="clip"?[source]:[source,{...source,key:"def",name:"demo-b"}]})
     }
     return receive({state:"historyDone"})
   }
   recordingHistory.load(historyFixture)
   await recordingHistory.refresh(true)
   const rail=$("history-track")
   const reviews=Array.from($("history-files").querySelectorAll(".history-entry strong"))
     .filter(title=>title.textContent.includes("转场参考片"))
   if(reviews.length!==2)return fail("history-transition-review-names")
   if(rail.querySelectorAll('[data-lane="预览"]').length!==2||rail.querySelectorAll('[data-lane="转场"]').length!==2||
      !$("history-files").textContent.includes("～")||!$("history-files").textContent.includes("demo-b"))return fail("history-lanes")
   $("players").children[1].click()
   if(rail.querySelector('[data-lane="预览"],[data-lane="转场"]')||$("history-files").children.length)
     return fail("history-player-filter")
   $("players").children[0].click()
   rail.querySelector('[data-lane="转场"]').click()
   await $("history-files").querySelector(".history-entry .ghost").onclick()
   if(calls.at(-1).action!=="playRecording"||calls.at(-1).id!=="flight")return fail("history-play")
   await $("history-files").querySelector(".history-entry .plain").onclick()
   if(!calls.some(q=>q.action==="toggleRecordingLink"&&q.detached))return fail("history-detach")
   fetch("result?ok")
 },100)</script>`)
 }else fs.createReadStream(file==="test.dem"?"demoparser/src/parser/test_demo.dem":"studio/"+file).pipe(res)
})
server.listen(0,"127.0.0.1",()=>{
process.exitCode=1
child=cp.spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless","--window-size=1440,980","--no-first-run","--user-data-dir="+fs.mkdtempSync(path.join(os.tmpdir(),"studio-")),"http://127.0.0.1:"+server.address().port+"/index.html"],{windowsHide:true,timeout:12000})
child.on('exit',()=>server.close())
child.stderr.on('data',b=>{if(b.toString().includes("CONSOLE"))console.log(b.toString())})
})
