const digitGlyphs={
  "0":["111","101","101","101","111"],"1":["010","110","010","010","111"],
  "2":["111","001","111","100","111"],"3":["111","001","111","001","111"],
  "4":["101","101","111","001","001"],"5":["111","100","111","001","111"],
  "6":["111","100","111","101","111"],"7":["111","001","010","010","010"],
  "8":["111","101","111","101","111"],"9":["111","101","111","001","111"],
  ":":["000","010","000","010","000"],".":["000","000","000","000","010"],
  "—":["000","000","111","000","000"]," ":["000","000","000","000","000"]
}

class DotNumber{
  constructor(element,slots,{glyphs=digitGlyphs,size="4px",gap="2px",on,off}={}){
    this.element=element
    this.slots=slots
    this.glyphs=glyphs
    this.rows=glyphs[" "].length
    this.columns=glyphs[" "][0].length
    this.dots=[]
    element.classList.add("dot-number")
    element.setAttribute("role","img")
    element.style.setProperty("--dot-columns",this.columns)
    for(const [token,value] of Object.entries({size,gap,on,off}))
      if(value)element.style.setProperty("--dot-"+token,value)
  }
  set(value,label=value){
    if(this.element.getAttribute("aria-label")!==label)this.element.setAttribute("aria-label",label)
    const text=value.padStart(this.slots," ")
    while(this.dots.length<text.length){
      const glyph=node(this.element,"span","")
      glyph.className="dot-glyph"
      glyph.setAttribute("aria-hidden","true")
      const dots=Array.from({length:this.rows*this.columns},()=>node(glyph,"span",""))
      this.dots.push(dots)
    }
    this.dots.forEach((dots,index)=>{
      const rows=this.glyphs[text[index]]||this.glyphs[" "]
      dots.forEach((dot,position)=>{
        const active=rows[Math.floor(position/this.columns)][position%this.columns]
        if(dot.dataset.on!==active){
          dot.style.transitionDelay=((index+position)*7)+"ms"
          dot.dataset.on=active
        }
      })
    })
  }
}

const libraryNumbers={
  count:new DotNumber($("library-count"),4),
  duration:new DotNumber($("library-duration"),5),
  size:new DotNumber($("library-size"),5),
  clock:new DotNumber($("library-record-clock"),8,{size:"clamp(3px, .48vw, 7px)",gap:"clamp(1px, .22vw, 3px)"})
}
const libraryDateLabel=new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"long",day:"numeric"})
let libraryDaySelected=null
function libraryDate(time){
  if(!Number.isFinite(time))return null
  const date=new Date(time)
  const parts=[date.getFullYear(),date.getMonth()+1,date.getDate()]
  return parts.map((value,index)=>String(value).padStart(index===0?4:2,"0")).join("-")
}
let libraryMonth=null
let libraryMonths=new Set(),libraryYears=[]
const libraryMonthPicker=$("library-month-picker")
const libraryMonthLabel=$("library-month-label")
const libraryMonthOptions=$("library-month-options")
let libraryPickerYear

