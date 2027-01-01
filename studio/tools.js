;(()=>{
  const csdm=$("tools-csdm"),status=$("tools-status"),list=$("tool-locations")
  const refresh=$("tools-detect"),controls=$("tools-controls")
  const auto=$("tools-auto-analyze"),analysisStatus=$("auto-analysis-status")
  let enabled=true,autoEnabled=true,pending=false,startup=true

  function render(result,detected=true){
    enabled=csdm.checked=result.useCsdm
    autoEnabled=auto.checked=result.autoAnalyze!==false
    $("nav-csdm").hidden=!enabled
    $("home-link").hash=enabled?"csdm":"edit"
    if(!enabled&&location.hash==="#csdm")location.hash="#edit"
    list.replaceChildren()
    const previous={HLAE:result.hlae,CS2:result.cs2,ffmpeg:result.ffmpeg,CSDM:result.csdm,CSDA:result.analyzer}
    const perTool=!!result.paths
    for(const [name,label] of [["HLAE","HLAE"],["CS2","离线 CS2"],["ffmpeg","FFmpeg"],
      ["CSDM","CS:DM"],["CSDA","CSDA 分析器"],["S2DVR","S2DVR 转换器"]]){
      const path=result.paths?.[name]||previous[name]
      const custom=result.directories?.[name]
      const row=node(list,"li","")
      const state=name==="CSDM"&&!enabled?"disabled":path?"available":detected?"missing":"unknown"
      const stateText={available:"已找到",missing:"未找到",disabled:"已停用",unknown:"待检测"}[state]
      const identity=node(row,"div","")
      identity.className="tool-identity"
      const fieldId="tool-path-"+name
      const nameLabel=node(identity,"label",label)
      nameLabel.htmlFor=fieldId
      const indicator=node(identity,"span","")
      indicator.className="tool-indicator"
      indicator.dataset.state=state
      indicator.setAttribute("aria-hidden","true")
      const availability=node(identity,"span"," · "+stateText)
      availability.className="tool-availability"
      availability.id=fieldId+"-state"
      const field=node(row,"input","")
      field.id=fieldId
      field.setAttribute("aria-describedby",availability.id)
      field.readOnly=true
      field.value=custom||path||""
      field.placeholder="未检测到目录"
      field.title=field.value
      if(perTool){
        const select=node(row,"button","选择")
        select.type="button"
        select.className="ghost"
        select.setAttribute("aria-label","选择 "+label+" 目录")
        select.onclick=()=>update("pickTools",name,path)
      }
      if(custom){
        const reset=node(row,"button","恢复自动")
        reset.type="button"
        reset.className="plain"
        reset.setAttribute("aria-label","恢复 "+label+" 自动检测")
        reset.onclick=()=>update("clearTools",name)
      }
      if(path&&custom&&path!==custom)node(row,"small","实际路径 "+path)
    }
  }

  async function analyzeAtStartup(){
    analysisStatus.textContent="正在检查待分析的 Demo…"
    try{
      const result=await nativeTransfer({action:"analyzeCsdm"},message=>{
        if(message.state==="csdmAnalysisProgress")
          analysisStatus.textContent="CS:DM 正在分析 · 已检查 "+message.processed+" / "+message.total+" 份"
        if(["csdmAnalysisDone","csdmAnalysisBusy"].includes(message.state))return message
      })
      analysisStatus.textContent=result.state==="csdmAnalysisBusy"?"另一个工作台已启动分析。":
        "已检查 "+result.processed+" 份 Demo"+(result.failedBatches?" · "+result.failedBatches+" 批有失败项目":"")+
        (result.skipped?" · "+result.skipped+" 个目录无法完整读取":"")
      if(result.state==="csdmAnalysisDone"){
        if(location.hash==="#csdm"){
          while(csdmWorking||csdmSyncing)await new Promise(resolve=>setTimeout(resolve,200))
          if(location.hash==="#csdm"&&enabled)await refreshCsdm()
          else csdmLoaded=false
        }else csdmLoaded=false
        await refreshFavoriteNames()
      }
    }catch(error){analysisStatus.textContent="自动分析失败 · "+error.message}
  }

  async function update(action,tool,detected){
    if(pending||busy)return
    if(!globalThis.chrome?.runtime?.connectNative){
      status.textContent="请在 Chrome 扩展中连接本机助手"
      return
    }
    pending=true
    csdm.disabled=auto.disabled=true
    for(const button of controls.querySelectorAll("button,input[type=checkbox]"))button.disabled=true
    status.textContent="正在检测工具…"
    try{
      const result=await nativeTransfer({action,tool,detected,
        ...(action==="setTools"?{useCsdm:csdm.checked,autoAnalyze:auto.checked}:{})},value=>{
        if(value.state==="cancel")return null
        if(value.state==="tools")return value
      })
      if(result)render(result)
      status.textContent=result&&!result.paths?"更新本机助手后可单独设置工具目录。":""
      if(result&&startup){
        startup=false
        if(enabled&&autoEnabled&&result.autoAnalyze!==undefined)analyzeAtStartup()
      }
      if(result&&action!=="getTools"){
        checkDemoTools()
        csdmLoaded=false
        if(demo){
          while(demo?.checking)await new Promise(resolve=>setTimeout(resolve,150))
          if(demo&&!busy)await detectGame()
        }
      }
    }catch(e){
      csdm.checked=enabled
      auto.checked=autoEnabled
      status.textContent="工具检查失败 · "+e.message
    }finally{
      pending=false
      for(const button of controls.querySelectorAll("button,input[type=checkbox]"))button.disabled=false
      csdm.disabled=false
      auto.disabled=!enabled
    }
  }
  refresh.onclick=()=>update("getTools")
  csdm.onchange=auto.onchange=()=>update("setTools")
  const page=$("settings-page")
  new MutationObserver(()=>{
    if(!page.hidden){
      update("getTools")
      refreshFavoriteNames()
    }
  }).observe(page,{attributes:true,attributeFilter:["hidden"]})
  render({useCsdm:true},false)
  update("getTools")
})()
