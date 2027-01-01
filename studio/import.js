let sourcePath="",droppedFile=null,importing=false
const nativeName="local.recocs"

function nativeTransfer(command,receive){
  return new Promise((resolve,reject)=>{
    let finished=false,port,relayTimer
    function end(ok,value){
      if(finished)return
      finished=true
      clearTimeout(relayTimer)
      port?.disconnect()
      if(ok)resolve(value)
      else reject(value)
    }
    function connect(relay){
      try{
        const connection=relay?chrome.runtime.connect({name:"recocs-recording"}):chrome.runtime.connectNative(nativeName)
        port=connection
        let submitted=false
        function useNative(){
          if(finished||port!==connection||submitted)return
          clearTimeout(relayTimer)
          port=undefined
          connection.disconnect()
          connect(false)
        }
        function submit(){
          submitted=true
          clearTimeout(relayTimer)
          connection.postMessage(command)
        }
        connection.onDisconnect.addListener(()=>{
          const detail=chrome.runtime.lastError?.message
          if(finished||port!==connection)return
          if(relay&&!submitted)useNative()
          else end(false,Error(detail||(relay?"录制后台连接中断，请检查录制日志":"本机助手已断开")))
        })
        connection.onMessage.addListener(async value=>{
          if(finished||port!==connection)return
          try{
            if(!submitted){
              if(value.state==="recordingRelayReady")submit()
              return
            }
            if(value.state==="error")throw Error(value.message)
            const result=await receive(value,connection)
            if(result!==undefined)end(true,result)
          }catch(e){end(false,e)}
        })
        if(relay)relayTimer=setTimeout(useNative,5000)
        else submit()
      }catch(e){end(false,e)}
    }
    connect(command.action==="recordBatch"||command.action==="recordTransition")
  })
}

