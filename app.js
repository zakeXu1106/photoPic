'use strict'
const $ = id => document.getElementById(id)
const paths = {
  shield:'M12 2 3 6v6q1 6 9 10 8-4 9-10V6Z M8 12l3 3 5-6',
  reset:'M4 4v6h6 M4 10a9 9 0 1 1 1 7',
  save:'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  add:'M13 4H3v17h18V11M18 2v6m-3-3h6M4 18l6-6 4 4 3-3 4 4 M8 8h.1',
  pic:'M3 3h18v18H3z M3 17l6-6 5 5 3-3 4 4M15 8h1',
  magic:'M3 19 15 7l3 3L6 22Zm9-9 3 3M7 2v6M4 5h6m9-3v4m-2-2h4m-2 11v6m-3-3h6'
}
document.querySelectorAll('i').forEach(i => {
  i.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[i.dataset.i]+'"/></svg>'
})
const before=$('before'), after=$('after'), card=$('card')
let photos=[], active, timer, importing=false, selection=0
function notify(text){
  clearTimeout(timer)
  $('notice').textContent=text
  timer=setTimeout(()=>$('notice').textContent='',3500)
}
function compare(){
  $('frame').style.setProperty('--pos',$('slider').value+'%')
}
const slider=$('slider')
slider.oninput=compare
function moveSplit(event){
  const rect=slider.getBoundingClientRect()
  slider.value=100*(event.clientX-rect.left)/rect.width
  compare()
}
const frame=$('frame'), points=new Map()
let zoom=1, dx=0, dy=0, hold, gesture
function transform(){
  dx=clamp(dx,-frame.clientWidth*(zoom-1)/2,frame.clientWidth*(zoom-1)/2)
  dy=clamp(dy,-frame.clientHeight*(zoom-1)/2,frame.clientHeight*(zoom-1)/2)
  for(const c of [before,after])c.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')'
  $('zoom').textContent=zoom===1?'放大查看':'重置视图'
}
function resetView(){
  zoom=1
  dx=dy=0
  transform()
}
$('zoom').onclick=()=>{zoom=zoom===1?2:1;transform()}
function distance(){
  const [a,b]=points.values()
  return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
}
function cancelHold(){
  clearTimeout(hold)
  frame.classList.remove('holding')
}
slider.onpointerdown=e=>{
  e.preventDefault()
  slider.setPointerCapture(e.pointerId)
  points.set(e.pointerId,e)
  cancelHold()
  if(points.size>1){
    gesture={pinch:Math.max(1,distance()),zoom}
    return
  }
  const rect=frame.getBoundingClientRect()
  const near=Math.abs(e.clientX-rect.left-rect.width*slider.value/100)<25
  gesture={x:e.clientX,y:e.clientY,dx,dy,pan:zoom>1&&!near}
  hold=setTimeout(()=>frame.classList.add('holding'),360)
}
slider.onpointermove=e=>{
  if(!points.has(e.pointerId))return
  points.set(e.pointerId,e)
  if(gesture.pinch){
    if(points.size>=2){
      zoom=clamp(gesture.zoom*distance()/gesture.pinch,1,4)
      transform()
    }
    return
  }
  const x=e.clientX-gesture.x,y=e.clientY-gesture.y
  if(Math.hypot(x,y)<5&&!gesture.moved)return
  gesture.moved=true
  cancelHold()
  if(gesture.pan){dx=gesture.dx+x;dy=gesture.dy+y;transform()}
  else moveSplit(e)
}
slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=e=>{
  if(!points.delete(e.pointerId))return
  if(e.type==='pointerup'&&!gesture.pinch&&!gesture.moved&&!gesture.pan&&!frame.classList.contains('holding'))moveSplit(e)
  cancelHold()
}
slider.oncontextmenu=e=>e.preventDefault()
// Limit the working bitmap on mobile. Recompute every adjustment from the original.
function bitmap(image,limit){
  const c=document.createElement('canvas')
  const ratio=Math.min(1,limit/Math.max(image.width,image.height))
  c.width=Math.max(1,Math.round(image.width*ratio))
  c.height=Math.max(1,Math.round(image.height*ratio))
  c.getContext('2d').drawImage(image,0,0,c.width,c.height)
  return c
}
const collectionLooks={
  baby:['奶油宝宝','柔和反差 · 暖白低饱和'],
  air:['日系空气感','明亮青蓝 · 轻盈阴影'],
  studio:['韩系儿童摄影','清亮粉调 · 通透高光'],
  sun:['法式暖阳','琥珀高光 · 温暖浓郁'],
  doc:['自然纪实','中性色彩 · 真实明暗'],
  cinema:['旅行电影感','青橙分调 · 深邃暗部'],
  woods:['森系户外','松绿阴影 · 柔和黄绿'],
  mono:['高级黑白','全图去色 · 保留面部明暗层次']
}
for(const [id,[name]] of Object.entries(collectionLooks)){
  const button=document.createElement('button')
  button.id=id
  const preview=new Image()
  preview.alt=''
  button.append(preview,name)
  $('libraryLooks').append(button)
}
const styles=['true','natural','cream','warm',...Object.keys(collectionLooks)]
function settings({power,plan,style,protect,fill,clean,blur,patches,tune,set,brush,repairPreview=false}){
  // Avoid copying the entire blurred layer for every worker tile by default.
  const {mask,softened,candidates,audit,...tone}=plan
  if(clean||blur||tune.bg||collectionLooks[style])tone.mask=mask
  if(blur)tone.softened=softened
  const scene=set&&mask&&composeSet(plan,set,brush,repairPreview)
  return {power,plan:tone,style,protect,fill,clean,blur,patches,tune,scene}
}
const controls=['protect','fill','clean','blur']
function updatePortrait(){
  const count=active.plan.candidates?.length||0
  const automatic=active.patches.filter(p=>!p.manual).length
  $('lasso').disabled=active.pending||!active.scanned
  $('lasso').textContent=$('lasso').disabled?'分析中，稍后可圈选…':'手动圈选 · 杂物 / 小路人'
  $('clutter').disabled=!count||active.pending
  let label='未发现适合清除的小杂物'
  if(!active.scanned)label='正在检查背景…'
  else if(!active.plan.mask)label='已跳过自动检测，仍可手动圈选'
  else if(automatic)label='已清除 '+automatic+' 处 · 重新选择'
  else if(count)label='发现 '+count+' 处疑似杂物 · 查看对比'
  $('clutter').textContent=label
  $('save').disabled=$('share').disabled=$('detail').disabled=!active.scanned || active.pending
  if(!active.scanned){
    $('faceStatus').textContent='本地分析中…'
    $('faceNote').textContent='已显示基础精修，人像分析完成后可导出'
    for(const id of controls){$(id).disabled=true;$(id).checked=false}
    return
  }
  const {faces=[],mask}=active.plan
  $('faceStatus').textContent=active.failed?'使用基础精修':active.plan.zones?'精细分区 · '+active.plan.zones.count+' 张脸':faces.length?'检测到 '+faces.length+' 张脸':'未检测到清晰正脸'
  for(const id of controls){
    $(id).disabled=!faces.length || ((id==='clean'||id==='blur')&&!mask) || (id==='fill'&&!active.plan.zones&&!faces.some(f=>f.lift))
    $(id).checked=!$(id).disabled && active[id] && active.power>0
  }
  $('faceNote').textContent=active.failed?'设备或模型不可用，已关闭局部处理':!faces.length?'换一张光线充足、脸部清晰的照片试试':!mask?'未可靠分离背景，已保留原背景':(active.clean||active.blur)&&active.power?'可关闭背景效果检查发丝边缘':active.plan.zones?'分区柔肤保留眉眼与嘴唇，眼神光只增强已有反光':'当前使用基础人像补光'
}
for(const id of controls)$(id).onchange=()=>adjust({[id]:$(id).checked,power:active.power||75})

