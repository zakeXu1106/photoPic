'use strict'
const props=new Image()
backdropsReady.then(()=>{props.src='themes/props.png'})
const boxes=[[16,3,400,418],[429,20,406,389],[839,50,411,357],[5,428,408,383],[418,451,420,327],[842,425,390,381],[0,849,438,368],[445,809,375,442],[837,828,413,410]]
const cacheFrames=new WeakMap()
function layoutFrame(plan,id,seed,limit=1360){
  const profile=plan.profile,mask=plan.mask
  const w=Math.max(1,Math.round(limit*Math.min(1,profile.aspect)))
  const h=Math.max(1,Math.round(limit*Math.min(1,1/profile.aspect)))
  const ctx=setCanvas(w,h),unit=Math.min(w,h)
  let state=seed>>>0
  function rand(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
  const [,base,accent,toys]=concepts[id]
  const left=profile.side==='left'
  const grad=ctx.createLinearGradient(0,0,w*.55,h)
  grad.addColorStop(0,base)
  grad.addColorStop(1,accent+'de')
  ctx.fillStyle=base;ctx.fillRect(0,0,w,h)
  ctx.globalAlpha=.18;ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1
  const cast=ctx.createRadialGradient(w*.35,h*.3,0,w*.35,h*.3,h*.9)
  cast.addColorStop(0,'#fff8da33');cast.addColorStop(1,'#39130027')
  ctx.fillStyle=cast;ctx.fillRect(0,0,w,h)
  ctx.save()
  if(!left){ctx.translate(w,0);ctx.scale(-1,1)}
  ctx.shadowColor='#39210835';ctx.shadowBlur=unit*.022;ctx.shadowOffsetY=unit*.012
  ctx.fillStyle=accent
  const line=unit*(.04+rand()*.04)
  ctx.beginPath()
  if(profile.close){
    ctx.globalAlpha=.12
    ctx.fillRect(0,0,w,h)
  }else if(id==='comic'||id==='bus'){
    ctx.roundRect(-.09*w,-.1*h,.4*w,.49*h,line)
    ctx.fill()
    ctx.fillRect(0,h*.92,w,h*.08)
  }else{
    ctx.strokeStyle=accent;ctx.lineWidth=line
    ctx.roundRect(unit*.085,-h*.04,w*.83,h*1.15,unit*.38)
    ctx.stroke()
  }
  ctx.restore()
  // Choose visible free space, testing the full prop footprint against the mask.
  const used=[]
  for(let i=0;i<(profile.close?2:3);i++){
    let best=-Infinity,chosen
    const toy=toys[i]
    for(let k=0;k<60;k++){
      const size=unit*(i===0?(profile.close ? .16 : .35):.19)*(.68+rand()*.42)
      const x=(rand()<(left ? .76 : .24)?0:w)
      const cx=x===0?size*(.53+rand()*.32):w-size*(.53+rand()*.32)
      const cy=clamp(h*(.05+rand()*.84),size*.51,h-size*.51)
      if(profile.close&&[-.62,0,.62].some(a=>[-.62,0,.62].some(b=>sampleLayer(mask,(cx+a*size)/w,(cy+b*size)/h)>40)))continue
      let score=rand()*.35+(i===0&&((cx<w/2)===left) ? .36 : 0)-Math.abs(cy/h-(i?.6:.2))
      for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)
        score-=sampleLayer(mask,(cx+a*size*.2)/w,(cy+b*size*.2)/h)/1750
      if(used.some(p=>Math.hypot(p.cx-cx,p.cy-cy)<.62*(size+p.size)))score-=5
      if(score>best){chosen={cx,cy,size};best=score}
    }
    if(!chosen||best<-.9&&i)continue
    const {cx,cy,size}=chosen
    used.push(chosen)
    const box=boxes[toy],scale=size/Math.max(box[2],box[3])
    ctx.save();ctx.translate(cx,cy);ctx.rotate(rand()*.32-.16)
    ctx.shadowColor='#30160655';ctx.shadowBlur=unit*.018;ctx.shadowOffsetY=unit*.014
    ctx.filter='blur('+(unit*(profile.close ? .002 : .001))+'px)'
    ctx.drawImage(props,...box,-box[2]*scale/2,-box[3]*scale/2,box[2]*scale,box[3]*scale)
    ctx.restore()
  }
  for(let i=0;i<15;i++){
    const x=w*rand(),y=h*rand(),r=unit*(.006+rand()*.016)
    if(profile.close&&[-1,1].some(a=>[-1,1].some(b=>sampleLayer(mask,(x+a*r*2)/w,(y+b*r*2)/h)>40)))continue
    if(used.some(p=>Math.hypot(p.cx-x,p.cy-y)<p.size*.59))continue
    ctx.fillStyle=rand()>.45?'#fff8dbbf':'#ffcc42'
    ctx.beginPath()
    for(let k=0;k<8;k++){
      const a=k*Math.PI/4,d=k%2?r*.29:r
      ctx.lineTo(x+d*Math.cos(a),y+d*Math.sin(a))
    }
    ctx.fill()
  }
  return ctx.getImageData(0,0,w,h)
}
// Preserve the original layout for saved projects and the comparison card.
const stages={}
for(const name of ['comic','twinkle']){
  const img=stages[name]=new Image()
  img.onload=()=>{if(active?.set?.stage&&active.set.idea===name)render()}
  backdropsReady.then(()=>{img.src='themes/'+name+'-stage.jpg'})
}
function stageFrame(plan,id,limit=1672){
  const {aspect,side}=plan.profile
  const w=Math.max(1,Math.round(limit*Math.min(1,aspect)))
  const h=Math.max(1,Math.round(limit*Math.min(1,1/aspect)))
  const ctx=setCanvas(w,h),img=stages[id]
  const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)
  const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale
  // Keep the top of the arch and hanging star visible. Never reverse lettering.
  if(side==='right'&&id==='twinkle'){ctx.translate(w,0);ctx.scale(-1,1)}
  if(id==='comic'&&aspect>1.08){
    ctx.drawImage(img,0,img.naturalHeight*.39,img.naturalWidth,img.naturalHeight*.32,0,0,w,h)
    const size=h*.85
    ctx.filter='blur('+h*.022+'px)'
    ctx.drawImage(props,...boxes[0],side==='left'?-size*.16:w-size*.84,h*.12,size,size)
    ctx.filter='none'
    const badge=setCanvas(Math.ceil(h*.48),Math.ceil(h*.39))
    badge.drawImage(img,570,0,371,300,0,0,badge.canvas.width,badge.canvas.height)
    badge.globalCompositeOperation='destination-in'
    for(const end of [[0,badge.canvas.height],[badge.canvas.width,0]]){
      const fade=badge.createLinearGradient(0,0,...end)
      fade.addColorStop(0,'transparent');fade.addColorStop(.05,'black')
      fade.addColorStop(.9,'black');fade.addColorStop(1,'transparent')
      badge.fillStyle=fade;badge.fillRect(0,0,badge.canvas.width,badge.canvas.height)
    }
    ctx.drawImage(badge.canvas,side==='left'?0:w-h*.48,0)
  }else{
    let offset=(w-iw)/2,extent=iw
    if(id==='twinkle'&&aspect<.8&&plan.mask){
      // The plush star spans 7–29% of the plate. Keep its eyes clear of hair.
      const covered=x=>sampleLayer(plan.mask,side==='left'?x:1-x,.215)>110
      for(const shift of [.025,.05,.065]){
        if(!covered(.295+offset/w*.705))break
        offset=-shift*w;extent=w-offset
      }
    }
    ctx.drawImage(img,offset,id==='twinkle'?-Math.min(ih*.115,(ih-h)*.32):0,extent,ih)
  }
  return ctx.getImageData(0,0,w,h)
}
function newFrame(plan,set){
  if(set.pro!=null)return professionalFrame(plan,set)
  if(set.frame)return set.frame
  if(!props.naturalWidth||!plan.profile)return null
  const cached=cacheFrames.get(plan)
  const side=set.anchor||plan.profile.side
  const key=[set.seed,set.idea,side,!!set.stage].join('/')
  if(cached?.key===key)return cached.frame
  if(set.stage&&!stages[set.idea]?.naturalWidth)return null
  const anchored={...plan,profile:{...plan.profile,side}}
  const frame=set.stage?stageFrame(anchored,set.idea):layoutFrame(anchored,set.idea,set.seed)
  cacheFrames.set(plan,{key,frame})
  return frame
}
function applyFrame(values){
  adjust({set:{id:'creative',edge:0,light:0,flip:false,prior:active.set?.prior??active.power,...values},power:0,patches:[]})
  slider.value=0;compare()
}
function currentIdea(){return $('idea').value||active.plan.profile.idea}
function creativeControls(p,ready){
  const f=p.plan.profile
  $('createSet').disabled=$('online').disabled=!ready||!f
  for(const button of $('themeGrid').children)button.disabled=!ready||!f
  $('analysisText').textContent=f?[f.tone,f.pose,(f.side==='left'?'左':'右')+'侧留白较多'].join(' · '):'等待识别服装与构图'
  $('idea').options[0].textContent=f?'推荐 · '+concepts[f.idea][0]:'智能推荐'
}
for(const [id,[name]] of Object.entries(concepts))$('idea').add(new Option(name,id))
async function poseFor(p){
  const f=p.plan.profile
  if(f.measured||f.close||!window.Pose)return
  f.measured=true
  const pose=new Pose({locateFile:path=>'vendor/'+path})
  try{
    pose.setOptions({modelComplexity:0,smoothLandmarks:false,minDetectionConfidence:.5})
    pose.onResults(r=>poseHint(r.poseLandmarks,f))
    const img=new Image();img.src=p.thumb;await img.decode()
    await pose.send({image:img})
  }catch{}finally{await pose.close().catch(()=>{})}
}
async function prepare(p){
  if(!p?.plan.profile||p.preparing)return false
  if(p.plan.mask&&subjectLayers(p.plan,p.brush).issue){
    notify('轮廓自查未通过，请先选择专业布景并修正轮廓')
    return false
  }
  p.preparing=true
  $('analysisText').textContent='正在分析姿态和留白…'
  await Promise.race([poseFor(p).catch(()=>{}),new Promise(r=>setTimeout(r,6000))])
  p.preparing=false
  if(p!==active||importing||$('editor').hidden||$('modal').open)return false
  creativeControls(p,true)
  return true
}
$('createSet').onclick=async()=>{
  const p=active
  if(!await prepare(p))return
  try{await props.decode()}catch{return notify('道具未加载，请刷新后重试')}
  const backdrop=stages[currentIdea()]
  if(backdrop)await backdrop.decode().catch(()=>notify('棚景加载失败，使用原版布景'))
  if(p!==active||$('modal').open)return
  show('选择写真布景','<div id="variants"></div><button id="shuffle">换一组</button>')
  function variants(){
    $('variants').replaceChildren()
    const id=currentIdea(),ids=Object.keys(concepts)
    const others=ids.filter(x=>x!==id).sort(()=>Math.random()-.5)
    const source=bitmap(before,320)
    for(let i=0;i<4;i++){
      const idea=$('idea').value||[id,id,...others][i]
      const seed=crypto.getRandomValues(new Uint32Array(1))[0]
      const paired=!!backdrop?.naturalWidth&&i<2
      const stage=paired&&i===0
      const frame=stage?stageFrame(p.plan,idea,480):layoutFrame(p.plan,idea,seed,480)
      const button=document.createElement('button'),canvas=bitmap(source,320),ctx=canvas.getContext('2d')
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
      ctx.putImageData(enhance(pixels,settings({...p,patches:[],power:0,set:{id:'creative',idea,frame,light:0,edge:0,flip:false}})),0,0)
      button.append(canvas,concepts[idea][0]+(paired?(stage?' · AI 棚景':' · 原版') : ''))
      button.onclick=()=>{applyFrame({idea,seed,stage,anchor:p.plan.profile.side});$('modal').close()}
      $('variants').append(button)
    }
  }
  $('shuffle').onclick=variants
  variants()
}
props.onload=()=>{if(active?.set?.seed)render()}

