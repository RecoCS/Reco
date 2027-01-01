const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process"),assert=require("node:assert/strict")
const {setTimeout:sleep}=require("node:timers/promises")
const browser=process.argv[2]
const profile=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"csdemo-hlae-test-"))
const url="chrome-extension://nhkdimhkniogbpffhggkanemmhmnfkll/index.html"
const chrome=cp.spawn(browser,["--headless","--no-first-run","--no-default-browser-check","--user-data-dir="+profile,"--load-extension="+path.resolve("studio"),"--remote-debugging-port=0","about:blank"],{windowsHide:true})
chrome.stderr.on("data",b=>{if(/CONSOLE|extension error|native messaging/i.test(b)) console.log(String(b))})
async function waitFor(fn,timeout=50000){
  const deadline=Date.now()+timeout
  do {const value=await fn();if(value)return value;await sleep(200)} while(Date.now()<deadline)
  throw Error("Timed out")
}
let next=0
async function connect(wsUrl){
  const ws = new WebSocket(wsUrl)
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail})
  const pending=new Map()
  ws.onmessage=({data})=>{
    const {id,result,error}=JSON.parse(data)
    if(!pending.has(id))return
    const [ok,fail]=pending.get(id)
    pending.delete(id)
    if(error)fail(Error(error.message));else ok(result)
  }
  return (method,params={})=>new Promise((ok,fail)=>{
    const id=++next
    pending.set(id,[ok,fail])
    ws.send(JSON.stringify({id,method,params}))
  })
}
async function test(){
  const file=path.join(profile,"DevToolsActivePort")
  await waitFor(()=>fs.existsSync(file))
  const [port,endpoint]=fs.readFileSync(file,"utf8").trim().split(/\r?\n/)
  const base="127.0.0.1:"+port
  const send=await connect("ws://"+base+endpoint)
  try {
    const targets=()=>fetch("http://"+base+"/json/list").then(r=>r.json())
    await waitFor(async()=>(await targets()).some(t=>t.url===url.replace("index.html","background.js")),8000)
    const {targetId}=await send("Target.createTarget",{url})
    const tab=await waitFor(async()=>(await targets()).find(t=>t.id===targetId))
    const page=await connect(tab.webSocketDebuggerUrl)
    const run=async expression=>(await page("Runtime.evaluate",{expression,returnByValue:true})).result.value
    let last
    for(let i=0;i<2;i++){
      if(i===1)await run("document.querySelector('#hlae-check').click()")
      const result=await waitFor(async()=>{
        const state=await run("document.getElementById('hlae')?.dataset.state")
        if(!state)return false
        if(last!==state){console.log(state,await run("document.getElementById('hlae-status').textContent"));last=state}
        return !await run("document.querySelector('#hlae-check').disabled") && state
      })
      if(result==="error")console.log(await run("document.querySelector('#hlae-status').title"))
      assert.ok(["current","updated"].includes(result))
      assert.match(await run("document.querySelector('#hlae-version').textContent"),/^\d+\.\d+\.\d+$/)
    }
    for(const file of process.argv.slice(3)){
      const {root}=await page("DOM.getDocument")
      const {nodeId}=await page("DOM.querySelector",{nodeId:root.nodeId,selector:"#file"})
      await page("DOM.setFileInputFiles",{nodeId,files:[path.resolve(file)]})
      await waitFor(async()=>await run("!!demo?.profile || $('drop').classList.contains('error')"),125000)
      const summary=await run("demo ? [demo.header.network_protocol,demo.header.source,demo.players.length,demo.events.length,demo.profile.ready,$('version').textContent,$('game-status').textContent] : [$('message').textContent]")
      console.log(summary)
      assert.equal(summary[2],10)
      assert.ok(summary[3]>0)
      if(file.includes("match730_"))assert.equal(summary[1],"valve")
      if(!await run("!!sourcePath")){
        const cached=await page("Runtime.evaluate",{expression:"ensurePath()",awaitPromise:true,returnByValue:true})
        assert.ok(typeof cached.result.value==="string"&&cached.result.value.endsWith(".dem"),cached.result.description)
      }
      const test=await run(`(()=>{const picks=[...document.querySelectorAll("#players button:not(:disabled)")].slice(0,2)
        picks.forEach(x=>{x.click()})
        const jobs=playerJobs(sourcePath,selected,new Set([chosenId]),settings,demo.output,demo.detected)
        return [jobs.length,jobs.every(job=>job.cfg.sequences.every(seq=>seq.playerCameras[0].playerSteamId===job.id)),
          $("record").disabled,$("export").disabled,jobs[0]?.id===picks.at(-1).dataset.id,!!sourcePath,
          demo.rounds.length,jobs.every(j=>j.cfg.sequences.every(s=>s.showOnlyDeathNotices&&s.playersOptions.length===1
            &&s.playersOptions[0].steamId===j.id&&s.playersOptions[0].highlightKill&&!s.showXRay&&!s.showAssists
            &&s.deathNoticesDuration>(s.endTick-s.startTick)/demo.detected)),
          jobs.every(j=>j.cfg.ffmpegSettings.outputParameters.includes("drawtext=")&&j.cfg.ffmpegSettings.outputParameters.includes(playerLabel(j,settings.showPlayerSteamId))),
          jobs.map(j=>[j.cfg.sequences.length,j.cuts?.length]),settings.resolution,settings.framerate,demo.profile.game,demo.profile.canInstall,settings.autoVersion,settings.speed]})()`)
      console.log("jobs, cameras, record disabled, export disabled, last pick, path",test)
      assert.ok(test[0]===1&&test[1]&&test[2]===!summary[4]&&!test[3]&&test[4]&&test[5])
      assert.ok(test[6]>0&&test[7]&&test[8])
    }
  } finally {await send("Browser.close").catch(()=>{})}
}
test().catch(e=>{console.error(e);process.exitCode=1;chrome.kill()})