function processor(){
  let worker,lastPlate
  try{worker=new Worker('worker.js?v=studio2')}catch{}
  return {
    apply(image,options){
      if(!worker)return Promise.resolve(enhance(image,options))
      return new Promise((resolve,reject)=>{
        worker.onmessage=e=>resolve(e.data)
        worker.onerror=e=>{
          e.preventDefault()
          worker.terminate()
          worker=null
          reject(new Error('图像处理线程不可用'))
        }
        // Keep a single textile in the worker rather than copying it for every strip.
        const plate=options.scene?.plate
        const payload=plate&&plate===lastPlate?{...options,scene:{...options.scene,plate:null}}:options
        worker.postMessage({image,settings:payload},[image.data.buffer])
        if(plate)lastPlate=plate
      })
    },
    close(){worker?.terminate()}
  }
}
const preview=processor()
let revision=0, drawing=false
function render(){
  if(!importing)saveProject()
  if(!active)return
  $('undo').disabled=!active.undo.length
  $('redo').disabled=!active.redo.length
  updatePortrait()
  themeControls(active)
  studioControls(active)
  const {power,style,plan}=active
  $('power').value=power
  $('amount').value=power+'%'
  $('lookNote').textContent=collectionLooks[style]?.join(' · ')||'基础风格 · '+$(style).textContent
  for(const id of styles){
    $(id).classList.toggle('selected',id===style)
    $(id).setAttribute('aria-pressed',id===style)
  }
  $('scene').textContent=plan.scene
  $('warning').textContent=plan.warning
  $('diagnosis').textContent='处理中…'
  $('poster').disabled=true
  revision++
  if(!drawing)paint()
}
// While dragging, discard obsolete frames and render only the latest request.
async function paint(){
  drawing=true
  const version=revision
  try{
    const image=before.getContext('2d').getImageData(0,0,before.width,before.height)
    const pixels=(active.power||active.set||active.patches.length)?await preview.apply(image,settings(active)):image
    if(version!==revision||!active)return
    after.getContext('2d').putImageData(pixels,0,0)
    const actions=[...active.plan.actions]
    if($('fill').checked)actions.push('面部补光')
    if($('protect').checked)actions.push('肤色保护')
    if($('blur').checked)actions.push('柔焦背景')
    if($('clean').checked)actions.push('背景净化')
    if(active.style!=='true')actions.push(collectionLooks[active.style]?.[0]||{natural:'清透调色',warm:'暖色调',cream:'柔和反差'}[active.style])
    $('diagnosis').textContent=active.power?actions.join(' · ')||'光线均衡，保留原色':'已还原原图'
    if(active.patches.length)$('diagnosis').textContent=(active.power?$('diagnosis').textContent+' · ':'')+'清除杂物 '+active.patches.length+' 处'
    if(active.set&&active.plan.mask)$('diagnosis').textContent=qualityIssue(active)||setName(active.set)+' · '+(active.power?'人像精修':'保留原图人物')
    $('poster').disabled=!active.scanned||active.pending||!!qualityIssue(active)
    if($('modal').open&&!$('form').hidden)drawCard()
  }catch{
    $('diagnosis').textContent='预览失败，请重新点击一键精修'
  }finally{
    drawing=false
    if(version!==revision&&active)paint()
  }
}
async function select(photo){
  const request=++selection
  if(active)active.pending=true
  $('share').disabled=$('save').disabled=true
  $('lasso').disabled=$('clutter').disabled=$('poster').disabled=$('detail').disabled=true
  const image=new Image()
  image.src=photo.url
  try{await image.decode()}catch(error){
    if(request===selection&&active){active.pending=false;render()}
    throw error
  }
  if(request!==selection)return
  active=photo
  active.pending=false
  const original=bitmap(image,1280)
  resetView()
  $('size').textContent=image.naturalWidth+' × '+image.naturalHeight+' px'+(Math.min(image.naturalWidth,image.naturalHeight)<1000?' · 分辨率较低，大幅打印可能模糊':'')
  for(const c of [before,after]){
    c.width=original.width
    c.height=original.height
  }
  for(const c of [before,after])c.getContext('2d',{willReadFrequently:true}).drawImage(original,0,0)
  refreshStyles(photo)
  $('count').textContent=photo.demo?'AI 生成样片':(photos.indexOf(photo)+1)+' / '+photos.length
  Array.from($('thumbs').children).forEach((b,i)=>b.classList.toggle('selected',photos[i]===photo))
  $('slider').value=photo.set?0:46
  compare()
  render()
  if(photo.scanned)return
  // Show the base edit immediately. Never attach a late result to a different photo.
  photo.analysis??=portraitEngine(bitmap(image,512),photo.demo,image)
  photo.analysis.then(result=>{
    if(!photos.includes(photo))return
    photo.failed=!result
    photo.scanned=true
    if(result)Object.assign(photo.plan,result)
    if(photo.demo&&photo.plan.mask)photo.plan.demo=true
    if(request!==selection || active!==photo)return
    refreshStyles(photo)
    render()
  })
}
function refreshStyles(photo){
  const tile=bitmap(before,160)

  const ctx=tile.getContext('2d',{willReadFrequently:true})
  for(const style of styles){
    ctx.clearRect(0,0,tile.width,tile.height)
    ctx.drawImage(before,0,0,tile.width,tile.height)
    const pixels=ctx.getImageData(0,0,tile.width,tile.height)
    ctx.putImageData(enhance(pixels,{...settings({...photo,style}),power:75}),0,0)
    $(style).querySelector('img').src=tile.toDataURL()
  }
}
function discard(){
  for(const photo of photos)URL.revokeObjectURL(photo.url)
  revision++
  active=null
  selection++
  photos=[]
  $('thumbs').replaceChildren()
  $('clear').hidden=true
  card.width=1440
  for(const input of $('form').querySelectorAll('input'))input.value=''
}
let startBackdrops
const backdropsReady=new Promise(resolve=>{startBackdrops=resolve})
async function load(list,project=null){
  startBackdrops()
  if(importing)return
  importing=true
  $('upload').disabled=true
  $('thumbs').inert=true
  const next=[]
  let heic=false
  for(const [index,file] of list.entries()){
    const url=file?URL.createObjectURL(file):'demo.jpg'
    try{
      const img=new Image()
      img.src=url
      await img.decode()
      const sample=bitmap(img,512)
      const plan=diagnose(sample.getContext('2d').getImageData(0,0,sample.width,sample.height))
      next.push({file,url,name:file?.name||"样片",picked:true,tune:{},thumb:sample.toDataURL("image/jpeg",.9),demo:!file,undo:[],redo:[],protect:true,fill:true,clean:false,blur:false,patches:[],power:75,style:'natural',plan,...project?.items[index]})
    }catch{
      if(/\.hei[cf]$/i.test(file?.name))heic=true
      URL.revokeObjectURL(url)
    }
  }
  try{
    if(project&&next.length!==list.length){
      for(const p of next)URL.revokeObjectURL(p.url)
      if(!active)setTimeout(()=>load([null]),0)
      notify('项目原图无法完整读取，已保留原记录')
      return
    }
    if(next.length){
      if($('workspaceNav').hidden){
        $('welcome').hidden=true
        $('editor').hidden=false
        $('workspaceNav').hidden=false
        $('backEdit').textContent='继续精修 →'
      }
      discard()
      photos=next
      $('clear').hidden=next[0].demo
      $('pickNext').hidden=next.length<2
      if(next.length>1)next.forEach((photo,i)=>{
        const button=document.createElement('button')
        const img=new Image()
        img.alt='照片 '+(i+1)
        img.src=photo.thumb
        button.append(img)
        button.onclick=()=>select(photo).catch(()=>notify('无法读取该照片'))
        $('thumbs').append(button)
      })
      beginProject(project)
      await select(next[project?.index]||next[0])
      saveProject()
    }
    if(heic)notify("浏览器无法解码 HEIC，请先在相册导出 JPEG 再试")
    else if(next.length<list.length)notify('已跳过 '+(list.length-next.length)+' 张无法读取的照片，请尝试 JPEG 或 PNG')
  }catch{notify('照片加载失败，请尝试较小的图片')}
  finally{importing=false;$('upload').disabled=false;$('thumbs').inert=false}
}
$('upload').onclick=()=>{
  if(active&&!active.demo&&!confirm('即将切换项目，请确保当前项目已保存。继续吗？'))return
  $('files').click()
}
$('files').onchange=e=>{
  const list=Array.from(e.target.files)
  e.target.value=''
  if(list.length>10)return notify('一次最多选择 10 张，请重新选择')
  if(list.length)load(list)
}
$('clear').onclick=()=>{
  if(!importing)removeProject(projectId,true)
}
function edits({power,style,protect,fill,clean,blur,patches,tune,set,brush}){return {power,style,protect,fill,clean,blur,patches,tune,set,brush}}
function adjust(values,continuous=false){
  if(!active)return
  if(!continuous || !active.dragging){
    active.undo.push(edits(active))
    if(active.undo.length>30)active.undo.shift()
  }
  active.dragging=continuous
  active.redo=[]
  Object.assign(active,values)
  render()
}
function restore(from,to){
  if(!active?.[from].length)return
  active[to].push(edits(active))
  active.dragging=false
  Object.assign(active,active[from].pop())
  render()
}
$('undo').onclick=()=>restore('undo','redo')
$('redo').onclick=()=>restore('redo','undo')
$('power').oninput=e=>adjust({power:+e.target.value},true)
$('power').onchange=()=>{if(active)active.dragging=false;saveProject()}
$('reset').onclick=()=>adjust({power:0,style:'true',patches:[],tune:{},set:null,brush:[]})
$('auto').onclick=()=>{adjust({power:95,style:active?.style==='true'?'natural':active?.style});$('slider').value=12;compare();}
for(const id of styles)$(id).onclick=()=>adjust({style:id,power:active?.power||75})
// Decode an original-pixel crop around the face or viewport centre. Include
// one extra pixel at each edge for the same spatial filter as full export.
$('detail').onclick=async()=>{
  if(!active||importing)return
  const photo=active
  const img=new Image()
  img.src=photo.url
  try{await img.decode()}catch{return notify('无法读取原图')}
  if(active!==photo||$('modal').open)return
  const W=img.naturalWidth,H=img.naturalHeight
  const scale=Math.min(frame.clientWidth/W,frame.clientHeight/H)
  const focus=zoom===1?photo.plan.faces?.[0]:null
  const w=Math.min(360,W),h=Math.min(360,H)
  const centerX=focus?focus.x*W:W/2-dx/(zoom*scale)
  const centerY=focus?focus.y*H:H/2-dy/(zoom*scale)
  const left=clamp(Math.round(centerX-w/2),0,W-w)
  const top=clamp(Math.round(centerY-h/2),0,H-h)
  const x=Math.max(0,left-1),y=Math.max(0,top-1)
  const tile=document.createElement('canvas')
  tile.width=Math.min(W,left+w+1)-x
  tile.height=Math.min(H,top+h+1)-y
  const ctx=tile.getContext('2d')
  ctx.drawImage(img,-x,-y)
  const area=ctx.getImageData(0,0,tile.width,tile.height)
  const processed=enhance(area,{...settings(photo),originX:x,originY:y,fullWidth:W,fullHeight:H})
  show('原图像素对比','<div id="compareCrop"></div>放大并平移照片，可查看画面中心的其他细节。')
  for(const label of ['原图','精修']){
    if(label==='精修')ctx.putImageData(processed,0,0)
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    c.getContext('2d').drawImage(tile,x-left,y-top)
    const box=document.createElement('div')
    box.append(c,label)
    $('compareCrop').append(box)
  }
  $('modal').addEventListener('close',()=>$('info').replaceChildren(),{once:true})
}
// No changes to the photo until the user confirms the locally staged selection.
$('clutter').onclick=()=>{
  const photo=active
  if(!photo?.plan.candidates?.length)return
  const manual=photo.patches.filter(p=>p.manual)
  const automatic=photo.patches.filter(p=>!p.manual)
  const draft=new Set(automatic)
  show('检查背景杂物','<p>对比左侧原状和右侧清除预览。请保留玩具、纪念道具和支撑物。仅勾选想清除的区域。</p><div id="choices"></div><div id="confirmBar"><button id="keep">取消</button><button class="primary" id="apply"></button></div>')
  const apply=$('apply')
  const map=bitmap(before,650)
  map.id='spotMap'
  const pen=map.getContext('2d')
  photo.plan.candidates.forEach(({l,r,t,b,w,h},i)=>{
    const x=(l+r)*map.width/(2*w),y=(t+b)*map.height/(2*h)
    const radius=Math.max(16,(r-l+b-t)*map.width/(3*w))
    pen.beginPath()
    pen.arc(x,y,radius,0,Math.PI*2)
    pen.lineWidth=4
    pen.strokeStyle='#ed6548'
    pen.stroke()
    pen.fillStyle='#803820'
    pen.font='bold 23px sans-serif'
    pen.textAlign='center'
    const textY=y<map.height/2?y+radius+22:y-radius-6
    pen.strokeStyle='white'
    pen.strokeText(i+1,x,textY)
    pen.fillText(i+1,x,textY)
  })
  $('info').prepend(map)
  function update(){
    apply.disabled=draft.size===automatic.length&&automatic.every(p=>draft.has(p))
    apply.textContent=draft.size?'确认清除 '+draft.size+' 处':'恢复自动清除项'
  }
  photo.plan.candidates.forEach((patch,index)=>{
    const {l,r,t,b,w,h}=patch
    const row=document.createElement('label')
    const box=document.createElement('input')
    box.type='checkbox'
    box.checked=draft.has(patch)
    box.onchange=()=>{
      if(box.checked)draft.add(patch)
      else draft.delete(patch)
      update()
    }
    const side=Math.min(w,h,Math.max(54,3*(r-l),3*(b-t)))
    const x=clamp((l+r-side)/2,0,w-side),y=clamp((t+b-side)/2,0,h-side)
    const sx=before.width/w,sy=before.height/h
    const left=Math.floor(x*sx),top=Math.floor(y*sy)
    const width=Math.floor(side*sx),height=Math.floor(side*sy)
    const location=['左上','上方','右上','左侧','中间','右侧','左下','下方','右下'][Math.floor((l+r)*1.5/w)+3*Math.floor((t+b)*1.5/h)]
    row.append(box,'第 '+(index+1)+' 处 · '+location)
    const pair=document.createElement('div')
    for(const remove of [false,true]){
      const canvas=document.createElement('canvas')
      canvas.width=width;canvas.height=height
      const pixels=before.getContext('2d').getImageData(left,top,width,height)
      const result=enhance(pixels,{...settings(photo),patches:remove?[patch,...manual]:manual,
        originX:left,originY:top,fullWidth:before.width,fullHeight:before.height})
      canvas.getContext('2d').putImageData(result,0,0)
      canvas.setAttribute('aria-label',remove?'清除后':'清除前')
      pair.append(canvas)
    }
    row.append(pair)
    $('choices').append(row)
  })
  update()
  $('keep').onclick=()=>$('modal').close()
  apply.onclick=()=>{
    if(active===photo){adjust({patches:[...draft,...manual]});refreshStyles(photo)}
    $('modal').close()
  }
  $('modal').addEventListener('close',()=>$('info').replaceChildren(),{once:true})
}
function offerShare(file,w,h){
  show('保存与分享',' ')
  $('send').hidden=false
  const url=URL.createObjectURL(file)
  $('proof').src=$('download').href=url
  $('download').download=file.name
  $('fileInfo').textContent=w+' × '+h+' · '+file.type.slice(6).toUpperCase()+' · '+(file.size/1048576).toFixed(2)+' MB'
  const supported=navigator.share && navigator.canShare?.({files:[file]})
  $('native').hidden=!supported
  $('help').textContent=supported?'分享前请确认接收人。':'当前浏览器不支持文件分享，可下载后分享或长按图片保存。'
  $('native').onclick=async()=>{
    try{await navigator.share({files:[file]})}
    catch(e){if(e.name!=='AbortError')$('help').textContent='分享不可用，请下载后分享。'}
  }
  $('modal').addEventListener('close',()=>{
    $('send').hidden=true
    $('native').onclick=null
    $('proof').removeAttribute('src')
    $('download').removeAttribute('href')
    URL.revokeObjectURL(url)
  },{once:true})
}
async function encode(canvas,format){
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,format==='png'?'image/png':'image/jpeg',format==='small' ? .86 : .95))
  if(!blob)throw new Error('无法编码图片')
  return blob
}
async function save(canvas,name,format='png',sharing=false){
  const blob=await encode(canvas,format)
  const filename='photoPic-'+name+'-'+Date.now()+(blob.type==='image/jpeg'?'.jpg':'.png')
  if(sharing)return offerShare(new File([blob],filename,{type:blob.type}),canvas.width,canvas.height)
  downloadBlob(blob,filename)
}
function downloadBlob(blob,filename){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  notify('已请求下载，请查看浏览器下载记录')
}
$('save').onclick=()=>exportPhoto(false)
$('share').onclick=()=>exportPhoto(true)
async function exportPhoto(sharing){
  if(!active||importing)return
  const photo=active, options=settings(photo)
  if(qualityIssue(photo))return notify(qualityIssue(photo))
  if(photo.set&&!options.scene)return notify('当前无法换景，请恢复原背景或更换照片')
  const format=$('format').value
  const button=$(sharing?'share':'save'), label=button.innerHTML
  $('save').disabled=$('share').disabled=true
  $('workspaceNav').inert=true
  document.querySelector('main').inert=true
  $('privacy').disabled=true
  const task=processor()
  const canvas=document.createElement('canvas')
  $('upload').disabled=$('clear').disabled=button.disabled=true
  $('thumbs').inert=true
  $('sceneSave').textContent='准备原图…'
  button.textContent='准备原图…'
  try{
    await processPhoto(photo,options,format,task,canvas,p=>$('sceneSave').textContent=button.textContent='导出 '+p+'%')
    await save(canvas,'photo',format,sharing)
  }catch{
    notify('原尺寸导出失败，请检查设备内存或换用较小的照片')
  }finally{
    task.close()
    canvas.width=0
    $('upload').disabled=$('clear').disabled=button.disabled=false
    $('thumbs').inert=false
    $('save').disabled=$('share').disabled=$('privacy').disabled=false
    $('workspaceNav').inert=false
    document.querySelector('main').inert=false
    $('sceneSave').textContent='保存写真'
    button.innerHTML=label
  }
}
$('export').onclick=async()=>{
  try{await save(card,'poster');$('modal').close()}
  catch{$('export').textContent='保存失败，点击重试'}
}
function show(title,html=''){
  $('title').textContent=title
  $('info').innerHTML=html
  $('form').hidden=!!html
  $('modal').showModal()
}
document.querySelector('.close').onclick=()=>$('modal').close()
$('privacy').onclick=()=>show('照片留在你的设备上','照片在浏览器本地处理。选择云端生成并确认后，会向 Puter 及其绘图服务发送布景描述和你填写的文字，不发送照片、姓名或人脸关键点。请勿在描述中输入个人信息。主动分享时由系统将成片交给你选择的应用。首次使用默认关闭自动保存。勾选后，浏览器会记住偏好并在本机保存原图和编辑。清除项目和删除相册副本需分别操作，共用设备上的其他使用者也能访问。下载的副本由你管理，原图不会被覆盖。<br><br>原型支持一次导入 1–10 张，支持原尺寸 PNG、高清 JPEG 和长边最多 1600 像素的分享小图，不保留拍摄元数据。')
function drawCard(){
  const ctx=card.getContext('2d')
  const green=$('layout').selectedIndex===1
  const half=$('age').selectedIndex===1
  const name=$('nickname').value.trim()
  ctx.fillStyle=green?'#e0ebdf':'#fff4df'
  ctx.fillRect(0,0,1440,1920)
  const color=green?'#315448':'#914837'
  function line(value,y,size,font='serif'){
    ctx.textAlign='center'
    ctx.fillStyle=color
    ctx.font=size+'px '+font
    ctx.fillText(value,720,y,1260)
  }
  line(half?'✦   HALF BIRTHDAY   ✦':'✦   100 DAYS   ✦',112,53)
  const y=green?330:165
  ctx.fillStyle='#fff'
  ctx.fillRect(72,y,1296,1190)
  const scale=Math.min(1256/after.width,1150/after.height)
  const w=scale*after.width,h=scale*after.height
  ctx.drawImage(after,720-w/2,y+(1190-h)/2,w,h)
  line((name?name+' · ':'')+$('age').value+'快乐',green?255:1510,108)
  line($('date').value,1620,52,'sans-serif')
  const words=Array.from($('message').value)
  line(words.slice(0,16).join(''),1740,62)
  line(words.slice(16).join(''),1820,62)
  line('❀',1900,57)
}
$('form').oninput=()=>{drawCard();saveProject()}
$('poster').onclick=()=>{if(active&&!importing){drawCard();show('成长纪念海报')}}