// Load the pinned SDK only after consent. Separate login and generation so a
// blocked popup or auth cancellation cannot trigger a billable retry.
function provider(){
  if(window.puter?.ai)return Promise.resolve(window.puter)
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='vendor/puter.js'
    script.onload=()=>window.puter?.ai?resolve(window.puter):reject(Error())
    script.onerror=reject
    document.head.append(script)
  })
}
$('online').onclick=async()=>{
  const p=active
  if(!await prepare(p))return
  const profile=p.plan.profile,id=currentIdea()
  show('生成全新背景',`<div id="cloudBox">
    <strong></strong>
    <label>补充布景描述（选填）<textarea id="artNote" maxlength="220" placeholder="例如：加一颗带笑脸的金色星星，柔和侧光"></textarea></label>
    <details><summary>查看发送给模型的文字</summary><div id="artText"></div></details>
    <div>仅发送上述文字给 Puter 及绘图服务。照片在本机合成。请勿填写个人信息。登录后每次确认生成 1 张，使用你的 Puter 额度，可能收费。</div>
    <div id="cloudStatus" role="status"></div>
    <button class="primary" id="cloudStart">连接 Puter</button>
    </div>`)
  const box=$('cloudBox'),status=$('cloudStatus'),button=$('cloudStart'),note=$('artNote')
  const valid=()=>box.isConnected&&$('modal').open&&active===p
  box.querySelector('strong').textContent=concepts[id][0]+' · '+profile.tone+' · '+profile.pose
  note.oninput=()=>$('artText').textContent=artPrompt(profile,id,note.value.trim())
  note.oninput()
  let sdk,frame,stage='connect'
  const labels={connect:'连接 Puter',login:'登录 Puter',draw:'确认消耗额度 · 生成 1 张',apply:'应用到原图'}
  button.onclick=async()=>{
    if(stage==='apply'){
      applyFrame({idea:id,frame})
      $('modal').close()
      return
    }
    button.disabled=note.disabled=true
    status.textContent='正在连接…'
    try{
      if(stage==='connect'){
        sdk=await provider()
        stage=sdk.auth.isSignedIn()?'draw':'login'
        status.textContent=stage==='login'?'请允许登录弹窗。':'请核对描述后确认生成。'
      }else if(stage==='login'){
        await sdk.auth.signIn()
        if(!sdk.auth.isSignedIn())throw Error()
        stage='draw'
        status.textContent='已登录，请核对描述后确认生成。'
      }else{
        status.textContent='正在绘制空景，关闭窗口会放弃结果，已提交的请求可能仍会计费。'
        const size=profile.aspect<.85?'1024x1536':profile.aspect>1.18?'1536x1024':'1024x1024'
        const result=await sdk.ai.txt2img({prompt:artPrompt(profile,id,note.value.trim()),size,quality:'medium'})
        if(!valid())return
        await result.decode()
        if(!valid())return
        const w=Math.round(1440*Math.min(1,profile.aspect)),h=Math.round(1440*Math.min(1,1/profile.aspect))
        const ctx=setCanvas(w,h),scale=Math.max(w/result.naturalWidth,h/result.naturalHeight)
        const sw=result.naturalWidth*scale,sh=result.naturalHeight*scale
        ctx.drawImage(result,(w-sw)/2,(h-sh)/2,sw,sh)
        frame=ctx.getImageData(0,0,w,h)
        const canvas=bitmap(before,500),preview=canvas.getContext('2d')
        const image=preview.getImageData(0,0,canvas.width,canvas.height)
        preview.putImageData(enhance(image,settings({...p,power:0,patches:[],set:{id:'creative',idea:id,frame,flip:false,light:0,edge:0}})),0,0)
        status.textContent='合成预览 · 请检查人物与边缘'
        status.append(canvas)
        stage='apply'
        requestAnimationFrame(()=>button.scrollIntoView({block:'nearest'}))
      }
    }catch{
      status.textContent=stage==='login'?'登录未完成，请检查弹窗权限。':stage==='draw'?'未取得可用背景，请检查网络和额度。重试前请核对扣费记录。':'服务连接失败，可返回使用本机设计。'
    }finally{
      button.disabled=false
      note.disabled=stage==='apply'
      button.textContent=labels[stage]
    }
  }
  $('modal').addEventListener('close',()=>box.remove(),{once:true})
}

