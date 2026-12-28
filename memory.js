'use strict'
// File blobs are written once. Slider updates only replace the project record.
let db, projectId, stored=false, generation=0, pendingSave
const posterFields=['nickname','age','layout','date','message']
function transact(stores,fn){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,'readwrite')
    tx.onabort=()=>reject(tx.error)
    const request=fn(name=>tx.objectStore(name))
    tx.oncomplete=()=>resolve(request?.result)
  })
}
function read(store,id){
  return transact([store],s=>id?s(store).get(id):s(store).getAll())
}
function beginProject(project){
  generation++
  clearTimeout(pendingSave)
  projectId=photos[0].demo?null:project?.id||crypto.randomUUID()
  stored=!!project
  if(project)for(const key of posterFields)$(key).value=project.poster[key]
  $('saved').textContent=!db?'本机存储不可用，请下载成片':!$('persist').checked?'自动保存已关闭':projectId?'当前项目尚未保存':'共用设备可在导入前关闭'
  $('toAlbum').hidden=!projectId
}
async function saveProject(){
  if(!active||!projectId||!$('persist').checked||!db||importing)return
  clearTimeout(pendingSave)
  $('saved').textContent='正在保存…'
  if(active.dragging&&stored){
    pendingSave=setTimeout(()=>{if(active)active.dragging=false;saveProject()},400)
    return
  }
  const version=++generation
  const record={id:projectId,time:Date.now(),index:photos.indexOf(active),
    poster:Object.fromEntries(posterFields.map(key=>[key,$(key).value])),
    items:photos.map(p=>({...edits(p),picked:p.picked,reason:p.reason,undo:p.undo,redo:p.redo}))}
  try{
    await transact(['projects','files'],s=>{
      if(!stored)s('files').put(photos.map(p=>p.file),record.id)
      return s('projects').put(record,record.id)
    })
    if(version===generation){
      stored=true
      $('saved').textContent='已自动保存 · 成长相册中可找回项目'
    }
  }catch{
    if(version===generation)$('saved').textContent='保存失败，请检查本机空间并下载成片'
  }
}
$('persist').onchange=()=>{
  try{localStorage.setItem('photoPic-save',String($('persist').checked))}catch{}
  if($('persist').checked)saveProject()
  else{
    generation++
    $('saved').textContent='已暂停自动保存，已有项目仍保留'
  }
}
async function removeProject(id,current){
  if(!confirm('删除本机项目及编辑记录？已入册的副本和设备原图会保留。'))return
  try{
    if(current){clearTimeout(pendingSave);generation++;projectId=null}
    if(db&&id)await transact(['projects','files'],s=>{
      s('files').delete(id)
      return s('projects').delete(id)
    })
    if(current)await load([null])
    if(!$('memory').hidden)showMemory()
  }catch{if(current)projectId=id;notify('删除失败，请重试')}
}
async function openProject(project){
  const files=await read('files',project.id)
  if(!files?.length)throw Error()
  await load(files,project)
}
async function boot(){
  try{
    $('persist').checked=localStorage.getItem('photoPic-save')==='true'
    db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('photoPicStudio',1)
      request.onupgradeneeded=()=>{
        for(const name of ['projects','files','album'])request.result.createObjectStore(name)
      }
      request.onerror=reject
      request.onsuccess=()=>resolve(request.result)
    })
    const latest=(await read('projects')).sort((a,b)=>b.time-a.time)[0]
    if(latest&&$('persist').checked)return await openProject(latest)
  }catch{
    if(!db){$('persist').checked=false;$('persist').disabled=true}
  }
  if(!active&&matchMedia('(pointer:coarse) and (max-width: 820px)').matches){
    const first=$('rememberFirst')
    first.checked=$('persist').checked
    first.disabled=!db
    first.onchange=()=>{
      $('persist').checked=first.checked
      $('persist').onchange()
    }
    $('welcome').hidden=false
    $('editor').hidden=true
    $('workspaceNav').hidden=true
    $('startGuide').onclick=()=>$('tips').click()
    $('startAlbum').onclick=()=>{
      $('welcome').hidden=true
      $('memory').hidden=false
      $('backEdit').textContent='返回首页'
      showMemory()
    }
    $('chooseFirst').onclick=()=>$('upload').click()
    $('tryDemo').onclick=()=>load([null])
    return
  }
  await load([null])
  if(!db)$('saved').textContent='本机存储不可用，请下载成片'
}

