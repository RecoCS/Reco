function transitionSpecs(s){
  const {format,stretch,codec}=videoCapture(s)
  const height=Number(s.resolution.split("x")[1])
  const size=stretch?2*Math.floor(height*8/9)+"x"+height:s.resolution
  const pov=s.povMode==="auto"?"仿 POV 自动匹配":povNames[s.povMode]
  const crosshair=Array.from($("crosshair-mode").options).find(o=>o.value===s.crosshairMode)?.textContent||"使用游戏设置"
  $("tp-spec").textContent=[size.replace("x"," × "),s.framerate+" FPS",s.speed+"×",format.toUpperCase(),codec,
    s.recordAudio?s.playerVoicesEnabled?"含语音":"游戏原声":"无声",pov,
    crosshair.includes("准星")?crosshair:"准星"+crosshair].join(" · ")
}
const transitionPresets=new Map([
  ["de_inferno",[["banana","香蕉道"],["ct","警家通道"]]],
  ["de_cache",[["mid","中路通道"]]],
  ["de_mirage",[["site-a","A 包点"],["mid","中路"]]],
  ["de_dust2",[["long-a","A 大道"]]]
])
function transitionTiming(sides){
  const panel=$("transition-plan"),picker=$("tp-reference"),fit=$("tp-fit"),save=$("tp-save")
  const seconds={...transitionDefaults}
  const format=value=>Number(value.toFixed(6))
  const duration=value=>Number(value.toFixed(3))+" 秒"
  const invalid=new Set()
  let a,b,detection,rows,result,capturing=false
  const progress=$("tp-progress"),route=$("tp-route"),test=$("tp-test"),record=$("tp-record")
  const entry=$("tp-entry"),preset=$("tp-preset")
  function choosePreset(plan,interior){
    const map=sides[0].item?.header.map_name
    const routes=transitionPresets.get(map)
    if(preset.dataset.map!==map){
      preset.dataset.map=map
      preset.replaceChildren(new Option("自动寻路",""))
      for(const [id,name] of routes||[])preset.add(new Option("途经 · "+name,map+"/"+id))
    }
    preset.hidden=!interior||!routes
    if(plan&&!preset.hidden&&preset.value)plan.routePreset=preset.value
  }
  const tail=$("tp-tail"),head=$("tp-head")

  function reference(){
    if(picker.value==="auto")return {mode:"auto",tick:detection.tick}
    if(picker.value==="kill")return {mode:"kill",tick:b.tick}
    return {mode:"manual",tick:Number(picker.value)}
  }
  function setupReference(){
    detection=transitionEngagement(sides[1].model,b)
    const label={burst:"首枪",throw:"投掷",attack:"攻击",fallback:"按击杀回退"}[detection.method]
    picker.replaceChildren(new Option("自动 · "+label+" Tick "+detection.tick,"auto"),
      new Option("按击杀 · Tick "+b.tick,"kill"))
    if(detection.candidates.length){
      const group=node(picker,"optgroup","")
      group.label="手动选择本次存活期间的开火或使用记录"
      for(const e of detection.candidates.slice().reverse())
        group.append(new Option("手动 · Tick "+e.tick+" · "+(e.weapon||"未知武器"),e.tick))
    }
  }
  function points(){
    return [transitionTicks(sides[0],seconds),transitionTicks(sides[1],seconds,reference().tick)]
  }
  // Each absolute edit changes just one duration. Flight endpoints follow
  // their POV handoff, using the source's own tick rate.
  function offset(row,pts,value){
    const base=row.base==="event"?sides[row.i].anchor.tick:
      row.base==="reference"?reference().tick:pts[row.base]
    return (value-base)*row.sign/sides[row.i].model.rate
  }
  function fields(i,specs){
    const group=$(i?"tp-b":"tp-a")
    group.replaceChildren()
    const header=node(group,"div","")
    header.className="tp-row tp-header"
    for(const title of ["时间点","相对秒数","绝对 Tick"])node(header,"span",title)
    for(const [key,label,point,base,sign] of specs){
      const el=node(group,"div","")
      el.className="tp-row"
      node(el,"span",label)
      const row={i,key,point,base,sign}
      rows.push(row)
      for(const kind of ["sec","tick"]){
        const input=row[kind]=node(el,"input","")
        input.id="tp-"+key+"-"+kind
        input.type="number"
        input.step=kind==="sec"?"0.1":"1"
        input.setAttribute("aria-label",(i?"B ":"A ")+label+(kind==="sec"?"，秒":"，绝对 Tick"))
        input.oninput=()=>{
          const value=input.valueAsNumber
          const valid=Number.isFinite(value)&&(kind==="sec"||Number.isSafeInteger(value))
          input.setAttribute("aria-invalid",String(!valid))
          if(valid){
            invalid.delete(input)
            const other=kind==="sec"?row.tick:row.sec
            invalid.delete(other)
            other.removeAttribute("aria-invalid")
            seconds[key]=kind==="sec"?value:offset(row,points()[i],value)
          }else invalid.add(input)
          render(input)
        }
      }
    }
  }
  function setup(){
    invalid.clear()
    rows=[]
    for(const [i,s] of sides.entries()){
      $(i?"tp-in":"tp-out").textContent=(i?"B 转入":"A 转出")+" · "+s.model.name+" · R"+s.anchor.round+
        " · "+(s.anchor.kind==="death"?"死亡":"击杀")+" "+s.anchor.tick+" · "+s.model.rate+" Tick/s"
    }
    const death=a.kind==="death"
    fields(0,[
      ["before","录制起点 · 事件前","start","event",-1],
      [death?"deathOffset":"delay",death?"开始飞出 · 死亡偏移":"开始飞出 · 击杀后","leave","event",1],
      ["flyOut","参考切点 · 飞出时长","end","leave",1]
    ])
    fields(1,[
      ["lead","接管 POV · 参考点前","enter","reference",-1],
      ["flyIn","参考切点 · 飞入时长","start","enter",-1],
      ["after","录制终点 · 击杀后","end","event",1]
    ])
    $("tp-out-note").textContent=(death?"偏移为 0 时从死亡 Tick 飞出，负值可提前飞出。":"")+
      "修改秒数或绝对 Tick 即可重算。调整接管或飞出时间时保留飞行时长。"
  }
  function preview(plan){
    const mode={same_map:"同地图",cross_map:"跨地图",unknown:"地图未知"}[plan.mode]
    const bar=$("tp-bar"),list=$("tp-segments")
    bar.replaceChildren()
    list.replaceChildren()
    $("tp-total").textContent=mode+" · 共 "+duration(plan.durationSeconds)
    for(const key of ["A","B"]){
      const {startTick,endTick}=plan[key].recording
      $("tp-range-"+key).textContent=key+" 主段 · Tick "+startTick+" – "+endTick
    }
    plan.segments.forEach((seg,i)=>{
      node(bar,"span","").style.flexGrow=seg.seconds
      const cell=node(list,"div","")
      node(cell,"strong",["A 主视角","A 飞出","B 飞入","B 主视角"][i]+" · "+duration(seg.seconds))
      node(cell,"small","Tick "+seg.startTick+" – "+seg.endTick)
    })
  }
  function editHandles(plan){
    const enabled=plan?.mode==="same_map"&&route.value!=="sky"
    $("tp-handles").hidden=!enabled
    if(!enabled)return true
    const after=tail.valueAsNumber,before=head.valueAsNumber
    const note=$("tp-overlap")
    if(![after,before].every(v=>Number.isFinite(v)&&v>=0)){
      note.className="tp-error"
      note.textContent="剪辑余量需要填写非负秒数。"
      return false
    }
    const {A,B,seconds}=plan
    const limitA=Math.min(A.round.end,A.demo.tickCount||A.round.end)
    const limitB=Math.max(96,B.round.start,B.life.start)
    const tailSeconds=Math.max(0,Math.min(after,seconds.flyIn,(limitA-A.recording.endTick)/A.demo.tickRate))
    const headSeconds=Math.max(0,Math.min(before,seconds.flyOut,(B.recording.startTick-limitB)/B.demo.tickRate))
    const cut=(A.recording.endTick-A.recording.startTick)/A.demo.tickRate
    const reduced=tailSeconds<after||headSeconds<before
    plan.editHandles={tailSeconds,headSeconds}
    note.className=reduced?"tp-warning":""
    note.textContent=(reduced?"受回合或运镜长度限制，已缩短余量。":"")+
      "按 Demo 时间预计重叠 "+duration(tailSeconds+headSeconds)+"（"+format(cut-headSeconds)+" – "+duration(cut+tailSeconds)+
      "）。另附叠化预览，输出时间线的对齐帧号见 edit.txt。"
    return true
  }
  function render(active){
    const pts=points(),ref=reference()
    for(const row of rows){
      if(row.sec!==active&&!invalid.has(row.sec))row.sec.value=format(seconds[row.key])
      if(row.tick!==active&&!invalid.has(row.tick))row.tick.value=pts[row.i][row.point]
    }
    const d=detection
    $("tp-reason").textContent=ref.mode==="manual"?"已手动指定参考点。":ref.mode==="kill"?"以击杀 Tick 计算接管时间。":
      d.method==="burst"?"本轮射击 "+d.count+" 发 · "+(d.firstHitTick?"首次命中 "+d.firstHitTick:"未找到对应伤害记录")+" · 末枪 "+d.lastTick:
      d.method==="fallback"?"可手动切换参考点。":"按对应的道具或近战使用记录计算。"
    sides[1].line.setReference(ref.mode==="kill"||ref.mode==="auto"&&d.method==="fallback"?null:ref.tick)
    result=invalid.size?null:transitionPlan(sides,...pts,detection,ref)
    const checks=$("tp-checks")
    checks.replaceChildren()
    if(!result)node(checks,"p","请填入有效秒数或整数 Tick。").className="tp-error"
    else for(const [i,check] of result.checks.entries()){
      const tag=i?"B · ":"A · "
      if(check.errors.length)node(checks,"p",tag+check.errors.join("，")).className="tp-error"
      if(check.warnings.length)node(checks,"p",tag+check.warnings.join("，")).className="tp-warning"
    }
    fit.hidden=!result||!!result.plan||result.checks.some(c=>c.errors.length&&!c.fit)
    const validHandles=editHandles(result?.plan)
    const cross=result?.plan?.mode==="cross_map"
    const interior=!cross&&route.value==="interior"
    choosePreset(result?.plan,interior)
    if(result?.plan){
      result.plan.entryMode=entry.value
      result.plan.route=cross?"sky":route.value
    }
    save.disabled=!result?.plan||!validHandles||sides.some(s=>s.pending)
    const shortFlight=result?.plan&&Math.min(result.plan.seconds.flyOut,result.plan.seconds.flyIn)<.25
    test.disabled=record.disabled=save.disabled||capturing||sides.some(s=>s.checking)||!!shortFlight
    route.disabled=cross
    if(cross)route.value="auto"
    $("tp-unchecked").disabled=interior
    route.options[0].textContent=route.disabled?"跨地图 · 天空转场":"同地图 · 空间衔接"
    transitionSpecs(settings)
    const {A,B}=result?.plan||{}
    const samePlayer=A&&A.player.steamId===B.player.steamId&&A.round.number===B.round.number
    const sameDemo=A&&(sides[0].item===sides[1].item||A.demo.checksum&&A.demo.checksum===B.demo.checksum||
      A.demo.path&&A.demo.path===B.demo.path)
    const feed=!settings.hudFeed?"两端击杀条均已关闭。":!A?"同一场、同回合、同一玩家接管时保留有效击杀。":
      !samePlayer?"玩家或回合不同，B 接管时清空旧击杀。":
      sameDemo?"同人同回合，B 接管时恢复仍有效的击杀。":"助手将核对比赛，只有同场才恢复之前的击杀。"
    $("tp-info").textContent=shortFlight?"录制需要至少 0.25 秒切换视角，请延长飞出或飞入时间。":
      (interior?(result?.plan?.routePreset?"按两端位置选择预设方向，无法安全通过时停止。":"沿地图通道自动寻路。")+
        "需要导航和碰撞网格。":"")+
      (entry.value==="soul"?"从 B 的肩后贴近眼位，枪身在接管后逐渐抬起。":"接管时直接显示枪身。")+
      "穿行时隐藏击杀条。"+feed+"预览沿用工作台预览规格。"
    $("tp-preview").hidden=!result?.plan
    if(result?.plan)preview(result.plan)
  }
  picker.onchange=()=>render()
  entry.onchange=route.onchange=preset.onchange=tail.oninput=head.oninput=()=>render()
  async function capture(previewOnly){
    if(capturing||!result?.plan||record.disabled)return
    if(!globalThis.chrome?.runtime?.connectNative){
      progress.textContent="请在 Reco 扩展中连接本机助手后再录制。"
      return
    }
    const plan=structuredClone(result.plan)
    const inputs=sides.map(s=>s.item)
    const label="A "+plan.A.event.tick+" → B "+plan.B.event.tick+" · "
    const report=message=>{progress.textContent=label+message}
    const options=previewOnly?previewSettings(settings):settings
    const command={action:"recordTransition",plan,preview:previewOnly,
      studioStartup:{useCsdmLaunch:options.useCsdmLaunch,launchArgs:options.launchArgs,launchCfg:options.launchCfg},
      sky:plan.route==="sky",allowUnchecked:plan.route!=="interior"&&$("tp-unchecked").checked,autoVersion:settings.autoVersion,
      outputFolder:(previewOnly&&settings.previewFolder)||settings.recordingFolder||""}
    capturing=true
    test.disabled=record.disabled=true
    try{
      command.recording=transitionRecording(options,plan,inputs)
      report("准备录像文件…")
      for(const [i,item] of inputs.entries()){
        if(!item.path&&item.file)item.path=await transferFile(item.file,false,report)
        if(!item.path)throw Error("请重新选择 Demo，本机助手需要读取原片")
        plan[i?"B":"A"].demo.path=item.path
      }
      const done=await nativeTransfer(command,msg=>{
        if(msg.state==="progress")report(msg.message)
        if(msg.state==="busy"||msg.state==="error")throw Error(msg.message)
        if(msg.state==="done")return msg
      })
      recordingHistory.refresh(true)
      if(csdmNative&&csdmLoaded)refreshCsdm()
      report((previewOnly?"预览完成":"录制完成")+" · "+(done.clips?
        done.folder+"\n"+done.guide+"\n参考预览 · "+done.file:done.file)+"\n独立运镜 · "+done.flight+
        (done.uncheckedMaps?.length?"\n未检查网格 · "+done.uncheckedMaps.join("、"):""))
    }catch(error){report(error.message)}
    finally{
      capturing=false
      if(!panel.hidden)render()
    }
  }
  test.onclick=()=>capture(true)
  record.onclick=()=>capture(false)
  fit.onclick=()=>{
    for(const row of rows){
      const check=result.checks[row.i]
      if(check.errors.length)seconds[row.key]=offset(row,check.fit,check.fit[row.point])
    }
    render()
  }
  $("tp-reset").onclick=()=>{
    Object.assign(seconds,transitionDefaults)
    picker.value="auto"
    route.value="auto"
    preset.value=""
    entry.value="soul"
    tail.value=head.value="1"
    $("tp-unchecked").checked=false
    setup()
    render()
  }
  save.onclick=()=>{
    if(!save.disabled&&result?.plan)
      download(JSON.stringify(result.plan,null,2),"plan.json","transition-"+a.tick+"-"+b.tick)
  }
  return function sync(){
    const [out,into]=sides
    panel.hidden=!out.anchor||into.anchor?.kind!=="kill"
    if(panel.hidden){
      a=null
      if(into.anchor!==b)b=null
      into.line?.setReference(null)
      result=null
      save.disabled=true
      return
    }
    const changed=a!==out.anchor||b!==into.anchor
    a=out.anchor
    if(b!==into.anchor){
      b=into.anchor
      setupReference()
    }
    if(changed)$("tp-unchecked").checked=false
    if(changed)setup()
    render()
  }
}