function chooseLibraryMonth(month){
  if(!libraryMonths.has(month))return
  libraryMonth=month
  libraryMonthPicker.open=false
  libraryMonthLabel.focus()
  renderCsdm()
}
function drawLibraryMonthOptions(){
  $("library-year-label").textContent=libraryPickerYear+"年"
  for(const button of libraryMonthOptions.children){
    const month=libraryPickerYear+"-"+button.dataset.month
    button.disabled=!libraryMonths.has(month)
    button.setAttribute("aria-pressed",String(month===libraryMonth))
  }
  const yearIndex=libraryYears.indexOf(libraryPickerYear)
  const prev=$("library-year-prev"),next=$("library-year-next")
  const firstYear=yearIndex<=0,lastYear=yearIndex>=libraryYears.length-1
  if((firstYear&&document.activeElement===prev)||(lastYear&&document.activeElement===next))
    libraryMonthOptions.querySelector("button:not(:disabled)")?.focus()
  prev.disabled=firstYear
  next.disabled=lastYear
}
for(let month=1;month<=12;month++){
  const button=node(libraryMonthOptions,"button",month+"月")
  button.type="button"
  button.dataset.month=String(month).padStart(2,"0")
  button.onclick=()=>chooseLibraryMonth(libraryPickerYear+"-"+button.dataset.month)
}
libraryMonthPicker.ontoggle=()=>{
  if(!libraryMonthPicker.open||!libraryMonth)return
  libraryPickerYear=libraryMonth.slice(0,4)
  drawLibraryMonthOptions()
}
for(const [direction,offset] of [["prev",-1],["next",1]]){
  $("library-year-"+direction).onclick=()=>{
    const year=libraryYears[libraryYears.indexOf(libraryPickerYear)+offset]
    if(!year)return
    libraryPickerYear=year
    drawLibraryMonthOptions()
  }
}
$("library-month-latest").onclick=()=>chooseLibraryMonth([...libraryMonths].at(-1))
document.addEventListener("click",event=>{
  if(libraryMonthPicker.open&&!libraryMonthPicker.contains(event.target))libraryMonthPicker.open=false
})
libraryMonthPicker.addEventListener("focusout",event=>{
  if(event.relatedTarget&&!libraryMonthPicker.contains(event.relatedTarget))libraryMonthPicker.open=false
})
libraryMonthPicker.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&libraryMonthPicker.open){
    event.preventDefault()
    libraryMonthPicker.open=false
    libraryMonthLabel.focus()
  }
})

function moveLibraryMonth(offset){
  const months=[...libraryMonths]
  const month=months[months.indexOf(libraryMonth)+offset]
  if(!month)return
  libraryMonth=month
  renderCsdm()
}
function drawLibraryCalendar(entries,matches,loaded){
  const allCounts=new Map(),monthsWithDemos=new Set()
  let max=1
  for(const entry of entries){
    const key=libraryDate(entry.time)
    if(!key)continue
    monthsWithDemos.add(key.slice(0,7))
    const count=(allCounts.get(key)||0)+1
    allCounts.set(key,count)
    max=Math.max(max,count)
  }
  const months=[...monthsWithDemos].sort()
  libraryMonths=new Set(months)
  libraryYears=[...new Set(months.map(month=>month.slice(0,4)))]
  if(!libraryMonths.has(libraryMonth))libraryMonth=months.at(-1)??null
  if(!allCounts.has(libraryDaySelected))libraryDaySelected=null
  const monthIndex=months.indexOf(libraryMonth)
  $("library-month-prev").disabled=monthIndex<=0
  $("library-month-next").disabled=monthIndex>=months.length-1
  $("library-month-nav").hidden=$("library-calendar-grid").hidden=!libraryMonth
  $("library-period-all").setAttribute("aria-pressed",String(!libraryDaySelected))
  $("library-day-label").textContent=!loaded?"等待录像库数据":!libraryMonth?"暂无带日期的 Demo":libraryDaySelected?
    "已选 "+libraryDaySelected:""
  const days=$("library-days")
  const focused=days.contains(document.activeElement)?document.activeElement.dataset.day:null
  days.replaceChildren()
  if(!libraryMonth){
    libraryMonthPicker.open=false
    return
  }
  if(libraryMonthPicker.open){
    if(!libraryYears.includes(libraryPickerYear))libraryPickerYear=libraryMonth.slice(0,4)
    drawLibraryMonthOptions()
  }
  const [year,month]=libraryMonth.split("-").map(Number)
  const label=year+"年"+month+"月"
  libraryMonthLabel.firstElementChild.textContent=label
  libraryMonthLabel.setAttribute("aria-label","选择月份，"+label)
  const counts=new Map()
  for(const entry of matches){
    const key=libraryDate(entry.time)
    if(key?.startsWith(libraryMonth+"-"))counts.set(key,(counts.get(key)||0)+1)
  }
  const first=new Date(year,month-1,1)
  const start=(first.getDay()+6)%7
  const total=new Date(year,month,0).getDate()
  for(let index=0;index<42;index++){
    const day=index-start+1
    if(day<1||day>total){
      node(days,"span","").setAttribute("aria-hidden","true")
      continue
    }
    const date=new Date(year,month-1,day)
    const key=libraryDate(+date),count=counts.get(key)||0
    const button=node(days,"button",String(day))
    button.type="button"
    button.dataset.day=key
    const label=libraryDateLabel.format(date)+" · "+count+" 份 Demo"
    button.title=label
    button.setAttribute("aria-label",label)
    button.setAttribute("aria-pressed",String(libraryDaySelected===key))
    button.style.setProperty("--day-dot",count?(4+Math.sqrt(count/max)*10)+"px":"0px")
    button.onclick=()=>{
      libraryDaySelected=libraryDaySelected===key?null:key
      csdmPage=0
      renderCsdm()
    }
    if(focused===key)button.focus({preventScroll:true})
  }
}
$("library-month-prev").onclick=()=>moveLibraryMonth(-1)
$("library-month-next").onclick=()=>moveLibraryMonth(1)