// Run the same local models used for editing, one frame at a time.
async function analyzePhoto(p){
  if(p.scanned)return
  if(!p.analysis){
    const image=new Image()
    image.src=p.url||p.thumb
    await image.decode()
    p.analysis=portraitEngine(bitmap(image,512),p.demo,image)
  }
  const result=await p.analysis
  if(result)Object.assign(p.plan,result)
  p.failed=!result
  p.scanned=true
}
function rankPhoto(p){
  const {faces=[],soft,warning,noisy,mid,detail,scene}=p.plan
  const closed=faces.some(f=>f.blink)
  const smile=faces.some(f=>f.smile)
  const score=Math.min(18,detail*3)+(faces.length?10:0)+(smile?5:0)-
    (closed?28:0)-(soft?22:0)-(warning?8:0)-(noisy?5:0)-Math.abs(mid-140)*.06
  const reasons=[closed?'疑似闭眼':smile?'微笑候选':faces.length?'检测到人脸':p.failed?'基础分析':scene]
  if(soft)reasons.push('细节偏少')
  else if(warning)reasons.push('高光偏亮')
  return {p,score,reasons}
}
function similar(a,b){
  const x=a.plan.lightMap,y=b.plan.lightMap
  if(x.rows!==y.rows||x.cols!==y.cols||Math.abs(a.plan.mid-b.plan.mid)>24)return false
  let delta=0
  for(let i=0;i<x.values.length;i++)delta+=Math.abs(x.values[i]-y.values[i])
  return delta/x.values.length<10&&Math.abs(a.plan.detail-b.plan.detail)<1.6
}
function lockStudio(value){
  busy=value
  for(const id of ['workspaceNav','editor','collection','memory'])$(id).inert=value
}
$('recommend').onclick=async()=>{
  lockStudio(true)
  try{
    for(const [i,p] of photos.entries()){
      $('pickNote').textContent='本机分析人脸与相似画面 · '+(i+1)+' / '+photos.length
      await analyzePhoto(p)
    }
    const kept=[]
    for(const {p,score,reasons} of photos.map(rankPhoto).sort((a,b)=>b.score-a.score)){
      const match=kept.find(other=>similar(other,p))
      if(match)reasons.unshift('近似第 '+(photos.indexOf(match)+1)+' 张')
      p.picked=!kept.length||(!match&&score>=0)
      if(p.picked)kept.push(p)
      p.reason=(p.picked?'推荐 · ':'待复核 · ')+reasons.join(' · ')
    }
    saveProject()
    gallery()
    $('pickNote').textContent='推荐 '+kept.length+' 张 · 闭眼与表情仅供参考，睡颜照请手动勾选。未删除任何照片。'
  }catch{$('pickNote').textContent='分析未完成，请手动选片'}
  finally{lockStudio(false)}
}

