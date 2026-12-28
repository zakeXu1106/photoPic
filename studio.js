'use strict'
const dials={ev:'曝光',contrast:'对比度',high:'高光',dark:'阴影',temp:'色温',sat:'饱和度',face:'脸部明暗',smooth:'肤质柔化',eyes:'眼神光',even:'肤色均匀',bg:'背景明暗'}
for(const [key,label] of Object.entries(dials)){
  const row=document.createElement('label')
  row.innerHTML=label+'<input type="range" id="dial-'+key+'" min="'+(['smooth','eyes','even'].includes(key)?0:-50)+'" max="50" value="0"><output>0</output>'
  const input=row.querySelector('input')
  input.oninput=()=>adjust({tune:{...active.tune,[key]:+input.value},power:active.power||75},true)
  input.onchange=()=>{active.dragging=false;saveProject()}
  $('dials').append(row)
}
$('zero').onclick=()=>adjust({tune:{}})
function studioControls(photo){
  for(const key of Object.keys(dials)){
    const input=$('dial-'+key)
    const auto=photo.plan.zones&&photo.style!=='true'?{eyes:30,even:26,smooth:18}:{}
    input.value=photo.tune[key]??auto[key]??0
    input.nextElementSibling.value=input.value
    input.disabled=(['face','smooth'].includes(key)&&!photo.plan.faces?.length)||
      (['eyes','even'].includes(key)&&!photo.plan.zones)||(key==='bg'&&!photo.plan.mask)
  }
  $('spotRow').hidden=!photo.plan.zones?.spots
  $('spot').checked=!!photo.tune.spot
  $('toBatch').textContent=photos.length>1?'同步到组图 · 批量导出 →':'进入选片与批量导出 →'
}
$('spot').onchange=()=>adjust({tune:{...active.tune,spot:$('spot').checked},power:active.power||75})
const pages=[...document.querySelectorAll('[data-page]')]
let busy=false
function go(page){
  if(busy||importing||!active||active.pending)return
  for(const item of pages)item.setAttribute('aria-current',item.dataset.page===page?'page':'false')
  $('editor').hidden=page!=='editor'
  $('memory').hidden=page!=='memory'
  $('collection').hidden=page==='editor'||page==='memory'
  if(page==='memory')showMemory()
  else if(page!=='editor'){
    const deliver=page==='delivery'
    $('pickNote').textContent=''
    $('pageTitle').textContent=deliver?'批量交付':'本次拍摄'
    $('explain').textContent=deliver?'逐张分析光线与人物，按当前设置打包选中的照片。':'点照片进入精修，勾选要交付的画面。重新导入会替换本组，最多 10 张。'
    $('batchTools').hidden=!deliver
    $('deliverNext').hidden=deliver
    $('progress').textContent=''
    $('sync').textContent='同步第 '+(photos.indexOf(active)+1)+' 张的设置'
    gallery()
  }
  window.scrollTo(0,0)
}
for(const item of pages)item.onclick=()=>go(item.dataset.page)
$('pickNext').onclick=()=>go('library')
$('deliverNext').onclick=()=>go('delivery')
$('toBatch').onclick=()=>go('delivery')
$('newSet').onclick=()=>{go('editor');$('upload').click()}
function totals(){
  const n=photos.filter(p=>p.picked).length
  $('total').textContent='已选 '+n+' / '+photos.length
  $('deliverNext').disabled=$('pack').disabled=!n
  $('batchAlbum').disabled=!n||active.demo
  $('sync').disabled=!photos.some(p=>p!==active&&p.picked)
}
function gallery(){
  $('grid').replaceChildren()
  photos.forEach((p,i)=>{
    const card=document.createElement('div')
    const label=document.createElement('label')
    const check=document.createElement('input')
    check.type='checkbox'
    check.checked=p.picked
    check.onchange=()=>{p.picked=check.checked;totals();saveProject()}
    label.append(check,(i+1)+' · '+p.name)
    const open=document.createElement('button')
    const img=new Image()
    img.alt='编辑第 '+(i+1)+' 张'
    img.src=p.thumb
    open.append(img)
    open.onclick=()=>{go('editor');select(p).catch(()=>notify('无法读取照片'))}
    const meta=document.createElement('span')
    meta.textContent=(p===active?'当前 · ':'')+(p.plan.soft?'细节偏少':p.plan.scene)+' · '+$(p.style).textContent
    card.append(open,label,meta)
    if(p.reason){
      const note=document.createElement('small')
      note.textContent=p.reason
      card.append(note)
    }
    $('grid').append(card)
    if(!$('batchTools').hidden){
      const source=new Image()
      source.onload=()=>{
        const c=bitmap(source,480)
        const ctx=c.getContext('2d')
        ctx.putImageData(enhance(ctx.getImageData(0,0,c.width,c.height),settings(p)),0,0)
        img.src=c.toDataURL('image/jpeg',.88)
      }
      source.src=p.thumb
    }
  })
  totals()
}
for(const id of ['all','none'])$(id).onclick=()=>{
  for(const p of photos)p.picked=id==='all'
  saveProject()
  gallery()
}
$('sync').onclick=()=>{
  const targets=photos.filter(p=>p!==active&&p.picked)
  if(!targets.length||!confirm('将风格、强度、光色和人像设置同步到 '+targets.length+' 张照片？主题布景会同步，每张的轮廓修正和杂物选区单独保留，可逐张撤销。'))return
  const {patches,brush,...recipe}=edits(active)
  for(const p of targets){
    p.undo.push(edits(p))
    if(p.undo.length>30)p.undo.shift()
    p.redo=[]
    Object.assign(p,recipe,{set:recipe.set?{...recipe.set,anchor:undefined}:null,tune:{...recipe.tune,spot:p.tune.spot}})
  }
  saveProject()
  gallery()
  $('progress').textContent='已同步 '+targets.length+' 张。未打开过的照片会在导出时分析人像。'
}
$('pack').onclick=async()=>{
  const chosen=photos.filter(p=>p.picked)
  if(!chosen.length||busy)return
  busy=true
  $('workspaceNav').inert=$('collection').inert=true
  const task=processor(), canvas=document.createElement('canvas')
  const format=$('kind').value,parts=[],failed=[],basic=[]
  let count=0
  try{
    // Flush each file into immutable chunks instead of retaining every
    // raw array plus a second contiguous copy of the whole archive.
    const zip=new fflate.Zip((error,chunk)=>{
      if(error)throw error
      parts.push(new Blob([chunk]))
    })
    for(const [i,photo] of chosen.entries()){
      const n=photos.indexOf(photo)+1
      const status='正在处理 '+(i+1)+' / '+chosen.length
      $('progress').textContent=status
      try{
        await analyzePhoto(photo)
        if(photo.failed)basic.push(n)
        await processPhoto(photo,settings(photo),format,task,canvas,p=>$('progress').textContent=status+' · '+p+'%')
        const blob=await encode(canvas,format)
        const bytes=new Uint8Array(await blob.arrayBuffer())
        const entry=new fflate.ZipPassThrough('photoPic-'+String(n).padStart(2,'0')+(format==='png'?'.png':'.jpg'))
        zip.add(entry)
        entry.push(bytes,true)
        count++
      }catch{failed.push(n)}
      finally{canvas.width=0}
    }
    zip.end()
    if(count)downloadBlob(new Blob(parts,{type:'application/zip'}),'photoPic-'+Date.now()+'.zip')
    $('progress').textContent='已打包 '+count+' 张'+(basic.length?' · 基础精修 '+basic.join('、'):'')+(failed.length?' · 失败 '+failed.join('、')+'，请单独重试':'')
  }catch{$('progress').textContent='打包失败，请减少张数或选择 JPEG 重试'}
  finally{
    task.close()
    busy=false
    $('workspaceNav').inert=$('collection').inert=false
    gallery()
  }
}