// Reference files live only for this dialog, outside the autosaved project.
$('proofSheet').onclick=()=>{
  if(drawing)return notify('请等成片渲染完成')
  show('写真对比',`<canvas id="sheet" style="width:100%;height:auto"></canvas>
    <label>选择参考成片（仅本机对比）<input id="referenceFile" type="file" accept="image/*" style="display:block;max-width:100%"></label>
    <button id="saveSheet">保存对比图</button>`)
  const sheet=$('sheet'),input=$('referenceFile')
  function paint(reference){
    const pictures=reference?[before,after,reference]:[before,after]
    const width=640,height=Math.min(1240,Math.round(width*before.height/before.width))
    sheet.width=width*pictures.length;sheet.height=height+88
    const ctx=sheet.getContext('2d')
    ctx.fillStyle='#faf6ed';ctx.fillRect(0,0,sheet.width,sheet.height)
    ctx.font='bold 36px sans-serif';ctx.textAlign='center';ctx.fillStyle='#315448'
    pictures.forEach((img,i)=>{
      const x=(i+.5)*width,k=Math.min((width-12)/img.width,height/img.height)
      ctx.fillText(['原图','当前成片','参考成片'][i],x,55)
      ctx.drawImage(img,x-img.width*k/2,76+(height-img.height*k)/2,img.width*k,img.height*k)
    })
  }
  paint()
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file)return
    const url=URL.createObjectURL(file),img=new Image()
    try{
      img.src=url;await img.decode()
      if(input.files[0]===file&&$('modal').open)paint(img)
    }catch{notify('无法读取参考图，请选择 JPG 或 PNG')}
    finally{URL.revokeObjectURL(url)}
  }
  $('saveSheet').onclick=()=>sheet.toBlob(blob=>{if(blob)downloadBlob(blob,'photoPic-compare.jpg')},'image/jpeg',.95)
  $('modal').addEventListener('close',()=>{sheet.width=0;input.value='';input.onchange=null},{once:true})
}

// Expose all six concepts, including on narrow screens.
function markTheme(){
  for(const button of $('themeGrid').children)
    button.setAttribute('aria-pressed',button.dataset.idea===$('idea').value)
}
$('idea').addEventListener('change',markTheme)
for(const [idea,[label,color,,toys]] of Object.entries(concepts)){
  const button=document.createElement('button'),ctx=setCanvas(216,130)
  button.disabled=$('createSet').disabled
  button.dataset.idea=idea
  ctx.fillStyle=color;ctx.fillRect(0,0,216,130)
  backdropsReady.then(()=>props.decode()).then(()=>{
    const box=boxes[toys[0]],scale=116/Math.max(box[2],box[3])
    ctx.drawImage(props,...box,108-box[2]*scale/2,65-box[3]*scale/2,box[2]*scale,box[3]*scale)
  }).catch(()=>{})
  button.append(ctx.canvas,label)
  button.onclick=()=>{$('idea').value=idea;markTheme();$('createSet').click()}
  $('themeGrid').append(button)
}
