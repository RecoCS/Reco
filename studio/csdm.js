let csdmEntries=[],csdmPage=0,csdmHasDatabase=false,csdmLoaded=false
let csdmVisible=[]
const csdmPageSize=12
let csdmTags=new Map(),csdmLinks=new Map(),csdmTagsReady=false
let csdmTagSnapshot=""
let csdmWorking=false,csdmSyncing=false
const csdmSelected=new Set()
const csdmNative=!!globalThis.chrome?.runtime?.connectNative
const csdmNames=new Intl.Collator("zh-CN",{numeric:true,sensitivity:"base"})
const csdmTimeDisplay=new Intl.DateTimeFormat("zh-CN",{
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
})

function perfectWorldTime(entry,now=Date.now()){
  if(entry.game?.toLowerCase()!=="cs2")return null
  const pattern=/^(\d{19})_0(?:\.dem)?$/i
  const match=pattern.exec(entry.name)||pattern.exec(entry.path?.split(/[\\/]/).pop())
  if(!match)return null
  // Observed Perfect World CS2 layout. Keep all 19 digits until the time field is isolated.
  const id=BigInt(match[1])
  if((id>>54n)!==0x1ffn||![12n,41n,46n].includes(id&127n))return null
  // Bits 7..45 track milliseconds. Estimate the base as the median of
  // (original mtime - playback duration - elapsed), rounded to the minute.
  const elapsed=Number((id>>7n)&((1n<<39n)-1n))
  const time=Date.UTC(2017,2,24,9,40)+elapsed
  return time>=Date.UTC(2023,8,27)&&time<=now?time:null
}
function withLibraryTime(entry){
  const estimate=perfectWorldTime(entry)
  return {...entry,time:estimate??Date.parse(entry.date||entry.modified),estimated:estimate!==null}
}
function libraryTimeText(entry,compact=false){
  if(!Number.isFinite(entry.time))return ""
  const time=csdmTimeDisplay.format(entry.time)
  if(entry.estimated)return "比赛（推算） "+time
  return compact?time:(entry.date?"比赛 ":"文件修改 ")+time
}

