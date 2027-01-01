// Match the player and round on the same side of a linked transition.
const recordingHistory=(()=>{
  const panel=$("record-history"),track=$("history-track"),labels=$("history-labels")
  const files=$("history-files"),scroll=$("history-scroll"),status=$("history-status")
  const types={clip:"镜头",transition:"转场",review:"转场参考片",flight:"独立运镜",A:"转出素材",B:"转入素材"}
  let lastPlayer,current,key,items=[],zoom=1,selection,pending=false,serial=0,signature=""
  const player=()=>current===demo?chosenId:null
  const linkedTo=s=>(s.key===key||s.checksum===key)&&(!player()||s.steamId===player())
  const visibleFiles=()=>items.filter(item=>item.sources.some(linkedTo))
  const belongs=(item,r)=>item.sources.some(s=>linkedTo(s)&&s.rounds.includes(r))
  const laneOf=item=>item.kind==="clip"?(item.preview?"预览":"正式"):"转场"
  const title=item=>(item.preview?"预览":"正式")+" · "+(item.kind==="transition"&&item.name==="preview.mp4"?"转场参考片":types[item.kind])+" · "+
    item.sources.map(s=>[s.player,s.rounds.map(r=>"R"+r).join("、"),s.name].join(" · ")).join(" ～ ")
  const time=tick=>{
    const seconds=Math.floor(tick/(current.detected||64))
    return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")
  }
  function describe(){
    files.replaceChildren()
    const matches=visibleFiles()
    const subset=matches.filter(r=>!selection||belongs(r,selection.round)&&(!selection.lane||laneOf(r)===selection.lane))
    const missing=matches.filter(r=>!r.linked&&!r.detached).length
    status.textContent=matches.length?"已录制 · "+matches.length+" 个文件"+(missing?" · "+missing+" 个文件待找回":"")+
      (selection?" · R"+selection.round+" "+(selection.lane||"全部")+" · "+subset.length+" 个文件":" · 选择回合查看对应文件"):
      player()?"这名玩家暂无录制文件。":"尚无录制记录。完成录制后，文件将按回合显示。"
    if(selection){
      const reset=node(files,"button","查看全部文件")
      reset.className="plain"
      reset.onclick=()=>{selection=null;draw()}
    }
    for(const item of subset){
      const row=node(files,"div","")
      row.className="history-entry"
      const info=node(row,"div","")
      const summary=node(info,"strong",title(item))
      summary.title=summary.textContent
      const name=node(info,"small",new Date(item.created).toLocaleString()+" · "+item.name)
      name.title=item.path
      if(item.kind!=="clip"){
        const link=node(row,"button",item.detached?"恢复关联":"断开关联")
        link.className="plain"
        link.title="同时更新转场两端的关联，保留视频和录制历史"
        link.onclick=()=>action("toggleRecordingLink",item,link)
      }
      const play=node(row,"button",item.linked?"播放":item.detached?"已断开":"待找回")
      play.className="ghost"
      play.disabled=!item.linked
      play.title=item.linked?"用系统播放器打开 "+item.path:"原位置 "+item.path
      play.onclick=()=>action("playRecording",item,play)
    }
  }
  // Models depend only on the imported Demo, not on trim settings or zoom.
  const models=new Map()
  function lane(name,height){
    const row=node(track,"div","")
    row.className="tl-lane"
    const label=node(labels,"span",name)
    row.style.height=label.style.height=height+"px"
    return row
  }
  function drawPlayer(id,width,limit){
    if(!models.has(id))models.set(id,transitionPlayerData(current,id))
    const model=models.get(id),name=model.name||id
    const clips=shotRows.filter(row=>row.clip.id===id)
    const fraction=t=>100*t/limit+"%"
    const shots=lane(name,36)
    labels.lastChild.className="history-player"
    labels.lastChild.title=name+" · "+id+" · "+clips.length+" 个镜头"
    shots.classList.add("history-shots")
    for(const row of clips){
      const c=row.clip
      const pixels=(c.endTick-c.startTick)/limit*width
      const bar=row.bar=node(shots,"button",pixels>32?c.kills.length+"K":"")
      bar.className="history-clip"
      bar.classList.toggle("current",inspectedShot===row)
      bar.style.left=fraction(c.startTick)
      bar.style.width=fraction(c.endTick-c.startTick)
      bar.style.maxWidth=fraction(limit-c.startTick)
      bar.title=shotTitle(c)
      bar.setAttribute("aria-label","录制 "+bar.title)
      bar.setAttribute("aria-pressed",String(row.checked))
      bar.onclick=()=>{
        if(busy)return
        inspectShot(row,"timeline")
        markClip(row,!row.checked)
        syncClips()
      }
    }
    const lives=lane("存活",18)
    for(const life of model.lives){
      const el=node(lives,"span","")
      el.className=life.estimated?"tl-life estimated":"tl-life"
      el.style.left=fraction(life.start)
      el.style.width=fraction(life.end-life.start)
      el.title=name+" · R"+life.round+" · 存活"+(life.estimated?"（起点估算）":"")+" · Tick "+life.start+" – "+life.end
    }
    for(const kind of ["kill","death","assist"]){
      const items=model.markers.filter(e=>e.kind===kind)
      const {positions,height}=timelinePositions(items,0,limit,width,20)
      const row=lane(timelineNames[kind]+" "+items.length,height)
      for(const {left,level,e} of positions){
        const marker=node(row,"button",timelineSymbols[kind])
        marker.className="tl-event tl-"+kind
        marker.style.left=left+"px"
        marker.style.top=4+level*20+"px"
        marker.title=name+" · "+timelineDescription(e,time)
        marker.setAttribute("aria-label",marker.title)
        marker.onclick=()=>{
          const shot=clips.find(r=>r.clip.round===e.round)
          inspectShot(shot,"timeline")
          $("history-event").hidden=false
          $("event-summary").textContent=marker.title
          const list=$("event-actions")
          list.replaceChildren()
          const nearby=model.events.filter(a=>a.bounds===e.bounds&&a.tick>=e.tick-5*model.rate&&a.tick<=e.tick+3*model.rate)
          for(const action of nearby)node(list,"li",timelineDescription(action,time))
        }
      }
    }
  }
  function draw(){
    if(!current)return
    if(player()!==lastPlayer){selection=null;lastPlayer=player()}
    const limit=current.limit||Math.max(1,...current.clips.map(c=>c.endTick),...current.events.map(e=>e.tick||0))
    const rounds=(current.rounds||[]).filter(r=>Number.isFinite(r.start)&&r.start<limit).sort((a,b)=>a.start-b.start)
    if(!rounds.length)for(const c of [...current.clips].sort((a,b)=>a.startTick-b.startTick))
      if(!rounds.some(r=>r.round===c.round))rounds.push({round:c.round,start:c.startTick})
    track.replaceChildren()
    labels.replaceChildren()
    scroll.classList.toggle("zoomed",zoom>1)
    track.style.width=100*zoom+"%"
    $("history-zoom").textContent=zoom+"×"
    $("history-out").disabled=zoom<=1
    $("history-in").disabled=zoom>=32
    const width=track.clientWidth
    for(const name of ["时间","回合","玩家","预览","正式","转场"]){
      if(name==="玩家"){
        if(player())drawPlayer(player(),width,limit)
        continue
      }
      const row=lane(name,name==="时间"?26:38)
      if(name==="时间"){
        const rate=current.detected||64
        const seconds=limit/rate/Math.max(1,width/76)
        const step=([1,2,5,10,15,30,60,120,180,300,600,900,1800,3600].find(t=>t>=seconds)||Math.ceil(seconds))*rate
        for(let t=0;t<limit&&width*(1-t/limit)>=40;t+=step)node(row,"small",time(t)).style.left=100*t/limit+"%"
        continue
      }
      for(const [i,r] of rounds.entries()){
        const end=Math.min(limit,rounds[i+1]?.start??limit)
        const list=items.filter(item=>belongs(item,r.round)&&(name==="回合"||name===laneOf(item)))
        if(name!=="回合"&&!list.length)continue
        const pixels=(end-r.start)*width/limit
        const label=name==="回合"?"R"+r.round:(name==="转场"?"～":"")+list.length
        const cell=node(row,"button",pixels>24?label:pixels>15?String(name==="回合"?r.round:list.length):"")
        cell.className="tl-round"
        cell.dataset.lane=name
        cell.classList.toggle("missing",list.length>0&&!list.some(x=>x.linked))
        cell.style.left=100*r.start/limit+"%"
        cell.style.width=100*(end-r.start)/limit+"%"
        cell.title="R"+r.round+" · "+time(r.start)+" · "+name+" · "+list.length+" 个文件"
        cell.setAttribute("aria-label",cell.title)
        const filter=name==="回合"?null:name
        cell.setAttribute("aria-pressed",String(selection?.round===r.round&&selection.lane===filter))
        cell.onclick=()=>{
          selection=cell.getAttribute("aria-pressed")==="true"?null:{round:r.round,lane:filter}
          for(const b of track.querySelectorAll(".tl-round"))b.setAttribute("aria-pressed",String(!!selection&&b===cell))
          describe()
        }
      }
    }
    describe()
  }
  async function action(action,item,button){
    const target=current,caption=button.textContent
    button.disabled=true
    button.textContent=action==="playRecording"?"核对指纹…":"更新中…"
    try{
      await nativeTransfer({action,key,id:item.id,detached:!item.detached},msg=>msg.state==="historyDone"?true:undefined)
      if(current===target&&action==="toggleRecordingLink")await refresh(true)
    }catch(e){if(current===target)status.textContent=e.message}
    finally{button.disabled=false;button.textContent=caption}
  }
  async function refresh(force=false){
    if(!current||!key||!globalThis.chrome?.runtime?.connectNative||pending&&!force)return
    const token=++serial,rows=[]
    pending=$("history-sync").disabled=true
    try{
      await nativeTransfer({action:"recordingHistory",key},msg=>{
        if(msg.state==="recordingItem")rows.push(msg)
        if(msg.state==="historyDone")return true
      })
      if(token!==serial)return
      rows.sort((a,b)=>b.created.localeCompare(a.created))
      const next=JSON.stringify(rows)
      if(force||signature!==next){
        signature=next
        items=rows
        draw()
      }
    }catch(e){if(token===serial)status.textContent="读取录制历史失败 · "+e.message}
    finally{if(token===serial)pending=$("history-sync").disabled=false}
  }
  function load(data){
    ++serial
    models.clear()
    current=data
    items=[]
    signature=""
    zoom=1
    selection=null
    pending=false
    panel.hidden=!data
    key=data?.sourceKey||data?.header.checksum
    $("history-sync").disabled=!key||!globalThis.chrome?.runtime?.connectNative
    if(!data){
      for(const el of [track,labels,files,$("event-actions")])el.replaceChildren()
      return
    }
    scroll.scrollLeft=0
    draw()
    if($("history-sync").disabled)status.textContent="需要本机助手和有效的 Demo 标识才能恢复录制历史。"
    else refresh()
  }
  function scale(n,x=scroll.clientWidth/2){
    const pos=(scroll.scrollLeft+x)/zoom
    zoom=Math.min(32,Math.max(1,n))
    draw()
    scroll.scrollLeft=pos*zoom-x
  }
  $("history-in").onclick=()=>scale(zoom*2)
  $("history-out").onclick=()=>scale(zoom/2)
  $("history-fit").onclick=()=>scale(1)
  $("history-sync").onclick=()=>refresh(true)
  scroll.addEventListener("wheel",e=>{
    if(!e.deltaY||e.ctrlKey||e.shiftKey||zoom===1&&e.deltaY>0||zoom===32&&e.deltaY<0)return
    e.preventDefault()
    scale(e.deltaY<0?zoom*2:zoom/2,e.clientX-scroll.getBoundingClientRect().left)
  },{passive:false})
  let drag,moved=false
  scroll.onpointerdown=e=>{
    moved=false
    if(zoom>1&&e.pointerType!=="touch"&&e.button===0)drag={x:e.clientX,left:scroll.scrollLeft,id:e.pointerId}
  }
  scroll.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id||!(e.buttons&1)||!moved&&Math.abs(drag.x-e.clientX)<4)return
    moved=true
    scroll.setPointerCapture(e.pointerId)
    scroll.scrollLeft=drag.left+drag.x-e.clientX
  }
  scroll.onpointerup=scroll.onpointercancel=scroll.onlostpointercapture=()=>{drag=null}
  scroll.addEventListener("click",e=>{if(moved&&e.detail){e.stopPropagation();moved=false}},true)
  let width
  new ResizeObserver(()=>{
    if(current&&scroll.clientWidth&&width!==scroll.clientWidth){width=scroll.clientWidth;draw()}
  }).observe(scroll)
  const visible=()=>current&&!document.hidden&&!$("editor-page").hidden
  window.addEventListener("focus",()=>{if(visible())refresh()})
  window.addEventListener("hashchange",()=>{if(visible())refresh()})
  setInterval(()=>{if(visible()&&!busy&&items.length)refresh()},15000)
  return {load,refresh,update(){if(current&&current===demo)draw()}}
})()
