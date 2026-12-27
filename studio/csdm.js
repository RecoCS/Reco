let csdmEntries=[],csdmPage=0,csdmPageSize=Number($("csdm-page-size").value),csdmHasDatabase=false,csdmLoaded=false
let csdmTags=new Map(),csdmLinks=new Map(),csdmTagsReady=false
let csdmTagSnapshot=""
let csdmWorking=false,csdmSyncing=false
const csdmSelected=new Set()
const csdmDetails=new Map()
let csdmEntryNames=new Map(),csdmDetailFocus="",csdmDetailLoading=false
const csdmNative=!!globalThis.chrome?.runtime?.connectNative
const csdmNames=new Intl.Collator("zh-CN",{numeric:true,sensitivity:"base"})
const csdmTimeDisplay=new Intl.DateTimeFormat("zh-CN",{
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
})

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
    select.value=[...select.options].some(option=>option.value===value)?value:""
  }
}
function renderCsdmDetails(){
  const panel=$("csdm-details")
  panel.hidden=!csdmSelected.size
  if(panel.hidden)return
  if(!csdmSelected.has(csdmDetailFocus))csdmDetailFocus=csdmSelected.values().next().value
  const select=$("csdm-detail-demo")
  select.hidden=csdmSelected.size<2
  const choices=[...csdmSelected]
  if(select.options.length!==choices.length||
     choices.some((id,index)=>select.options[index].value!==id||select.options[index].text!==csdmEntryNames.get(id))){
    select.replaceChildren(...choices.map(id=>new Option(csdmEntryNames.get(id),id)))
  }
  select.value=csdmDetailFocus
  $("csdm-detail-name").textContent=csdmEntryNames.get(csdmDetailFocus)
  $("csdm-detail-name").hidden=!select.hidden
  const detail=csdmDetails.get(csdmDetailFocus)
  $("csdm-detail-content").hidden=detail?.state!=="ready"
  $("csdm-detail-retry").hidden=detail?.state!=="error"
  const status=$("csdm-detail-status")
  if(!csdmHasDatabase)status.textContent="连接 CS:DM 数据库后可读取比赛详情"
  else if(detail?.state==="ready")status.textContent=""
  else if(detail?.state==="missing")status.textContent="CS:DM 尚无这份录像的分析记录。完成分析后刷新录像库即可读取。"
  else if(detail?.state==="error")status.textContent="读取详情失败 · "+detail.message
  else status.textContent="正在读取比赛详情…"
  if(detail?.state!=="ready")return
  $("csdm-detail-counts").textContent=detail.players.length+" 名玩家 · "+detail.rounds.length+
    " 回合 · "+detail.kills.length+" 条击杀事件"
  const preview=detail.kills.slice(0,5)
  $("csdm-detail-preview").textContent=preview.length<detail.kills.length?"击杀预览（前 5 条）":preview.length?"击杀预览":""
  const kills=$("csdm-detail-kills")
  kills.replaceChildren()
  for(const event of preview){
    const row=node(kills,"li",(event.killer_name||"未知攻击者")+" → "+(event.victim_name||"未知受害者"))
    node(row,"small",["第 "+event.round_number+" 回合","Tick "+event.tick,event.weapon_name].filter(Boolean).join(" · "))
  }
}
async function loadCsdmDetails(){
  if(csdmDetailLoading||!csdmHasDatabase)return
  csdmDetailLoading=true
  try{
    while(csdmHasDatabase){
      const checksums=[...new Set([csdmDetailFocus,...csdmSelected])]
        .filter(id=>csdmSelected.has(id)&&!csdmDetails.has(id)).slice(0,12)
      if(!checksums.length)break
      const batch=new Map(checksums.map(id=>[id,{state:"loading",players:[],rounds:[],kills:[]}]))
      for(const [id,detail] of batch)csdmDetails.set(id,detail)
      try{
        await nativeTransfer({action:"getCsdmDetails",checksums},msg=>{
          if(msg.state==="csdmDetailsDone")return true
          if(msg.state==="csdmDetailMatches"){
            for(const row of msg.rows){
              const detail=batch.get(row.checksum)
              if(detail){detail.match=row.match;detail.demo=row.demo}
            }
          }
          const table={csdmDetailPlayers:"players",csdmDetailRounds:"rounds",csdmDetailKills:"kills"}[msg.state]
          if(table)for(const row of msg.rows)batch.get(row.match_checksum)?.[table].push(row)
        })
        for(const detail of batch.values())detail.state=detail.match?"ready":"missing"
      }catch(e){
        for(const [id,detail] of batch)
          if(csdmDetails.get(id)===detail)csdmDetails.set(id,{state:"error",message:e.message})
      }
      renderCsdmDetails()
    }
  }finally{csdmDetailLoading=false}
}
function renderCsdm(){
  const search=$("csdm-search").value.trim().toLowerCase(),filter=$("csdm-tag-filter").value
  const [field,direction]=$("csdm-sort").value.split("-")
  const order=direction==="asc"?1:-1
  const matches=csdmEntries.filter(entry=>{
    const tags=csdmLinks.get(entry.checksum)
    const tagged=!filter||(filter==="untagged"?!tags?.size:tags?.has(filter))
    return tagged&&[entry.name,entry.map,entry.path,entry.game].some(value=>value?.toLowerCase().includes(search))
  }).sort((a,b)=>{
    if(field==="date"){
      const hasTimeA=Number.isFinite(a.time),hasTimeB=Number.isFinite(b.time)
      if(hasTimeA!==hasTimeB)return hasTimeA?-1:1
      if(hasTimeA&&a.time!==b.time)return order*(a.time-b.time)
    }
    const name=csdmNames.compare(a.name||"",b.name||"")
    return (field==="name"?order*name:name)||csdmNames.compare(a.path||"",b.path||"")
  })
  const pages=Math.ceil(matches.length/csdmPageSize)
  csdmPage=Math.max(0,Math.min(csdmPage,pages-1))
  const visible=matches.slice(csdmPage*csdmPageSize,(csdmPage+1)*csdmPageSize)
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
      else{
        csdmSelected.add(entry.checksum)
        csdmDetailFocus=entry.checksum
      }
      renderCsdm()
    }
    if(focusKey===pick.dataset.demoKey)restoreFocus=pick
    const info=node(card,"div","")
    info.className="csdm-card-info"
    node(info,"strong",name).title=name
    const time=Number.isFinite(entry.time)?(entry.date?"比赛 ":"文件修改 ")+csdmTimeDisplay.format(entry.time):""
    const match=[entry.map,entry.game?.toUpperCase()].filter(Boolean)
    if(match.length)node(info,"small",match.join(" · "))
    if(time)node(info,"small",time)
    const analysis=entry.analyzed?"已分析"+(entry.kills==null?"":" · "+entry.kills+" 次击杀"):"待分析"
    const status=node(info,"small",entry.available?analysis:analysis+" · 原始 Demo 缺失")
    if(!entry.available)status.className="csdm-card-missing"
    if(entry.path){
      const path=node(info,"small",entry.path)
      path.className="csdm-card-path"
      path.title=entry.path
    }
    const links=csdmLinks.get(entry.checksum)
    if(links?.size){
      const chips=node(info,"div","")
      chips.className="csdm-chips"
      for(const id of links){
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
  $("csdm-count").textContent=(matches.length===csdmEntries.length?matches.length:matches.length+" / "+csdmEntries.length)+" 条录像"
  $("csdm-empty").hidden=!!matches.length||!csdmLoaded
  $("csdm-empty").textContent=search||filter?"没有匹配的录像":"录像库中暂无 Demo"
  $("csdm-pages").hidden=pages===0
  $("csdm-prev").disabled=csdmPage===0
  $("csdm-next").disabled=csdmPage>=pages-1
  $("csdm-page").textContent=(csdmPage+1)+" / "+pages
  csdmControls()
  for(const id of csdmDetails.keys())if(!csdmSelected.has(id))csdmDetails.delete(id)
  renderCsdmDetails()
  loadCsdmDetails()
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
        entries.push(...msg.entries.map(entry=>({...entry,time:Date.parse(entry.date||entry.modified)})))
      if(msg.state==="csdmDone")return msg
    })
    csdmEntries=entries
    csdmLoaded=true
    csdmEntryNames=new Map(entries.map(entry=>[entry.checksum,entry.name||"未命名录像"]))
    for(const id of csdmSelected)if(!csdmEntryNames.has(id))csdmSelected.delete(id)
    csdmHasDatabase=result.database
    csdmDetails.clear()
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
  const library=location.hash==="#csdm"
  if($("csdm-library").hidden===library)window.scrollTo(0,0)
  $("csdm-library").hidden=!library
  $("editor-page").hidden=library
  $("nav-csdm").setAttribute("aria-current",library?"page":"false")
  $("nav-edit").setAttribute("aria-current",library?"false":"page")
  document.title=library?"CS Demo Studio · CS:DM 录像库":"CS Demo Studio · 击杀剪辑"
  if(!library)return
  if(!csdmNative){
    $("csdm-status").textContent="请在 Chrome 扩展中连接本机助手"
    csdmControls()
  }else if(!csdmLoaded)refreshCsdm()
  else pollCsdmTags()
}
$("csdm-search").oninput=$("csdm-tag-filter").onchange=$("csdm-sort").onchange=()=>{csdmPage=0;renderCsdm()}
$("csdm-prev").onclick=()=>{csdmPage--;renderCsdm()}
$("csdm-next").onclick=()=>{csdmPage++;renderCsdm()}
$("csdm-page-size").onchange=()=>{
  const first=csdmPage*csdmPageSize
  csdmPageSize=Number($("csdm-page-size").value)
  csdmPage=Math.floor(first/csdmPageSize)
  renderCsdm()
}
$("csdm-refresh").onclick=refreshCsdm
$("csdm-clear").onclick=()=>{csdmSelected.clear();renderCsdm()}
$("csdm-detail-demo").onchange=()=>{csdmDetailFocus=$("csdm-detail-demo").value;renderCsdmDetails()}
$("csdm-detail-retry").onclick=()=>{
  csdmDetails.delete(csdmDetailFocus)
  renderCsdmDetails()
  loadCsdmDetails()
}
$("csdm-tag").onchange=csdmControls
$("csdm-add-tag").onclick=()=>changeCsdmTag(true)
$("csdm-remove-tag").onclick=()=>changeCsdmTag(false)
$("csdm-create-tag").onsubmit=e=>{
  e.preventDefault()
  saveCsdmTag({action:"createCsdmTag",name:$("csdm-tag-name").value,color:$("csdm-tag-color").value})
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
