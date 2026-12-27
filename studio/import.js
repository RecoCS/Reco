let sourcePath="",droppedFile=null,importing=false
const nativeName="local.csdemo.studio"

function nativeTransfer(command,receive){
  return new Promise((resolve,reject)=>{
    const port=command.action==="recordBatch"?chrome.runtime.connect({name:"studio-recording"}):chrome.runtime.connectNative(nativeName)
    let finished=false
    function end(ok,value){
      if(finished)return
      finished=true
      port.disconnect()
      if(ok)resolve(value)
      else reject(value)
    }
    port.onDisconnect.addListener(()=>{
      const detail=chrome.runtime.lastError?.message
      if(!finished)end(false,Error(detail||"本机助手已断开"))
    })
    port.onMessage.addListener(async value=>{
      try{
        if(value.state==="error")throw Error(value.message)
        const result=await receive(value,port)
        if(result!==undefined)end(true,result)
      }catch(e){end(false,e)}
    })
    port.postMessage(command)
  })
}

function beginImport(name){
  worker?.terminate()
  demo=null
  chosenIds.clear()
  selected=[]
  shotRows=[]
  $("clips").replaceChildren()
  $("track").replaceChildren()
  $("record").disabled=$("record-preview").disabled=true
  $("status").textContent=""
  sourcePath=""
  droppedFile=null
  $("search").value=""
  filename=name
  $("path").textContent=""
  $("drop").hidden=false
  $("work").hidden=$("open").hidden=true
  document.querySelector(".editor").classList.remove("loaded")
  $("message").textContent="正在解析 "+name
  $("drop").className="panel hero loading"
  recalculate()
}
function failImport(reason){
  demo=null
  $("message").textContent=reason
  $("drop").className="panel hero error"
  recalculate()
}
function acceptDemo(data){
  if(data.error)return failImport(data.error)
  data.roster=data.roster.filter(p=>isPlayerId(p.id))
  if(!data.roster.length)return failImport("未识别到有效 SteamID64，请选择包含玩家信息的 Demo")
  demo=data
  sourcePath=data.path||""
  showPaths()
  recalculate()
}
function showPaths(){
  $("path").replaceChildren()
  if(!sourcePath){
    $("path").textContent="拖入的录像将在首次录制或导出 CS:DM 配置时保存一份本地副本。"
    return
  }
  if(demo.conversion)node($("path"),"div",demo.conversion)
  if(demo.original && demo.original!==sourcePath)node($("path"),"div","原始文件　"+demo.original)
  if(demo.convertedFile)node($("path"),"div","转换副本　"+demo.convertedFile)
  if(demo.convertedFile!==sourcePath)node($("path"),"div",(sourcePath===demo.original?"录像路径　":"兼容副本　")+sourcePath)
  const formal=settings.recordingFolder||demo.output
  if(formal)node($("path"),"div","正式录制目录　"+formal)
  if(settings.previewFolder)node($("path"),"div","预览目录　"+settings.previewFolder)
}
function parseInBrowser(file){
  return new Promise((resolve,reject)=>{
    const parser=worker=new Worker("worker.js")
    parser.onerror=()=>{parser.terminate();reject(Error("浏览器解析失败"))}
    parser.onmessage=({data})=>{
      parser.terminate()
      if(data.error || !data.roster?.some(p=>isPlayerId(p.id)) || !data.events?.length)
        reject(Error(data.error||"未获取到玩家或击杀事件"))
      else resolve(data)
    }
    parser.postMessage(file)
  })
}
async function load(file){
  if(!file||busy||importing)return
  beginImport(file.name)
  droppedFile=file
  if(/\.dem\.info$/i.test(file.name))return failImport("官匹 .info 只包含比赛信息，请点击“选择 Demo”定位同名录像。")
  if(/\.bz2$/i.test(file.name))return failImport("请先将 .bz2 解压成 .dem 再导入。")
  importing=true
  $("choose").disabled=$("browser-open").disabled=true
  const native=!!globalThis.chrome?.runtime?.connectNative
  const official=/match730_/i.test(file.name)
  try{
    // Valve recordings can fail with EntityNotFound in the bundled WASM.
    // Also retry renamed demos through CS:DM when the browser parser fails.
    if(native&&official){
      try{return acceptDemo(await transferFile(file,true))}
      catch(e){
        try{return acceptDemo(await parseInBrowser(file))}
        catch{throw e}
      }
    }
    let parsed
    try{parsed=await parseInBrowser(file)}
    catch(e){
      if(!native)throw Error("浏览器无法解析这份录像，请使用装有本机助手的扩展打开。"+e.message)
      return acceptDemo(await transferFile(file,true))
    }
    if(native&&Number(parsed.header?.network_protocol)<14000)return acceptDemo(await transferFile(file,true))
    acceptDemo(parsed)
  }catch(e){failImport("解析失败 · "+e.message)}
  finally{importing=false;$("choose").disabled=$("browser-open").disabled=false}
}
async function pickDemo(path){
  if(busy||importing)return
  if(!globalThis.chrome?.runtime?.connectNative)return $("file").click()
  importing=true
  $("choose").disabled=$("open").disabled=$("browser-open").disabled=true
  const events=[]
  try{
    const result=await nativeTransfer(path?{action:"openCsdmDemo",path}:{action:"pickDemo"},value=>{
      if(value.state==="cancel")return null
      if(value.state==="parsing")beginImport(value.name)
      if(value.state==="converting")$("message").textContent=value.message
      if(value.state==="events")events.push(...value.events)
      if(value.state==="ready")return {...value,events:events.concat(value.events)}
    })
    if(result)acceptDemo(result)
  }catch(e){
    const message="本机导入失败 · "+e.message
    if(demo)$("status").textContent=message
    else failImport(message)
  }finally{
    importing=false
    $("choose").disabled=$("open").disabled=$("browser-open").disabled=false
  }
}