function addEntry(parent,tag,text,click){
  const el=document.createElement(tag)
  el.textContent=text
  if(click)el.onclick=click
  parent.append(el)
  return el
}
function albumForm(chosen){
  if(!db)return notify('浏览器存储不可用，请下载照片')
  if(!chosen.length||active.demo)return notify('请先导入并勾选照片')
  show('收入成长相册','<div id="memoryForm"><label>纪念日期<input type="date" id="momentDate"></label><label>成长节点<input id="milestone" maxlength="24" placeholder="如 百天、第一次旅行"></label><label>寄语<input id="captionText" maxlength="60" placeholder="记录今天的小故事"></label><p id="albumProgress"></p><button id="keepAlbum" class="primary">保存 '+chosen.length+' 张精修照</button></div>')
  const today=new Date()
  $('momentDate').value=new Date(+today-today.getTimezoneOffset()*60000).toISOString().slice(0,10)
  $('captionText').value=$('message').value
  $('milestone').value=$('nickname').value
  $('keepAlbum').onclick=async()=>{
    const date=$('momentDate').value
    if(!date){$('albumProgress').textContent='请选择纪念日期';return}
    const title=$('milestone').value.trim()||'成长日记', caption=$('captionText').value.trim()
    const task=processor(), canvas=document.createElement('canvas'), entries=[]
    const guard=e=>e.preventDefault()
    $('modal').addEventListener('cancel',guard)
    $('modal').querySelector('.close').disabled=$('memoryForm').inert=true
    lockStudio(true)
    try{
      for(const [i,p] of chosen.entries()){
        $('albumProgress').textContent='正在精修 '+(i+1)+' / '+chosen.length
        await analyzePhoto(p)
        await processPhoto(p,settings(p),'small',task,canvas,()=>{})
        entries.push({date,title,caption,time:Date.now(),w:canvas.width,h:canvas.height,
          thumb:bitmap(canvas,440).toDataURL('image/jpeg',.85),blob:await encode(canvas,'small'),id:crypto.randomUUID()})
      }
      await transact(['album'],s=>{for(const entry of entries)s('album').put(entry,entry.id)})
      $('modal').close()
    }catch{$('albumProgress').textContent='未入册，请检查本机空间或减少张数后重试';return}
    finally{
      task.close()
      canvas.width=0
      lockStudio(false)
      $('modal').removeEventListener('cancel',guard)
      $('modal').querySelector('.close').disabled=$('memoryForm').inert=false
    }
    go('memory')
  }
}
$('toAlbum').onclick=()=>albumForm([active])
$('batchAlbum').onclick=()=>albumForm(photos.filter(p=>p.picked))
$('backEdit').onclick=()=>{
  if(active)return go('editor')
  $('memory').hidden=true
  $('welcome').hidden=false
}
async function showMemory(){
  const timeline=$('timeline'),projects=$('projects')
  timeline.replaceChildren()
  projects.replaceChildren()
  if(!db){timeline.textContent='本机存储不可用';return}
  try{
    const entries=await read('album')
    if(!entries.length)addEntry(timeline,'button','从精修页或批量交付加入第一张照片 →',()=>$('backEdit').click())
    let month
    for(const entry of entries.sort((a,b)=>b.date.localeCompare(a.date)||b.time-a.time)){
      const {date,title,caption,thumb,id,w,h}=entry
      if(month!==date.slice(0,7)){
        month=date.slice(0,7)
        addEntry(timeline,'h3',month.replace('-',' 年 ')+' 月')
      }
      const item=addEntry(timeline,'div','')
      const open=addEntry(item,'button','',async()=>{
        const record=await read('album',id)
        if(record)offerShare(new File([record.blob],'photoPic-'+date+'-'+id.slice(0,6)+'.jpg',{type:'image/jpeg'}),w,h)
      })
      const img=addEntry(open,'img','')
      img.alt=title+' · 保存与分享'
      img.src=thumb
      addEntry(item,'strong',title)
      addEntry(item,'time',date)
      addEntry(item,'p',caption)
      addEntry(item,'button','删除副本',async()=>{
        if(!confirm('只删除这张相册副本？项目和原图会保留。'))return
        await transact(['album'],s=>s('album').delete(id))
        showMemory()
      })
    }
    const list=await read('projects')
    if(!list.length)projects.textContent='还没有保存的项目'
    for(const project of list.sort((a,b)=>b.time-a.time)){
      const row=addEntry(projects,'div','')
      const current=project.id===projectId
      addEntry(row,'button',(current?'当前 · ':'打开 · ')+new Date(project.time).toLocaleString('zh-CN')+' · '+project.items.length+' 张',async()=>{
        lockStudio(true)
        try{if(!current)await openProject(project)}
        catch{notify('项目读取失败')}
        finally{lockStudio(false);go('editor')}
      })
      addEntry(row,'button','删除',()=>removeProject(project.id,current))
    }
  }catch{notify('读取本机相册失败')}
}
boot()
