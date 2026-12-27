const appearancePicker=document.getElementById("theme-picker")
const appearanceKey="reco.appearance"
const appearanceSystem=matchMedia("(prefers-color-scheme: dark)")
const appearanceLabels={system:"跟随系统",schedule:"按时间",light:"日间模式",dark:"夜间模式"}
let appearanceTimer

function applyAppearance(){
  const preference=localStorage.getItem(appearanceKey)
  const mode=Object.hasOwn(appearanceLabels,preference)?preference:"system"
  const now=new Date(),hour=now.getHours()
  const night=mode==="dark"||mode==="system"&&appearanceSystem.matches||
    mode==="schedule"&&(hour<7||hour>=19)
  document.documentElement.dataset.theme=night?"dark":"light"
  document.getElementById("theme-current").textContent=appearanceLabels[mode]
  for(const input of appearancePicker.querySelectorAll("input"))input.checked=input.value===mode
  clearTimeout(appearanceTimer)
  if(mode==="schedule"){
    const next=new Date(now)
    next.setHours(hour<7?7:hour<19?19:31,0,0,0)
    appearanceTimer=setTimeout(applyAppearance,next-now+50)
  }
}
appearancePicker.addEventListener("change",event=>{
  localStorage.setItem(appearanceKey,event.target.value)
  applyAppearance()
  appearancePicker.open=false
  appearancePicker.querySelector("summary").focus()
})
document.addEventListener("pointerdown",event=>{
  if(!appearancePicker.contains(event.target))appearancePicker.open=false
})
appearancePicker.addEventListener("keydown",event=>{
  if(event.key!=="Escape"||!appearancePicker.open)return
  appearancePicker.open=false
  appearancePicker.querySelector("summary").focus()
})
appearanceSystem.addEventListener("change",applyAppearance)
window.addEventListener("focus",applyAppearance)
window.addEventListener("storage",event=>{
  if(event.key===appearanceKey)applyAppearance()
})
applyAppearance()