function beginImport(name){
  showClipPanels(false)
  worker?.terminate()
  demo=null
  recordingHistory.load(null)
  chosenId=null
  $("clips").replaceChildren()
  selected=[]
  shotRows=[]
  inspectedShot=undefined
  $("record").disabled=$("record-preview").disabled=true
  $("status").textContent=""
  sourcePath=""
  droppedFile=null
  $("search").value=""
  filename=name
  $("path").textContent=""
  $("version-tools").hidden=true
  $("drop").hidden=$("open").hidden=true
  $("work").hidden=false
  $("work").classList.add("importing")
  $("match-content").inert=true
  $("demo-placeholder").hidden=false
  $("import-progress").textContent="正在导入 "+name
  recalculate()
}
function endImport(){
  $("demo-placeholder").hidden=true
  $("match-content").inert=false
  $("work").classList.remove("importing")
}
function failImport(reason){
  showClipPanels(false)
  demo=null
  recordingHistory.load(null)
  endImport()
  $("work").hidden=true
  $("drop").hidden=false
  $("message").textContent=reason
  $("drop").classList.add("error")
  recalculate()
}
function acceptDemo(data){
  if(data.error)return failImport(data.error)
  data.roster=data.roster.filter(p=>isPlayerId(p.id))
  if(!data.roster.length)return failImport("未识别到有效 SteamID64，请选择包含玩家信息的 Demo")
  demo=data
  endImport()
  sourcePath=data.path||""
  showPaths()
  recalculate()
  recordingHistory.load(data)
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
function parseInBrowser(file,standalone=false,timeline=false){
  return new Promise((resolve,reject)=>{
    const parser=new Worker("worker.js")
    if(!standalone)worker=parser
    parser.onerror=()=>{parser.terminate();reject(Error("浏览器解析失败"))}
    parser.onmessage=({data})=>{
      parser.terminate()
      if(data.error || !data.roster?.some(p=>isPlayerId(p.id)) || ((!timeline||!standalone)&&!data.events?.length))
        reject(Error(data.error||"未获取到玩家或击杀事件"))
      else resolve(data)
    }
    parser.postMessage(timeline?{file,timeline}:file)
  })
}
async function fileProtocol(file){
  const b=new Uint8Array(await file.slice(0,65552).arrayBuffer())
  let i=16
  function read(){
    let value=0
    for(let shift=0;shift<=28&&i<b.length;shift+=7){
      const byte=b[i++]
      value+=(byte&127)*2**shift
      if(byte<128)return value
    }
    throw Error("Demo 文件头不完整")
  }
  if(read()!==1)return null
  read()
  const length=read(),end=Math.min(i+length,b.length)
  while(i<end){
    const tag=read()
    if(tag===16)return read()
    switch(tag&7){
      case 0:read();break
      case 1:i+=8;break
      case 2:{const size=read();i+=size;break}
      case 5:i+=4;break
      default:return null
    }
  }
  return null
}
function demoReceiver(uploaded,report){
  const events=[],chunks=[],streams={}
  return (value,port)=>{
    if(value.state==="cancel")return null
    if(value.state==="parsing"){
      if(report)report("正在解析 "+value.name)
      else beginImport(value.name)
    }
    if(value.state==="converting"||value.state==="analyzing"){
      const message=value.message||"正在准备解析 "+(uploaded?.name||value.name||"Demo")
      if(report)report(message)
      else $("import-progress").textContent=message
    }
    if(value.state==="events")events.push(...value.events)
    if(value.state==="transitionEvents"&&["shots","damages","actions","playerEconomies"].includes(value.kind)){
      (streams[value.kind]??=[]).push(...value.rows)
    }
    if(value.state==="ready"){
      const paths=uploaded?{name:uploaded.name,original:null}:{}
      return {...value,...paths,...streams,events:events.concat(value.events)}
    }
    if(value.state==="browserChunk"){
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(value.chunk):
        Uint8Array.from(atob(value.chunk),byte=>byte.charCodeAt(0))
      chunks.push(bytes)
      if(report)report("正在读取录像供浏览器解析")
      else $("import-progress").textContent="正在读取录像供浏览器解析"
      port.postMessage({next:true})
    }
    if(value.state==="browserReady"){
      const file=value.useUploaded?uploaded:new Blob(chunks)
      return {...value,browserFile:file,name:uploaded?.name||value.name}
    }
  }
}
async function finishNativeImport(result,report,timeline=false){
  if(!result?.browserFile)return result
  const {browserFile,...metadata}=result
  if(report)report("正在用浏览器解析录像")
  else $("import-progress").textContent="正在用浏览器解析录像"
  return {...await parseInBrowser(browserFile,!!report,timeline),...metadata,browserParsed:true}
}
function needsNativeDemoImport(protocol){
  // Include older demos so the helper can report the unsupported protocol.
  return Number.isInteger(protocol)&&protocol>0&&protocol<=14141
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
    const protocol=native?await fileProtocol(file).catch(()=>null):null
    if(needsNativeDemoImport(protocol))return acceptDemo(await transferFile(file,true))
    // Valve recordings can fail with EntityNotFound in the bundled WASM.
    // Also retry renamed demos through CS:DM when the browser parser fails.
    if(native&&official){
      try{return acceptDemo(await transferFile(file,true))}
      catch(e){
        try{return acceptDemo(await parseInBrowser(file,false,true))}
        catch{throw e}
      }
    }
    let parsed
    try{parsed=await parseInBrowser(file,false,true)}
    catch(e){
      if(!native)throw Error("浏览器无法解析这份录像，请使用装有本机助手的扩展打开。"+e.message)
      return acceptDemo(await transferFile(file,true))
    }
    if(native&&needsNativeDemoImport(Number(parsed.header?.network_protocol)))return acceptDemo(await transferFile(file,true))
    acceptDemo(parsed)
  }catch(e){failImport("解析失败 · "+e.message)}
  finally{importing=false;$("choose").disabled=$("browser-open").disabled=false}
}
async function pickDemo(path){
  if(busy||importing)return
  if(!globalThis.chrome?.runtime?.connectNative)return $("file").click()
  importing=true
  $("choose").disabled=$("open").disabled=$("browser-open").disabled=true
  try{
    const result=await nativeTransfer(path?{action:"openCsdmDemo",path,timeline:true}:{action:"pickDemo",timeline:true},demoReceiver())
    if(result)acceptDemo(await finishNativeImport(result,null,true))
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
async function transferFile(file,analyze,report){
  const receive=demoReceiver(file,report)
  const result=await nativeTransfer({action:analyze?"importDemo":"cacheDemo",size:file.size,name:file.name,...(analyze?{timeline:true}:{})},async(msg,port)=>{
    if(msg.state==="cached"){if(!report)demo.output=msg.output;return msg.path}
    if(msg.state!=="next")return receive(msg,port)
    const start=msg.offset
    const progress="正在保存本地副本 · "+Math.floor(start/file.size*100)+"%"
    if(report)report(progress)
    else $(analyze?"import-progress":"status").textContent=progress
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
  return finishNativeImport(result,report,analyze)
}
$("open").onclick=$("drop").onclick=()=>pickDemo()
$("browser-open").onclick=e=>{e.stopPropagation();$("file").click()}
$("file").onchange=e=>{load(e.target.files[0]);e.target.value=""}
document.ondragover=e=>{e.preventDefault();if(!$("editor-page").hidden)document.body.classList.add("dragging")}
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("dragging")}
document.ondrop=e=>{
  e.preventDefault()
  document.body.classList.remove("dragging")
  if(!$("editor-page").hidden)load([...e.dataTransfer.files].find(f=>/\.dem$/i.test(f.name))||e.dataTransfer.files[0])
}
