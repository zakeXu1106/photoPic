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
const styles=['true','natural','cream','warm']
function settings({power,plan,style}){return {power,plan,style}}

function processor(){
  let worker
  try{worker=new Worker('worker.js')}catch{}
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
        worker.postMessage({image,settings:options},[image.data.buffer])
      })
    },
    close(){worker?.terminate()}
  }
}
const preview=processor()
let revision=0, drawing=false
function render(){
  if(!active)return
  const {power,style,plan}=active
  $('power').value=power
  $('amount').value=power+'%'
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
    const pixels=active.power?await preview.apply(image,settings(active)):image
    if(version!==revision||!active)return
    after.getContext('2d').putImageData(pixels,0,0)
    const actions=[...active.plan.actions]
    if(active.style!=='true')actions.push({natural:'清透调色',warm:'暖色调',cream:'柔和反差'}[active.style])
    $('diagnosis').textContent=active.power?actions.join(' · ')||'光线均衡，保留原色':'已还原原图'
    $('poster').disabled=false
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
  $('save').disabled=true
  const image=new Image()
  image.src=photo.url
  try{await image.decode()}finally{if(request===selection)$('save').disabled=false}
  if(request!==selection)return
  active=photo
  const original=bitmap(image,1280)
  resetView()
  $('size').textContent=image.naturalWidth+' × '+image.naturalHeight+' px'
  for(const c of [before,after]){
    c.width=original.width
    c.height=original.height
  }
  for(const c of [before,after])c.getContext('2d',{willReadFrequently:true}).drawImage(original,0,0)
  const tile=bitmap(image,160)
  const ctx=tile.getContext('2d',{willReadFrequently:true})
  for(const style of styles){
    ctx.clearRect(0,0,tile.width,tile.height)
    ctx.drawImage(image,0,0,tile.width,tile.height)
    const pixels=ctx.getImageData(0,0,tile.width,tile.height)
    ctx.putImageData(enhance(pixels,{plan:photo.plan,style,power:75}),0,0)
    $(style).querySelector('img').src=tile.toDataURL()
  }
  $('count').textContent=photo.demo?'AI 生成样片':(photos.indexOf(photo)+1)+' / '+photos.length
  Array.from($('thumbs').children).forEach((b,i)=>b.classList.toggle('selected',photos[i]===photo))
  $('slider').value=46
  compare()
  render()
  if($('modal').open&&!$('form').hidden)drawCard()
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
async function load(list){
  if(importing)return
  importing=true
  $('upload').disabled=true
  const next=[]
  for(const file of list){
    const url=file?URL.createObjectURL(file):'demo.jpg'
    try{
      const img=new Image()
      img.src=url
      await img.decode()
      const mini=bitmap(img,120)
      const sample=bitmap(img,512)
      const plan=diagnose(sample.getContext('2d').getImageData(0,0,sample.width,sample.height))
      next.push({url,thumb:mini.toDataURL(),demo:!file,power:75,style:'natural',plan})
    }catch{ URL.revokeObjectURL(url) }
  }
  try{
    if(next.length){
      discard()
      photos=next
      $('clear').hidden=next[0].demo
      if(next.length>1)next.forEach((photo,i)=>{
        const button=document.createElement('button')
        const img=new Image()
        img.alt='照片 '+(i+1)
        img.src=photo.thumb
        button.append(img)
        button.onclick=()=>select(photo).catch(()=>notify('无法读取该照片'))
        $('thumbs').append(button)
      })
      await select(next[0])
    }
    if(next.length<list.length)notify('已跳过 '+(list.length-next.length)+' 张无法读取的照片，请尝试 JPEG 或 PNG')
  }catch{notify('照片加载失败，请尝试较小的图片')}
  finally{importing=false;$('upload').disabled=false}
}
$('upload').onclick=()=>{
  if(active&&!active.demo&&!confirm('重新导入会清除本次编辑，请先保存需要的成片。继续吗？'))return
  $('files').click()
}
$('files').onchange=e=>{
  const list=Array.from(e.target.files)
  e.target.value=''
  if(list.length>10)return notify('一次最多选择 10 张，请重新选择')
  if(list.length)load(list)
}
$('clear').onclick=()=>{
  if(!importing&&confirm('清除本次照片和海报内容？设备原图不会被删除。'))load([null])
}
function adjust(values){
  if(!active)return
  Object.assign(active,values)
  render()
}
$('power').oninput=e=>adjust({power:+e.target.value})
$('reset').onclick=()=>adjust({power:0,style:'true'})
$('auto').onclick=()=>{adjust({power:75});$('slider').value=28;compare();}
for(const id of styles)$(id).onclick=()=>adjust({style:id,power:active?.power||75})
async function save(canvas,name){
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob)throw new Error('无法编码图片')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download='photoPic-'+name+'-'+Date.now()+'.png'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  notify('已请求下载，请查看浏览器下载记录')
}
$('save').onclick=async()=>{
  if(!active||importing)return
  const photo=active, options=settings(photo)
  const button=$('save'), label=button.innerHTML
  const task=processor()
  const canvas=document.createElement('canvas')
  $('upload').disabled=$('clear').disabled=button.disabled=true
  $('thumbs').inert=true
  button.textContent='准备原图…'
  try{
    const img=new Image()
    img.src=photo.url
    await img.decode()
    const w=canvas.width=img.naturalWidth
    const h=canvas.height=img.naturalHeight
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(img,0,0)
    if(ctx.isContextLost?.())throw new Error('无法分配画布')
    // Include neighbouring rows for the spatial filter. Carry forward the
    // unedited last row of each strip to avoid seams at tile boundaries.
    let lastRow
    for(let y=0;options.power && y<h;y+=256){
      const rows=Math.min(256,h-y), top=y?1:0
      const strip=ctx.getImageData(0,y-top,w,rows+top+(y+rows<h?1:0))
      if(lastRow)strip.data.set(lastRow)
      const end=(rows+top)*w*4
      lastRow=strip.data.slice(end-w*4,end)
      const edited=await task.apply(strip,options)
      ctx.putImageData(edited,0,y-top,0,top,w,rows)
      button.textContent='导出 '+Math.floor((y+rows)*100/h)+'%'
    }
    if(ctx.isContextLost?.())throw new Error('画布失效')
    await save(canvas,'photo')
  }catch{
    notify('原尺寸导出失败，请检查设备内存或换用较小的照片')
  }finally{
    task.close()
    canvas.width=0
    $('upload').disabled=$('clear').disabled=button.disabled=false
    $('thumbs').inert=false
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
$('privacy').onclick=()=>show('照片留在你的设备上','照片与填写的文字只在当前页面处理，不上传、不训练。关闭页面或清除本次照片即可丢弃编辑内容。下载的副本由你管理，原图不会被覆盖。<br><br>原型支持一次导入 1–10 张，照片按原始像素尺寸导出为 PNG，不保留拍摄元数据。')
$('tips').onclick=()=>show('在家拍纪念照','<b>百天 · 安心躺拍</b><br>在平整安全的地垫上铺浅色布，让窗光从侧面照来。家长在旁看护，从宝宝正上方稳握手机，留出手脚空间。<br><br><b>半岁 · 怀抱合影</b><br>家长坐稳抱好宝宝，靠近窗户，镜头与宝宝视线齐平，用玩具吸引目光。不要强行独坐或在高处摆拍。')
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
$('form').oninput=drawCard
$('poster').onclick=()=>{if(active&&!importing){drawCard();show('成长纪念海报')}}
load([null])
