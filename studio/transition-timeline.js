const timelineNames={kill:"击杀",death:"死亡",assist:"助攻",shot:"开火",use:"使用",hit:"命中",hurt:"受伤",
  reload:"换弹",equip:"装备",switch:"切枪",spawn:"出生",disconnect:"断开连接"}
const timelineSymbols={kill:"●",death:"×",assist:"◆",shot:"│",use:"◇",hit:"▲",hurt:"▼",reload:"↻",equip:"○",switch:"⇄",spawn:"＋",disconnect:"×"}
function timelineDescription(e,time){
  const label=timelineNames[e.kind]
  return ["R"+e.round,time(e.tick),"Tick "+e.tick,label+(e.other?" "+e.other:""),
    e.previous?e.previous+" → "+e.weapon:e.weapon,
    e.source.headshot?"爆头":"",e.source.assistedflash&&e.kind==="assist"?"闪光助攻":"",
    e.source.damage!=null?e.source.damage+" 伤害":"",e.source.health!=null?"剩余 "+e.source.health+" HP":""].filter(Boolean).join(" · ")
}
function timelinePositions(items,from,to,width,size){
  const ends=[],positions=[]
  for(const e of items){
    const left=Math.max(0,Math.min(width-size,(e.tick-from)/(to-from)*width-size/2))
    let level=ends.findIndex(x=>x<=left)
    if(level<0)level=ends.length
    ends[level]=left+size
    positions.push({left,level,e})
  }
  return {positions,height:Math.max(1,ends.length)*size+8}
}

