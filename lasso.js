'use strict'
$('lasso').onclick=()=>{
  const photo=active
  if(!photo?.scanned||photo.pending)return
  const manual=photo.patches.filter(p=>p.manual)
  show('手动圈选消除',`
    <label id="peopleMode"><input type="checkbox" id="allowPeople">移除小路人 · 允许圈选人物</label>
    <canvas id="trace" aria-label="用手指或鼠标圈选背景杂物"></canvas>
    <div id="traceHint" role="status"></div>
    <div id="traceControls">
      <button id="retry">重新圈选</button>
      <button id="inspect" disabled>查看清除前</button>
      <button id="accept" class="primary" disabled>确认清除</button>
    </div>
    <button id="restoreManual" hidden>恢复所有手动清除项</button>`)
  const trace=$('trace'), hint=$('traceHint'), accept=$('accept'), inspect=$('inspect')
  trace.width=before.width
  trace.height=before.height
  const ctx=trace.getContext('2d')
  const original=before.getContext('2d').getImageData(0,0,trace.width,trace.height)
  const prior=enhance(new ImageData(original.data.slice(),trace.width),settings(photo))
  const source=bitmap(before,1280)
  repair(original,photo.patches,0,0,trace.width,trace.height)
  source.getContext('2d').putImageData(original,0,0)
  let points=[],pointer=null,patch,previewImage
  function reset(){
    patch=previewImage=null
    points=[]
    accept.disabled=inspect.disabled=true
    inspect.textContent='查看清除前'
    ctx.putImageData(prior,0,0)
    hint.textContent=$('allowPeople').checked?'已放开人物保护，避开宝宝。只适用于简单背景中的小路人，每次圈一个。':
      (photo.plan.mask?'人物保护已开启。':'无法可靠保护人物，请避开宝宝。')+'沿小杂物外侧画圈，松手预览。'
  }
  function addPoint(e){
    const rect=trace.getBoundingClientRect()
    points.push({x:(e.clientX-rect.left)*trace.width/rect.width,
      y:(e.clientY-rect.top)*trace.height/rect.height})
  }
  trace.onpointerdown=e=>{
    if(pointer!==null||e.button!==0)return
    pointer=e.pointerId
    trace.setPointerCapture(pointer)
    reset()
    addPoint(e)
    ctx.lineWidth=2.5*trace.width/trace.clientWidth
    ctx.lineCap='round'
    ctx.strokeStyle='#f6502e'
    ctx.beginPath()
    ctx.moveTo(points[0].x,points[0].y)
  }
  trace.onpointermove=e=>{
    if(pointer!==e.pointerId)return
    addPoint(e)
    const {x,y}=points.at(-1)
    ctx.lineTo(x,y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x,y)
  }
  trace.onpointercancel=trace.onlostpointercapture=e=>{
    if(pointer===e.pointerId){pointer=null;reset()}
  }
  trace.onpointerup=e=>{
    if(pointer!==e.pointerId)return
    pointer=null
    addPoint(e)
    try{
      patch=lassoPatch(source,points,photo.plan,$('allowPeople').checked)
      const image=before.getContext('2d').getImageData(0,0,trace.width,trace.height)
      previewImage=enhance(image,{...settings(photo),patches:[...photo.patches,patch]})
      ctx.putImageData(previewImage,0,0)
      hint.textContent=patch.touchesPerson?'选区涉及人物，请检查宝宝及周围细节。确认后才会清除。':'清除预览 · 可直接重新画圈，确认后才会应用。'
      inspect.disabled=accept.disabled=false
    }catch(error){
      reset()
      hint.textContent=error.message
    }
  }
  trace.oncontextmenu=()=>false
  $('allowPeople').onchange=reset
  $('retry').onclick=reset
  inspect.onclick=()=>{
    const compare=inspect.textContent==='查看清除前'
    ctx.putImageData(compare?prior:previewImage,0,0)
    inspect.textContent=compare?'查看清除后':'查看清除前'
    hint.textContent=compare?'当前为清除前的照片':'当前为清除后的预览'
    accept.disabled=compare
  }
  function apply(patches){
    if(active===photo){adjust({patches});refreshStyles(photo)}
    $('modal').close()
  }
  accept.onclick=()=>{
    if(!patch)return
    if((patch.touchesPerson||!photo.plan.mask||$('allowPeople').checked)&&
      !confirm('选区可能包含人物。确认没有误圈宝宝或重要细节，并应用此次消除？'))return
    apply([...photo.patches,patch])
  }
  $('restoreManual').hidden=!manual.length
  $('restoreManual').onclick=()=>apply(photo.patches.filter(p=>!p.manual))
  $('modal').addEventListener('close',()=>$('info').replaceChildren(),{once:true})
  reset()
}