function csdmControls(){
  const pending=csdmWorking||csdmSyncing
  const editable=csdmTagsReady&&!pending
  const tagPicked=csdmTags.has($("csdm-tag").value)
  $("csdm-refresh").disabled=pending||!csdmNative
  $("csdm-export").disabled=pending||!csdmHasDatabase
  $("csdm-create").disabled=$("csdm-tag").disabled=!editable
  $("csdm-add-tag").disabled=$("csdm-remove-tag").disabled=!editable||!tagPicked||!csdmSelected.size
  $("csdm-clear").disabled=!csdmSelected.size
  $("csdm-selected").textContent=csdmSelected.size?"已选 "+csdmSelected.size+" 份 Demo":"请先在列表选择录像"
}
function showCsdmTags(preferred){
  for(const [id,label] of [["csdm-tag","请选择标签"],["csdm-tag-filter","全部标签"]]){
    const select=$(id),value=id==="csdm-tag"&&preferred?preferred:select.value
    select.replaceChildren(new Option(label,""))
    if(id==="csdm-tag-filter")select.add(new Option("无标签","untagged"))
    for(const tag of csdmTags.values())select.add(new Option(tag.name,tag.id))
    if(id==="csdm-tag-filter"&&csdmEntries.some(e=>e.recorded)&&![...csdmTags.values()].some(t=>t.name==="已录制"))
      select.add(new Option("已录制","recorded"))
    select.value=[...select.options].some(option=>option.value===value)?value:""
  }
}
function renderCsdm(){
  const search=$("csdm-search").value.trim().toLowerCase(),filter=$("csdm-tag-filter").value
  const sizeFilter=$("csdm-size-filter").value
  const [field,direction]=$("csdm-sort").value.split("-")
  const order=direction==="asc"?1:-1
  const matches=csdmEntries.filter(entry=>{
    const tags=csdmLinks.get(entry.checksum)
    const recorded=entry.recorded||[...(tags||[])].some(id=>csdmTags.get(id)?.name==="已录制")
    const tagged=!filter||(filter==="untagged"?!tags?.size&&!recorded:
      filter==="recorded"||csdmTags.get(filter)?.name==="已录制"?recorded:tags?.has(filter))
    return tagged&&matchesLibrarySize(entry.bytes,sizeFilter)&&
      [entry.name,entry.map,entry.path,entry.game].some(value=>value?.toLowerCase().includes(search))
  }).sort((a,b)=>{
    if(field==="date"){
      const hasTimeA=Number.isFinite(a.time),hasTimeB=Number.isFinite(b.time)
      if(hasTimeA!==hasTimeB)return hasTimeA?-1:1
      if(hasTimeA&&a.time!==b.time)return order*(a.time-b.time)
    }
    const name=csdmNames.compare(a.name||"",b.name||"")
    return (field==="name"?order*name:name)||csdmNames.compare(a.path||"",b.path||"")
  })
  drawLibraryCalendar(csdmEntries,matches,csdmLoaded)
  const shown=libraryDaySelected===null?matches:matches.filter(entry=>libraryDate(entry.time)===libraryDaySelected)
  const pages=Math.ceil(shown.length/csdmPageSize)
  csdmPage=Math.max(0,Math.min(csdmPage,pages-1))
  const visible=shown.slice(csdmPage*csdmPageSize,(csdmPage+1)*csdmPageSize)
  csdmVisible=visible
  const visibleIds=[...new Set(visible.map(entry=>entry.checksum).filter(Boolean))]
  const list=$("csdm-entries")
  const focused=document.activeElement
  const focusKey=list.contains(focused)?focused.dataset.demoKey:null
  let restoreFocus
  list.replaceChildren()
  for(const entry of visible){
    const name=entry.name||"未命名录像"
    const card=node(list,"li","")
    card.className="csdm-card"
    const picked=csdmSelected.has(entry.checksum)
    card.dataset.selected=String(picked)
    const pick=node(card,"button","")
    pick.className="csdm-card-select"
    pick.type="button"
    pick.dataset.demoKey="select:"+(entry.path||entry.checksum)+":"+entry.checksum
    pick.setAttribute("aria-label","选择录像 "+name)
    pick.setAttribute("aria-pressed",String(picked))
    pick.disabled=!entry.checksum
    pick.title=pick.disabled?"无法识别此 Demo 的 CS:DM 标识":picked?"取消选择":"选择录像"
    pick.onclick=()=>{
      if(picked)csdmSelected.delete(entry.checksum)
      else csdmSelected.add(entry.checksum)
      renderCsdm()
    }
    if(focusKey===pick.dataset.demoKey)restoreFocus=pick
    const info=node(card,"div","")
    info.className="csdm-card-info"
    node(info,"strong",name).title=name
    const meta=node(info,"div","")
    meta.className="csdm-card-meta"
    const time=libraryTimeText(entry)
    const match=[entry.map,entry.game?.toUpperCase()].filter(Boolean)
    if(match.length)node(meta,"small",match.join(" · "))
    if(time)node(meta,"small",time)
    if(hasLibraryMeasure(entry.bytes))node(meta,"small",libraryFileSize(entry.bytes).join(" "))
    const analysis=entry.analyzed?"已分析"+(entry.kills==null?"":" · "+entry.kills+" 次击杀"):"待分析"
    const status=node(meta,"small",entry.available?analysis:analysis+" · 原始 Demo 缺失")
    if(!entry.available)status.className="csdm-card-missing"
    if(entry.path){
      const path=node(info,"small",entry.path)
      path.className="csdm-card-path"
      path.title=entry.path
    }
    const links=csdmLinks.get(entry.checksum)
    if(links?.size||entry.recorded){
      const chips=node(info,"div","")
      chips.className="csdm-chips"
      if(entry.recorded&&![...(links||[])].some(id=>csdmTags.get(id)?.name==="已录制"))
        node(chips,"span","已录制").className="csdm-chip"
      for(const id of links||[]){
        const tag=csdmTags.get(id)
        if(!tag)continue
        const chip=node(chips,"span","")
        chip.className="csdm-chip"
        if(/^#[\da-f]{6}$/i.test(tag.color))chip.style.setProperty("--tag-color",tag.color)
        node(chip,"i","")
        chip.append(tag.name)
      }
    }
    if(entry.available&&(!entry.game||entry.game.toLowerCase()==="cs2")){
      const actions=node(card,"div","")
      actions.className="csdm-card-actions"
      const button=node(actions,"button","打开 Demo")
      button.className="ghost"
      button.dataset.demoKey="open:"+entry.path
      if(focusKey===button.dataset.demoKey)restoreFocus=button
      button.onclick=()=>{
        if(busy||importing){
          $("csdm-status").textContent="请等待当前剪辑任务结束后再打开 Demo"
          return
        }
        location.hash="edit"
        showStudioPage()
        pickDemo(entry.path)
      }
    }
  }
  restoreFocus?.focus({preventScroll:true})
  const selectPage=$("csdm-select-page")
  const allSelected=!!visibleIds.length&&visibleIds.every(id=>csdmSelected.has(id))
  selectPage.disabled=!visibleIds.length
  selectPage.textContent=allSelected?"取消本页选择":"全选本页录像"
  selectPage.onclick=()=>{
    for(const id of visibleIds){
      if(allSelected)csdmSelected.delete(id)
      else csdmSelected.add(id)
    }
    renderCsdm()
  }
  $("csdm-count").textContent=csdmLoaded?(shown.length===csdmEntries.length?shown.length:shown.length+" / "+csdmEntries.length)+" 条录像":""
  $("csdm-empty").hidden=!!shown.length
  $("csdm-empty").textContent=!csdmLoaded?"可在剪辑页直接导入 Demo":search||filter||sizeFilter||libraryDaySelected!==null?"没有匹配的录像":"录像库中暂无 Demo"
  renderLibraryStats(shown,csdmLoaded)
  renderLibraryBatch()
  $("csdm-pages").hidden=pages===0
  $("csdm-prev").disabled=csdmPage===0
  $("csdm-next").disabled=csdmPage>=pages-1
  $("csdm-page").textContent=(csdmPage+1)+" / "+pages
  csdmControls()
}
async function syncCsdmTags(preferred){
  const tags=new Map(),links=new Map()
  await nativeTransfer({action:"listCsdmTags"},msg=>{
    if(msg.state==="csdmTags")for(const tag of msg.rows)tags.set(tag.id,tag)
    if(msg.state==="csdmTagLinks")for(const link of msg.rows){
      if(!links.has(link.checksum))links.set(link.checksum,new Set())
      links.get(link.checksum).add(link.tagId)
    }
    if(msg.state==="csdmTagsDone")return true
  })
  const snapshot=JSON.stringify([[...tags],[...links].map(([checksum,ids])=>[checksum,[...ids]])])
  const changed=snapshot!==csdmTagSnapshot
  csdmTagSnapshot=snapshot
  csdmTags=tags
  csdmLinks=links
  csdmTagsReady=true
  if(changed||preferred){
    showCsdmTags(preferred)
    renderCsdm()
  }
}
async function refreshCsdm(){
  if(csdmWorking||csdmSyncing)return
  checkDemoTools()
  csdmWorking=true
  csdmControls()
  $("csdm-status").textContent="正在检测本机 CS:DM…"
  const entries=[]
  let detected
  try{
    const result=await nativeTransfer({action:"listCsdm"},msg=>{
      if(msg.state==="csdmDetected"){
        detected=msg
        if(msg.manager||msg.configured)$("csdm-status").textContent="正在读取录像目录和比赛数据…"
      }
      if(msg.state==="csdmEntries")
        entries.push(...msg.entries.filter(({name,path})=>
          ![name,path?.split(/[\\/]/).pop()].some(value=>/s2dvr-current/i.test(value||"")))
          .map(withLibraryTime))
      if(msg.state==="csdmDone")return msg
    })
    csdmEntries=entries
    csdmLoaded=true
    refreshFavoriteNames()
    const checksums=new Set(entries.map(entry=>entry.checksum))
    for(const id of csdmSelected)if(!checksums.has(id))csdmSelected.delete(id)
    csdmHasDatabase=result.database
    showCsdmTags()
    csdmTagsReady=false
    const status=detected?.manager?"已检测到本机 CS:DM":
      detected?.configured?"已找到 CS:DM 数据，未找到程序":"未检测到 CS:DM"
    $("csdm-status").textContent=[status,result.message,
      result.skipped?result.skipped+" 个录像目录无法完整读取":"",
      detected?.manager&&!detected.configured?"请先在 CS:DM 中完成初始设置":""].filter(Boolean).join(" · ")
    $("csdm-status").title=detected?.manager||""
    renderCsdm()
    if(result.database){
      try{await syncCsdmTags();$("csdm-tag-status").textContent="标签已同步"}
      catch(e){$("csdm-tag-status").textContent="读取标签失败 · "+e.message}
    }else $("csdm-tag-status").textContent="连接 CS:DM 数据库后可管理标签"
  }catch(e){
    $("csdm-status").textContent="读取 CS:DM 录像库失败 · "+e.message
  }finally{
    csdmWorking=false
    csdmControls()
    $("csdm-library").dispatchEvent(new Event("libraryrefreshed"))
  }
}
async function pollCsdmTags(){
  if(location.hash!=="#csdm"||document.hidden||!csdmHasDatabase||csdmWorking||csdmSyncing)return
  csdmSyncing=true
  csdmControls()
  try{
    const recovering=!csdmTagsReady
    await syncCsdmTags()
    if(recovering)$("csdm-tag-status").textContent="标签已同步"
  }catch(e){
    csdmTagsReady=false
    $("csdm-tag-status").textContent="标签同步失败 · "+e.message
  }finally{
    csdmSyncing=false
    csdmControls()
  }
}
async function saveCsdmTag(command){
  if(csdmWorking||csdmSyncing||!csdmTagsReady)return
  csdmWorking=true
  csdmControls()
  const status=$("csdm-tag-status")
  status.textContent="正在写入 CS:DM…"
  try{
    const result=await nativeTransfer(command,msg=>{if(msg.state==="csdmTagSaved")return msg})
    if(result.id)$("csdm-tag-name").value=""
    try{
      await syncCsdmTags(result.id)
      status.textContent=result.id?"已在 CS:DM 新建标签":"所选录像的标签已同步"
    }catch(e){
      csdmTagsReady=false
      status.textContent="已写入 CS:DM，重新读取标签失败 · "+e.message
    }
  }catch(e){status.textContent="保存标签失败 · "+e.message}
  finally{csdmWorking=false;csdmControls()}
}
function changeCsdmTag(add){
  if(csdmSelected.size&&csdmTags.has($("csdm-tag").value))
    return saveCsdmTag({action:"changeCsdmTag",tagId:$("csdm-tag").value,checksums:[...csdmSelected],add})
}
function showStudioPage(){
  const library=location.hash==="#csdm"&&!$("nav-csdm").hidden
  const preferencesPage=location.hash==="#settings"
  const transition=location.hash==="#transition"
  const editor=!library&&!preferencesPage&&!transition
  if($("csdm-library").hidden===library||$("settings-page").hidden===preferencesPage||
    $("transition-page").hidden===transition)window.scrollTo(0,0)
  if(!transition)$("transition-picker").close()
  $("csdm-library").hidden=!library
  $("settings-page").hidden=!preferencesPage
  $("transition-page").hidden=!transition
  $("editor-page").hidden=!editor
  $("nav-csdm").setAttribute("aria-current",library?"page":"false")
  $("nav-edit").setAttribute("aria-current",editor?"page":"false")
  $("nav-transition").setAttribute("aria-current",transition?"page":"false")
  $("nav-settings").setAttribute("aria-current",preferencesPage?"page":"false")
  $("home-link").hash=$("nav-csdm").hidden?"edit":"csdm"
  document.title="Reco · "+(library?"录像库":preferencesPage?"设置":transition?"转场":"录制工作台")
  if(!library)return
  if(!csdmLoaded)renderCsdm()
  else renderLibraryBatch()
  if(!csdmNative){
    $("csdm-status").textContent="请在 Chrome 扩展中连接本机助手"
    csdmControls()
  }else if(!csdmLoaded)refreshCsdm()
  else pollCsdmTags()
}
$("csdm-search").oninput=$("csdm-tag-filter").onchange=$("csdm-sort").onchange=$("csdm-size-filter").onchange=()=>{csdmPage=0;renderCsdm()}
$("csdm-prev").onclick=()=>{csdmPage--;renderCsdm()}
$("csdm-next").onclick=()=>{csdmPage++;renderCsdm()}
$("csdm-refresh").onclick=refreshCsdm
$("csdm-clear").onclick=()=>{csdmSelected.clear();renderCsdm()}
$("csdm-tag").onchange=csdmControls
$("csdm-add-tag").onclick=()=>changeCsdmTag(true)
$("csdm-remove-tag").onclick=()=>changeCsdmTag(false)
$("csdm-create-tag").onsubmit=e=>{
  e.preventDefault()
  saveCsdmTag({action:"createCsdmTag",name:$("csdm-tag-name").value,color:new FormData(e.currentTarget).get("csdm-tag-color")})
}
$("csdm-export").onclick=async()=>{
  if(csdmWorking||csdmSyncing||!csdmHasDatabase)return
  const status=$("csdm-export-status")
  csdmWorking=true
  csdmControls()
  status.textContent="正在导出 CS:DM 比赛数据…"
  try{
    const result=await nativeTransfer({action:"exportCsdm"},msg=>{
      if(msg.state==="cancel")return null
      if(msg.state==="csdmExported")return msg.path
    })
    status.textContent=result?"已保存到 "+result:""
  }catch(e){status.textContent="导出失败 · "+e.message}
  finally{csdmWorking=false;csdmControls()}
}
window.addEventListener("hashchange",showStudioPage)
window.addEventListener("focus",pollCsdmTags)
document.addEventListener("visibilitychange",pollCsdmTags)
if(csdmNative)setInterval(pollCsdmTags,15000)
showStudioPage()