async function processPhoto(photo,options,format,task,canvas,progress){
    if(photo.set&&!options.scene)throw Error('布景不可用')
    const img=new Image()
    img.src=photo.url
    await img.decode()
    const scale=format==='small'?Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)):1
    const w=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
    const h=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    if(format!=='png'){ctx.fillStyle='white';ctx.fillRect(0,0,w,h)}
    ctx.drawImage(img,0,0,w,h)
    if(ctx.isContextLost?.())throw new Error('无法分配画布')
    // Include neighbouring rows for the spatial filter. Carry forward the
    // unedited last row of each strip to avoid seams at tile boundaries.
    let lastRow
    for(let y=0;(options.power||options.scene||options.patches.length) && y<h;y+=256){
      const rows=Math.min(256,h-y), top=y?1:0
      const strip=ctx.getImageData(0,y-top,w,rows+top+(y+rows<h?1:0))
      if(lastRow)strip.data.set(lastRow)
      const end=(rows+top)*w*4
      lastRow=strip.data.slice(end-w*4,end)
      const edited=await task.apply(strip,{...options,originY:y-top,fullHeight:h})
      ctx.putImageData(edited,0,y-top,0,top,w,rows)
      progress(Math.floor((y+rows)*100/h))
    }
    if(ctx.isContextLost?.())throw new Error('画布失效')
}