function transitionTimeline(model,onSelect){
  const root=document.createElement("section")
  root.className="panel tl-panel"
  root.append($("transition-line").content.cloneNode(true))
  const get=selector=>root.querySelector(selector)
  const scroll=get(".tl-scroll"),track=get(".tl-track"),labels=get(".tl-labels")
  const local=get(".tl-local"),jump=get("select"),hint=get(".tl-hint")
  const {limit,rate,rounds,lives,markers,events}=model
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
  const time=tick=>{
    const seconds=Math.floor(tick/rate)
    return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")
  }
  const fraction=tick=>100*tick/limit+"%"
  let role,selected=null,reference=null,zoom=1,allowed=[],drag,ignoreClick=false,renderedWidth=0
  const guidance="悬停查看详情 · 滚轮缩放，放大后左右拖动 · 点击回合放大"
  const describe=e=>timelineDescription(e,time)
  function tip(el,text){
    el.title=text
    el.onpointerenter=el.onfocus=()=>{hint.textContent=text}
    el.onpointerleave=el.onblur=()=>{hint.textContent=guidance}
  }
  function band(parent,cls,start,end){
    const el=node(parent,"span","")
    el.className=cls
    el.style.left=fraction(start)
    el.style.width=fraction(end-start)
    return el
  }
  function lane(parent,legend,name,height){
    const row=node(parent,"div","")
    row.className="tl-lane"
    const label=node(legend,"span",name)
    label.style.height=row.style.height=height+"px"
    return row
  }
  function ticks(parent,legend,from,to,width,detail){
    const ruler=lane(parent,legend,detail?"相对":"时间",25)
    const interval=(to-from)/rate/Math.max(1,width/72)
    const step=([.25,.5,1,2,5,10,15,30,60,120,300,600,900,1800,3600].find(v=>v>=interval)||Math.ceil(interval))*rate
    const zero=detail?selected.tick:0
    for(let t=zero+Math.ceil((from-zero)/step)*step;t<to;t+=step){
      const sec=(t-zero)/rate
      const x=(t-from)/(to-from)
      if(width*(1-x)<40)continue
      const mark=node(ruler,"small",detail?(sec>0?"+":"")+Number(sec.toFixed(2))+"s":time(t))
      mark.style.left=x*100+"%"
    }
  }

  // Allocate a new row only when the actual hit targets would overlap.
  function points(parent,legend,name,items,from,to,width,detail){
    const size=detail?14:20
    const {positions,height}=timelinePositions(items,from,to,width,size)
    const row=lane(parent,legend,name,height)
    for(const {left,level,e} of positions){
      const selectable=allowed.includes(e)
      const el=node(row,selectable?"button":"span",timelineSymbols[e.kind])
      el.className="tl-event tl-"+e.kind
      if(detail&&(e.kind==="shot"||e.kind==="use")){
        el.dataset.tick=e.tick
        el.classList.toggle("tl-reference",role===1&&reference===e.tick)
      }
      el.style.left=left+"px"
      el.style.top=4+level*size+"px"
      const text=describe(e)
      tip(el,text)
      el.setAttribute("aria-label",text)
      if(selectable){
        el.setAttribute("aria-pressed",String(e===selected))
        el.onclick=()=>select(e)
      }else{
        el.tabIndex=0
        el.setAttribute("role","img")
      }
    }
  }
  function localWindow(){
    const {tick,bounds}=selected
    return [Math.max(bounds.start,tick-5*rate),Math.min(bounds.end,tick+3*rate)]
  }
  function drawLocal(){
    const expanded=local.querySelector("details")?.open
    local.hidden=!selected
    local.replaceChildren()
    if(!selected)return
    const [from,to]=localWindow()
    if(to<=from)return
    const info=node(local,"div","")
    info.className="line tl-local-header"
    node(info,"strong","局部时间轴")
    node(info,"small",time(from)+" – "+time(to)+" · Tick "+from+" – "+to)
    const chart=node(local,"div","")
    chart.className="tl-chart"
    const legend=node(chart,"div",""),body=node(chart,"div","")
    legend.className="tl-labels"
    body.className="tl-track"
    const width=body.clientWidth
    const nearby=events.filter(e=>e.bounds===selected.bounds&&e.tick>=from&&e.tick<=to)
    ticks(body,legend,from,to,width,true)
    for(const [title,kinds] of [["事件",["kill","death","assist"]],["射击",["shot","use"]],
      ["伤害",["hit","hurt"]],["动作",["equip","switch","reload","spawn","disconnect"]]]){
      points(body,legend,title,nearby.filter(e=>kinds.includes(e.kind)),from,to,width,true)
    }
    const line=node(body,"div","")
    line.className="tl-cursor"
    line.style.left=100*(selected.tick-from)/(to-from)+"%"
    const records=node(local,"details","")
    records.open=!!expanded
    node(records,"summary","逐条查看 "+nearby.length+" 条记录 · ▲ 命中　▼ 受伤　↻ 换弹　⇄ 切枪")
    const list=node(records,"ol","")
    for(const e of nearby)node(list,"li",describe(e))
  }
  function draw(includeLocal=true){
    if(!scroll.clientWidth)return
    renderedWidth=scroll.clientWidth
    const width=renderedWidth*zoom
    track.style.width=width+"px"
    track.replaceChildren()
    labels.replaceChildren()
    ticks(track,labels,0,limit,width,false)
    const roundLane=lane(track,labels,"回合",32)
    for(const r of rounds){
      const el=node(roundLane,"button",(r.end-r.start)/limit*width>24?"R"+r.round:"")
      el.style.left=fraction(r.start)
      el.style.width=fraction(r.end-r.start)
      el.className="tl-round"
      if(r.freezeEnd!=null)el.style.setProperty("--freeze",100*(r.freezeEnd-r.start)/Math.max(1,r.end-r.start)+"%")
      const text="R"+r.round+" · "+time(r.start)+" – "+time(r.end)+(r.freezeEnd!=null?" · 冻结结束 Tick "+r.freezeEnd:"")
      tip(el,text)
      el.setAttribute("aria-label",text)
      el.onclick=()=>goRound(r)
    }
    const alive=lane(track,labels,"存活",17)
    for(const life of lives){
      const el=band(alive,"tl-life",life.start,life.end)
      el.classList.toggle("estimated",life.estimated)
      tip(el,"R"+life.round+" · 存活"+(life.estimated?"（起点估算）":"")+" · Tick "+life.start+" – "+life.end)
    }
    for(const kind of ["kill","death","assist"]){
      const items=markers.filter(e=>e.kind===kind)
      points(track,labels,timelineNames[kind]+" "+items.length,items,0,limit,width,false)
    }
    if(selected){
      const [a,b]=localWindow()
      band(track,"tl-window",a,b)
      band(track,"tl-cursor",selected.tick,selected.tick)
    }
    if(includeLocal)drawLocal()
  }
  function center(tick){scroll.scrollLeft=scroll.clientWidth*(zoom*tick/limit-.5)}
  function scale(value,x=scroll.clientWidth/2){
    const pos=(scroll.scrollLeft+x)/zoom
    zoom=clamp(value,1,64)
    get("output").textContent=Number(zoom.toFixed(1))+"×"
    get(".tl-out").disabled=zoom<=1
    get(".tl-in").disabled=zoom>=64
    draw(false)
    scroll.scrollLeft=pos*zoom-x
  }
  function goRound(r){
    jump.value=String(r.round)
    scale(Math.max(1,Math.floor(limit/Math.max(1,r.end-r.start)*.85)))
    center((r.start+r.end)/2)
  }
  function select(e,focus=true){
    selected=e
    onSelect(e)
    const index=allowed.indexOf(selected)
    get(".tl-prev").disabled=index<=0
    get(".tl-next").disabled=index>=allowed.length-1
    get(".tl-clear").hidden=!selected
    get(".tl-selection").textContent=selected?describe(selected):allowed.length?
      role===0?"选择一次击杀或死亡作为转出点":"选择一次击杀作为转入点":
      role===0?"该玩家没有击杀或死亡记录":"该玩家没有可选击杀，请更换玩家"
    hint.textContent=guidance
    jump.value=selected?String(selected.round):""
    draw()
    if(selected&&focus){
      center(selected.tick)
      track.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
    }
  }
  jump.add(new Option("定位回合",""))
  for(const r of rounds)jump.add(new Option("R"+r.round+" · "+time(r.start),r.round))
  jump.onchange=()=>{if(jump.value)goRound(rounds.find(r=>String(r.round)===jump.value))}
  get(".tl-reset").onclick=()=>{jump.value="";scale(1)}
  get(".tl-in").onclick=()=>{scale(zoom*2);if(selected)center(selected.tick)}
  get(".tl-out").onclick=()=>scale(zoom/2)
  get(".tl-clear").onclick=()=>select(null)
  get(".tl-prev").onclick=()=>select(allowed[allowed.indexOf(selected)-1])
  get(".tl-next").onclick=()=>select(allowed[allowed.indexOf(selected)+1])
  scroll.addEventListener("wheel",e=>{
    if(!e.deltaY||e.ctrlKey||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return
    if(zoom===1&&e.deltaY>0||zoom===64&&e.deltaY<0)return
    e.preventDefault()
    scale(zoom*(e.deltaY>0 ? .8 : 1.25),e.clientX-scroll.getBoundingClientRect().left)
  },{passive:false})
  scroll.onpointerdown=e=>{
    ignoreClick=false
    if(zoom>1&&e.button===0&&e.pointerType!=="touch")drag={x:e.clientX,left:scroll.scrollLeft,id:e.pointerId}
  }
  scroll.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId||!(e.buttons&1))return
    if(!ignoreClick&&Math.abs(drag.x-e.clientX)<4)return
    ignoreClick=true
    scroll.setPointerCapture(e.pointerId)
    scroll.scrollLeft=drag.left+drag.x-e.clientX
  }
  scroll.onpointerup=scroll.onpointercancel=scroll.onlostpointercapture=()=>{drag=null}
  scroll.addEventListener("click",e=>{if(ignoreClick&&e.detail){e.stopPropagation();ignoreClick=false}},true)
  const resize=new ResizeObserver(()=>{if(scroll.clientWidth!==renderedWidth)draw()})
  resize.observe(scroll,{box:"border-box"})
  return {root,destroy(){resize.disconnect();root.remove()},setReference(tick){
    if(reference===tick)return
    reference=tick
    for(const el of local.querySelectorAll("[data-tick]"))
      el.classList.toggle("tl-reference",role===1&&Number(el.dataset.tick)===tick)
  },setRole(index){
    if(role===index)return
    role=index
    root.dataset.role=index
    const letter=index?"B":"A",label=(index?"转入":"转出")+" · "+model.name
    root.setAttribute("aria-label",label+" 时间轴")
    get(".tr-letter").textContent=letter
    get(".tl-title").textContent=label
    get(".tl-warning").textContent=model.warning
    allowed=markers.filter(e=>e.kind==="kill"||(!index&&e.kind==="death"))
    get(".tl-out").disabled=zoom<=1
    select(allowed.includes(selected)?selected:null,false)
  }}
}
