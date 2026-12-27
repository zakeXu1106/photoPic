'use strict'
$('lasso').onclick=()=>{
  const photo=active
  if(!photo?.plan.mask)return
  const manual=photo.patches.filter(p=>p.manual)
  show('手动圈选消除',`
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
    hint.textContent='沿杂物外侧留一点空隙画圈，松手自动闭合。请避开人物和纪念道具。'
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
      patch=lassoPatch(source,points,photo.plan)
      const image=before.getContext('2d').getImageData(0,0,trace.width,trace.height)
      previewImage=enhance(image,{...settings(photo),patches:[...photo.patches,patch]})
      ctx.putImageData(previewImage,0,0)
      hint.textContent='清除预览 · 可直接重新画圈，确认后才会应用。'
      inspect.disabled=accept.disabled=false
    }catch(error){
      reset()
      hint.textContent=error.message
    }
  }
  trace.oncontextmenu=()=>false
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
  accept.onclick=()=>apply([...photo.patches,patch])
  $('restoreManual').hidden=!manual.length
  $('restoreManual').onclick=()=>apply(photo.patches.filter(p=>!p.manual))
  $('modal').addEventListener('close',()=>$('info').replaceChildren(),{once:true})
  reset()
}
