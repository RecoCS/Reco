;(()=>{
  const picker=$("transition-picker"),search=$("transition-search"),results=$("transition-results")
  const swap=$("transition-swap"),slots=[$("transition-a"),$("transition-b")]
  const roles=["转出","转入"]
  // Keep the player and runtime on the side, never on the shared analysis.
  const sides=slots.map((root,i)=>({root,group:"transition-player-"+i,item:null,player:"",pending:false,checking:false}))
  const loading=new Map()
  const timing=transitionTiming(sides)
  const native=()=>!!globalThis.chrome?.runtime?.connectNative
  let target=0

  function updateTimeline(side){
    side.line?.destroy()
    side.line=null
    side.anchor=null
    side.model=null
    if(side.player){
      side.model=transitionPlayerData(side.item,side.player)
      side.line=transitionTimeline(side.model,event=>{side.anchor=event;timing()})
    }
    orderTimelines()
  }
  function orderTimelines(){
    for(const [index,side] of sides.entries()){
      if(!side.line)continue
      $("transition-lines").append(side.line.root)
      side.line.setRole(index)
    }
    timing()
  }

  function expandRoster(side,open){
    const root=side.root,button=root.querySelector(".tr-repick")
    button.hidden=!side.player
    button.setAttribute("aria-expanded",String(open))
    button.textContent=side.player?(side.item.roster.find(p=>p.id===side.player).name||side.player)+" · "+(open?"收起列表":"更换玩家"):""
    root.querySelector(".tr-player-head").hidden=root.querySelector(".tr-players").hidden=!open
    root.querySelector(".tr-no-match").hidden=!open||!!root.querySelector(".tr-players label:not([hidden])")
    $("transition-page").classList.toggle("tr-compact",sides.every(s=>s.player&&s.root.querySelector(".tr-players").hidden))
  }

  function updateOrder(){
    swap.disabled=sides.some(s=>s.pending||s.checking)||!sides.some(s=>s.item)
    $("transition-status").textContent=sides.some(s=>s.player)?
      sides.map((s,i)=>roles[i]+" · "+(s.item?.roster.find(p=>p.id===s.player)?.name||s.player||"未选玩家")).join("　→　"):
      "分别选择转出和转入的 Demo 与玩家，也可以使用同一份录像。"
  }

  function renderPlayers(side){
    const list=side.root.querySelector(".tr-players")
    const input=side.root.querySelector("input[type=search]")
    list.replaceChildren()
    input.value=""
    const labels=[]
    const ordered=groupedRoster(side.item)
    for(const p of ordered){
      const row=node(list,"label","")
      const radio=node(row,"input","")
      radio.type="radio"
      radio.name=side.group
      radio.value=p.id
      radio.checked=p.id===side.player
      radio.onchange=()=>{
        side.player=p.id
        updateOrder()
        expandRoster(side,false)
        updateTimeline(side)
        side.root.querySelector(".tr-repick").focus({preventScroll:true})
      }
      const identity=node(row,"span","")
      node(identity,"strong",p.name||p.id).title=p.name||p.id
      row.dataset.camp=p.camp
      row.title=[p.name,p.id,p.camp,p.team].filter(Boolean).join(" · ")
      radio.setAttribute("aria-label",row.title+" · "+p.kills+" 杀 "+p.deaths+" 死")
      node(row,"small",p.camp+" · "+p.kills+"/"+p.deaths)
      labels.push({row,key:(p.name+" "+p.id).toLowerCase()})
    }
    input.oninput=()=>{
      const query=input.value.trim().toLowerCase()
      let prior
      for(const {row,key} of labels){
        row.hidden=!key.includes(query)
        if(row.hidden)continue
        row.style.gridColumn=prior===row.dataset.camp?"":"1"
        prior=row.dataset.camp
      }
      side.root.querySelector(".tr-no-match").hidden=labels.some(({row})=>!row.hidden)
    }
    input.oninput()
  }

  async function checkVersion(side){
    const item=side.item
    if(!item||side.checking)return
    const runtime=side.root.querySelector(".tr-runtime"),status=runtime.querySelector("span")
    const protocol=Number(item.header.network_protocol)
    side.checking=true
    setPending(side)
    side.profile=null
    runtime.dataset.state="pending"
    status.textContent="正在匹配 CS2、HLAE 和回放插件…"
    try{
      if(!native())throw Error("连接本机助手后可检测回放版本")
      if(!Number.isInteger(protocol)||protocol<=0)throw Error("无法识别 Demo 协议")
      const profile=await nativeTransfer({action:"resolveVersion",protocol,autoVersion:settings.autoVersion,
        ...(item.converted?{convertedPath:item.path}:{})},msg=>{
        if(msg.state==="profile")return msg.profile
        if(msg.state==="busy")throw Error(msg.message)
      })
      side.profile=profile
      const plugin=profile.plugin==="latest"?"最新版":profile.plugin
      const versions=[profile.game&&"CS2 "+profile.game,profile.hlae&&"HLAE "+profile.hlae,
        plugin&&"回放插件 "+plugin].filter(Boolean)
      runtime.dataset.state=profile.ready&&!profile.alternative?"ready":"warning"
      status.textContent=[...versions,profile.ready?(profile.alternative?"需试播":"已匹配"):profile.message].filter(Boolean).join(" · ")
    }catch(e){
      runtime.dataset.state="warning"
      status.textContent=e.message
    }finally{
      side.checking=false
      setPending(side)
    }
  }

  function showItem(side,item){
    const root=side.root
    if(side.item!==item){
      side.player=""
      updateTimeline(side)
    }
    side.item=item
    expandRoster(side,!side.player)
    root.querySelector(".tr-actions").hidden=root.querySelector(".tr-content").hidden=!item
    root.querySelector(".tr-progress").textContent=""
    root.querySelector(".tr-add").hidden=!!item
    if(!item){
      side.profile=null
      root.querySelector(".tr-players").replaceChildren()
      root.querySelector("input[type=search]").oninput=null
      updateOrder()
      return
    }
    const filename=root.querySelector(".tr-name")
    filename.textContent=item.name
    filename.title=item.original||item.path||item.name
    root.querySelector(".tr-map").textContent=item.header.map_name||"未知地图"
    root.querySelector(".tr-meta").textContent=[item.roster.length+" 名玩家",
      item.rounds?.length&&item.rounds.length+" 回合",item.detected&&item.detected+" Tick/s",
      item.header.network_protocol&&"协议 "+item.header.network_protocol].filter(Boolean).join(" · ")
    root.querySelector(".tr-conversion").textContent=item.conversion||""
    renderPlayers(side)
    updateOrder()
  }

  function prepare(data){
    if(!data)return null
    const roster=data.roster?.filter(p=>isPlayerId(p.id))
    if(!roster?.length)throw Error("未识别到有效玩家，请选择其他 Demo")
    return {...data,roster}
  }

  async function readDemo(path,report){
    const command=path?{action:"openCsdmDemo",path}:{action:"pickDemo"}
    const result=await nativeTransfer({...command,timeline:true},demoReceiver(undefined,report))
    return prepare(await finishNativeImport(result,report,true))
  }

  function fromLibrary(entry,report){
    const existing=sides.find(s=>s.item&&(s.item.original||s.item.path)===entry.path)
    if(existing)return existing.item
    if(!loading.has(entry.path)){
      loading.set(entry.path,readDemo(entry.path,report).finally(()=>loading.delete(entry.path)))
    }
    return loading.get(entry.path)
  }

  function setPending(side){
    timing()
    const locked=side.pending||side.checking
    side.root.setAttribute("aria-busy",String(locked))
    for(const button of side.root.querySelectorAll("button"))button.disabled=locked
    updateOrder()
  }

  async function loadSide(index,read){
    const side=sides[index],root=side.root
    const progress=root.querySelector(".tr-progress")
    if(side.pending||side.checking)return
    picker.close()
    const report=message=>{progress.textContent=message}
    progress.classList.remove("tr-error")
    if(busy)return report("请等待当前录制结束后再导入")
    side.pending=true
    setPending(side)
    report("正在读取 Demo…")
    try{
      const item=await read(report)
      report("")
      if(!item)return
      showItem(side,item)
      await checkVersion(side)
    }catch(e){
      progress.classList.add("tr-error")
      report("导入失败 · "+e.message)
    }finally{
      side.pending=false
      setPending(side)
    }
  }

  function renderResults(){
    if(!picker.open)return
    const enabled=!$("nav-csdm").hidden
    const query=search.value.trim().toLowerCase()
    const matches=enabled?csdmEntries.filter(entry=>entry.available&&entry.path&&
      (!entry.game||entry.game.toLowerCase()==="cs2")&&
      [entry.name,entry.path,entry.map].some(value=>value?.toLowerCase().includes(query)))
      .sort((a,b)=>(b.time||0)-(a.time||0)||csdmNames.compare(a.name,b.name)):[]
    $("transition-refresh").hidden=!native()||!enabled
    $("transition-refresh").disabled=csdmWorking
    $("transition-count").textContent=!enabled?"CS:DM 已停用，可从本地导入":
      csdmWorking?"正在读取录像库…":matches.length?"录像库 · "+matches.length+" 份 Demo":
      !native()?"连接本机助手后可使用录像库":!csdmLoaded?"录像库暂不可用，可刷新或从本地导入":
      query?"没有匹配的录像":"录像库中暂无可用的 CS2 Demo"
    results.replaceChildren()
    results.scrollTop=0
    let offset=0
    function more(){
      for(const entry of matches.slice(offset,offset+40)){
        const row=node(results,"button","")
        row.className="tr-result"
        row.title=entry.path
        const info=node(row,"span","")
        node(info,"strong",entry.name||entry.path)
        node(info,"small",entry.path)
        const meta=node(row,"span","")
        node(meta,"b",entry.map||"CS2")
        if(Number.isFinite(entry.time))node(meta,"small",csdmTimeDisplay.format(entry.time))
        row.onclick=()=>loadSide(target,report=>fromLibrary(entry,report))
      }
      offset+=40
      if(offset<matches.length){
        const next=node(results,"button","显示更多")
        next.className="plain"
        next.onclick=()=>{next.remove();more()}
      }
    }
    more()
  }

  function choose(index){
    target=index
    const other=sides[1-index].item
    $("transition-picker-title").textContent="选择"+roles[index]+" Demo"
    const reuse=$("transition-reuse")
    reuse.hidden=!other
    reuse.textContent="使用"+roles[1-index]+"录像"
    reuse.title=other?.name||""
    $("transition-browser").hidden=!native()
    search.value=""
    picker.showModal()
    search.focus()
    if(!csdmLoaded&&native()&&!$("nav-csdm").hidden)refreshCsdm()
    renderResults()
  }

  function assignRoles(){
    for(const [index,side] of sides.entries()){
      const root=side.root,letter=index?"B":"A"
      root.id="transition-"+letter.toLowerCase()
      root.setAttribute("aria-label",letter+" "+roles[index])
      root.querySelector(".tr-letter").textContent=letter
      root.querySelector(".tr-role").textContent=roles[index]
      root.querySelector(".tr-add").onclick=root.querySelector(".tr-change").onclick=()=>choose(index)
      root.querySelector(".tr-player-head input").setAttribute("aria-label","搜索"+roles[index]+"玩家")
    }
    updateOrder()
  }
  for(const side of sides){
    side.root.append($("transition-slot").content.cloneNode(true))
    side.root.querySelector(".tr-clear").onclick=()=>showItem(side,null)
    side.root.querySelector(".tr-repick").onclick=()=>expandRoster(side,side.root.querySelector(".tr-players").hidden)
    side.root.querySelector(".tr-runtime button").onclick=()=>checkVersion(side)
  }
  assignRoles()
  swap.onclick=()=>{
    sides.reverse()
    swap.before(sides[0].root)
    swap.after(sides[1].root)
    assignRoles()
    orderTimelines()
  }
  $("transition-close").onclick=()=>picker.close()
  $("transition-refresh").onclick=()=>{refreshCsdm();renderResults()}
  $("csdm-library").addEventListener("libraryrefreshed",renderResults)
  search.oninput=renderResults
  search.onkeydown=e=>{
    if(e.key==="Enter"&&!e.isComposing&&results.childElementCount===1)results.firstElementChild.click()
  }
  $("transition-reuse").onclick=()=>loadSide(target,()=>sides[1-target].item)
  $("transition-browser").onclick=()=>$("transition-file").click()
  $("transition-local").onclick=()=>{
    if(native())return loadSide(target,report=>readDemo(null,report))
    $("transition-file").click()
  }
  $("transition-file").onchange=e=>{
    const file=e.target.files[0]
    e.target.value=""
    if(file)return loadSide(target,async report=>{
      try{return prepare({...await parseInBrowser(file,true,true),name:file.name,file})}
      catch(e){
        if(!native())throw e
        report("浏览器解析失败，正在使用本机助手…")
        return prepare(await transferFile(file,true,report))
      }
    })
  }
})()