async function ensurePath(){
  if(sourcePath)return sourcePath
  const file=droppedFile
  if(!file)throw Error("请重新选择 Demo")
  sourcePath=await transferFile(file,false)
  showPaths()
  droppedFile=null
  return sourcePath
}
async function transferFile(file,analyze){
  const events=[]
  return nativeTransfer({action:analyze?"importDemo":"cacheDemo",size:file.size,name:file.name},async(msg,port)=>{
    if(msg.state==="converting"){$("message").textContent=msg.message;return}
    if(msg.state==="analyzing"){$("message").textContent="正在用 CS:DM 解析 "+file.name;return}
    if(msg.state==="events"){events.push(...msg.events);return}
    if(msg.state==="ready"){
      droppedFile=null
      return {...msg,name:file.name,original:null,events:events.concat(msg.events)}
    }
    if(msg.state==="cached"){demo.output=msg.output;return msg.path}
    if(msg.state!=="next")throw Error("本机助手未能接收 Demo")
    const start=msg.offset
    $(analyze?"message":"status").textContent="正在保存本地副本 · "+Math.floor(start/file.size*100)+"%"
    const bytes=new Uint8Array(await file.slice(start,start+512*1024).arrayBuffer())
    let chunk
    if(bytes.toBase64)chunk=bytes.toBase64()
    else {
      let raw=""
      for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
      chunk=btoa(raw)
    }
    port.postMessage({chunk})
  })
}
$("open").onclick=$("drop").onclick=()=>pickDemo()
$("browser-open").onclick=e=>{e.stopPropagation();$("file").click()}
$("file").onchange=e=>{load(e.target.files[0]);e.target.value=""}
document.ondragover=e=>{e.preventDefault();document.body.classList.add("dragging")}
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("dragging")}
document.ondrop=e=>{e.preventDefault();document.body.classList.remove("dragging");load([...e.dataTransfer.files].find(f=>/\.dem$/i.test(f.name))||e.dataTransfer.files[0])}