function hasLibraryMeasure(value){
  return Number.isFinite(value)&&value>=0
}
function matchesLibrarySize(bytes,filter){
  if(!filter)return true
  if(!hasLibraryMeasure(bytes))return false
  if(filter==="small")return bytes<100e6
  if(filter==="medium")return bytes>=100e6&&bytes<500e6
  return bytes>=500e6
}
function libraryFileSize(bytes){
  if(bytes>=1e12)return [(bytes/1e12).toFixed(1),"TB"]
  if(bytes>=1e9)return [(bytes/1e9).toFixed(1),"GB"]
  return [(bytes/1e6).toFixed(1),"MB"]
}
function renderLibraryStats(shown,loaded){
  const durations=shown.filter(entry=>hasLibraryMeasure(entry.duration)&&entry.duration>0)
  const sizes=shown.filter(entry=>entry.available&&hasLibraryMeasure(entry.bytes))
  const minutes=durations.reduce((total,entry)=>total+entry.duration,0)/60
  const bytes=sizes.reduce((total,entry)=>total+entry.bytes,0)
  const [size,unit]=libraryFileSize(bytes)
  libraryNumbers.count.set(loaded?String(shown.length):"—",loaded?shown.length+" 份 Demo":"Demo 数量暂无")
  libraryNumbers.duration.set(durations.length?minutes.toFixed(1):"—",durations.length?minutes.toFixed(1)+" 分钟":"时长暂无")
  libraryNumbers.size.set(sizes.length?size:"—",sizes.length?size+" "+unit:"大小暂无")
  $("library-size-unit").textContent=unit
}

let libraryRecordingStart=null,libraryClockTimer
function updateLibraryClock(){
  const seconds=libraryRecordingStart===null?0:Math.floor((performance.now()-libraryRecordingStart)/1000)
  const text=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .map(value=>String(value).padStart(2,"0")).join(":")
  libraryNumbers.clock.set(text)
}
function setLibraryRecording(state,message){
  const card=$("library-record")
  if(state==="active"&&card.dataset.state!=="active"){
    libraryRecordingStart=performance.now()
    libraryClockTimer=setInterval(updateLibraryClock,1000)
  }else if(state!=="active"){
    clearInterval(libraryClockTimer)
  }
  card.hidden=false
  card.dataset.state=state
  $("library-record-state").textContent={active:"录制中",done:"已完成",error:"录制中断"}[state]
  $("library-record-detail").textContent=message
  updateLibraryClock()
}
updateLibraryClock()
new MutationObserver(()=>$("library-record-start").disabled=$("record").disabled)
  .observe($("record"),{attributes:true,attributeFilter:["disabled"]})
$("library-record-start").onclick=()=>$("record").click()
$("library-period-all").onclick=()=>{
  libraryDaySelected=null
  csdmPage=0
  renderCsdm()
}
