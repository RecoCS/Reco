(() => {
  const panel = document.getElementById("hlae")
  const text = document.getElementById("hlae-status")
  const button = document.getElementById("hlae-check")
  const version = document.getElementById("hlae-version")
  function render(result) {
    const pending = ["checking", "downloading", "verifying"].includes(result.state)
    panel.dataset.state = result.state
    if (result.version != null) version.textContent = result.version
    const time = result.time && !pending
      ? " · " + new Date(result.time).toLocaleTimeString("zh-CN") : ""
    text.textContent = result.message + time
    text.title = [result.detail, result.path, result.backup && "原版本备份 " + result.backup]
      .filter(Boolean).join("\n")
    button.disabled = pending
    document.getElementById("check-label").textContent = result.state === "checking" ? "检查中…" :
      pending ? "更新中…" : result.state === "error" ? "重试" : "检查更新"
  }

  async function check() {
    button.disabled = true
    try {
      await chrome.runtime.sendMessage({type:"check-hlae"})
    } catch (error) {
      render({state:"error",message:"请在 Chrome 扩展中重新打开页面以更新 HLAE",detail:error.message})
    }
  }
  globalThis.chrome?.runtime?.onMessage?.addListener(message => {
    if (message?.type === "hlae-status") render(message.value)
  })
  button.onclick = check
  check()
})()

