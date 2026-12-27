chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL("index.html#csdm")}))

// Keep the native recording session alive if the dashboard tab closes.
chrome.runtime.onConnect.addListener(page=>{
  if(page.name!=="studio-recording"||page.sender?.id!==chrome.runtime.id)return
  let active=null,closed=false
  page.onDisconnect.addListener(()=>{closed=true})
  page.onMessage.addListener(request=>{
    if(request.action!=="recordBatch"||active)return
    active=chrome.runtime.connectNative("local.csdemo.studio")
    let done=false
    active.onMessage.addListener(result=>{
      if(["busy","error","done"].includes(result.state))done=true
      if(!closed)page.postMessage(result)
      if(done)active.disconnect()
    })
    active.onDisconnect.addListener(()=>{
      const error=chrome.runtime.lastError?.message
      if(!done){
        if(!closed)page.postMessage({state:"error",message:error||"录制助手已断开，正在检查默认版恢复状态"})
        chrome.alarms.create(retryAlarm,{delayInMinutes:1})
      }
    })
    active.postMessage(request)
  })
})

// One native connection per check, shared across simultaneously opened tabs.
const retryAlarm = "hlae-when-idle"
let host = null
let status = null
function publish(value) {
  status = value
  // A startup check or deferred update can finish with no dashboard open.
  chrome.runtime.sendMessage({type:"hlae-status", value}).catch(() => {})
}
function checkHlae() {
  if (host) return
  publish({state:"checking", message:"正在连接本机助手…"})
  try {
    const connection = chrome.runtime.connectNative("local.csdemo.studio")
    host = connection
    connection.onMessage.addListener(result => {
      if (connection !== host) return
      const state = result.state || "error"
      const pending = ["checking", "downloading", "verifying"].includes(state)
      if (!pending) {
        host = null
        connection.disconnect()
        if (state === "busy") {
          chrome.alarms.create(retryAlarm, {delayInMinutes:5})
          result.message += "，5 分钟后自动重试"
        } else {
          chrome.alarms.clear(retryAlarm)
        }
        if (state === "error") result.message = "检查或更新失败 · " + result.message
      }
      publish({...result, state, version:result.version ?? status.version, time:Date.now()})
    })
    connection.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message
      if (connection !== host) return
      host = null
      publish({state:"error", version:status.version, message:"本机助手连接中断，请检查助手注册并重试。", detail:error})
    })
    connection.postMessage({action:"updateHlae"})
  } catch (error) {
    host?.disconnect()
    host = null
    publish({state:"error", message:"无法启动本机助手", detail:String(error)})
  }
}
function checkAtStartup(){
  checkHlae()
  chrome.runtime.sendNativeMessage("local.csdemo.studio",{action:"checkDemoTools"}).catch(()=>{})
}
chrome.runtime.onStartup.addListener(checkAtStartup)
chrome.runtime.onInstalled.addListener(checkAtStartup)
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === retryAlarm) checkHlae()
})
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (request?.type !== "check-hlae" || sender.id !== chrome.runtime.id) return
  if (host) publish(status)
  else checkHlae()
  reply({accepted:true})
})

// Serialize file operations even when a dashboard reloads immediately after
// editing. Recording and update work use a separate native connection.
let settingsQueue = Promise.resolve()
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id || request?.type !== "recording-settings") return
  const action = request.settings ? "saveSettings" : "loadSettings"
  const run = settingsQueue.then(() => chrome.runtime.sendNativeMessage(
    "local.csdemo.studio", {action,settings:request.settings}
  ))
  settingsQueue = run.catch(() => {})
  run.then(reply, error => reply({state:"error", message:error.message}))
  return true
})