$('dock').onclick=e=>{
  const id=e.target.dataset.tool
  if(!id)return
  const target=$(id)
  if(id==='upload')return target.click()
  if(id==='lasso'&&!target.disabled)return target.click()
  const preview=$('frame').parentElement
  const y=target.getBoundingClientRect().top+scrollY-preview.offsetHeight-16
  scrollTo(0,Math.max(0,y))

}

const rail=$('rail'),panel=rail.parentElement
const jumps=[...rail.children].map(button=>({button,target:$(button.dataset.jump)}))
function highlightTool(){
  if(!rail.offsetHeight)return
  const top=rail.getBoundingClientRect().bottom+22
  let current=jumps[0]
  for(const item of jumps)if(item.target.getBoundingClientRect().top<=top)current=item
  if(panel.scrollHeight-panel.scrollTop-panel.clientHeight<3)current=jumps.at(-1)
  for(const item of jumps)item.button.setAttribute('aria-current',String(item===current))
}
panel.addEventListener('scroll',highlightTool,{passive:true})
for(const {button,target} of jumps)button.onclick=()=>{
  const offset=target.getBoundingClientRect().top-rail.getBoundingClientRect().bottom-14
  panel.scrollTop=target.id==='upload'?0:panel.scrollTop+offset
  highlightTool()
}
highlightTool()
