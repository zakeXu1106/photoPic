'use strict'
const sets={honey:'小熊与蜂蜜',moon:'月亮与云朵',berry:'草莓野餐'}
const plates={}, masks=new WeakMap()
function setCanvas(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d',{willReadFrequently:true})
}
// One manually refined outline for the bundled sample only. Uploaded photos
// always start with their own segmentation, including reimports of demo.jpg.
function demoOutline(ctx){
  ctx.save()
  ctx.scale(ctx.canvas.width/1254,ctx.canvas.height/1254)
  ctx.fillStyle='white'
  ctx.fill(new Path2D('M191 1254 L209 1192 Q76 1150 49 1020 Q24 910 113 829 Q210 712 361 659 Q314 573 311 470 Q302 384 342 279 Q248 208 290 108 Q325 16 423 12 Q502 15 511 103 Q640 51 759 103 Q788 2 894 26 Q988 42 986 174 Q984 238 909 276 Q967 493 883 668 Q995 685 1148 876 Q1233 966 1156 1102 Q1110 1175 1051 1197 L1063 1254Z'))
  ctx.restore()
}
function alphaMap(ctx){
  const {width:w,height:h}=ctx.canvas,d=ctx.getImageData(0,0,w,h).data
  const alpha=new Uint8Array(w*h)
  for(let i=0;i<alpha.length;i++)alpha[i]=d[4*i+3]
  return {w,h,alpha}
}
function drawMark(ctx,s){
  const {width:w,height:h}=ctx.canvas
  ctx.save()
  ctx.globalCompositeOperation=s.keep?'source-over':'destination-out'
  ctx.lineWidth=s.size*w
  ctx.lineCap=ctx.lineJoin='round'
  ctx.strokeStyle='white'
  ctx.beginPath()
  ctx.moveTo(s.xy[0][0]*w,s.xy[0][1]*h)
  for(const [x,y] of s.xy)ctx.lineTo(x*w,y*h)
  ctx.stroke()
  ctx.restore()
}
// Restore palm and individual fingers before manual corrections. A convex
// hull over all fingertips would also restore the background between fingers.
function retainHand(ctx,points,mask){
  if(points.length!==21)return
  const {w,h}=mask
  const xy=points.map(p=>[p.x*w,p.y*h])
  const span=Math.hypot(xy[5][0]-xy[17][0],xy[5][1]-xy[17][1])
  const length=Math.hypot(xy[0][0]-xy[9][0],xy[0][1]-xy[9][1])
  const unit=Math.max(span,length*.72)
  if(!(unit>=3&&unit<Math.min(w,h)*.6))return
  if(!points.some(p=>sampleLayer(mask,p.x,p.y)>64))return
  // A solid stroke over a reliable open hand used to paint the original
  // background back between fingers. Repair only missed joints.
  const supported=i=>sampleLayer(mask,points[i].x,points[i].y)>145
  // A joint can be intact on both ends of a missing finger segment.
  function intact(i){
    if(!supported(i))return false
    if(!i||i%4===1)return true
    const a=points[i-1],b=points[i]
    return [.25,.5,.75].every(t=>sampleLayer(mask,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t)>120)
  }
  if(mask.hd&&points.every((_,i)=>intact(i)))return
  const curled=[8,12,16,20].filter(i=>Math.hypot(xy[i][0]-xy[0][0],xy[i][1]-xy[0][1])<1.32*length).length>=3
  ctx.save()
  ctx.lineJoin=ctx.lineCap='round'
  ctx.strokeStyle=ctx.fillStyle='white'
  function trace(indices,width,solid=false){
    ctx.beginPath()
    for(const i of indices)ctx.lineTo(...xy[i])
    if(solid){ctx.closePath();ctx.fill()}
    ctx.lineWidth=Math.max(3,unit*width)
    ctx.stroke()
  }
  if(!mask.hd||![0,1,2,5,9,13,17].every(supported))trace([0,1,2,5,9,13,17],curled?.48:.32,true)
  for(const i of [1,5,9,13,17]){
    if(mask.hd&&[i,i+1,i+2,i+3].every(intact))continue
    trace([i,i+1,i+2,i+3],curled?.38:i===1?.32:.235)
  }
  ctx.restore()
}
function subjectLayers(plan,brush){
  const last=masks.get(plan)
  if(last&&last.brush===brush)return last
  const {w,h,alpha}=plan.mask
  const ctx=setCanvas(w,h)
  if(plan.demo)demoOutline(ctx)
  else{
    const pixels=ctx.createImageData(w,h)
    for(let i=0;i<alpha.length;i++)pixels.data[4*i+3]=alpha[i]
    ctx.putImageData(pixels,0,0)
  }
  for(const points of plan.fingers||[])retainHand(ctx,points,plan.mask)
  if(!plan.demo&&plan.mask.bg){
    const layer=ctx.getImageData(0,0,w,h)
    for(let i=0;i<w*h;i++)if(plan.mask.bg[i]&&alpha[i]<120)layer.data[4*i+3]=0
    ctx.putImageData(layer,0,0)
  }
  for(const mark of brush||[])drawMark(ctx,mark)
  // Restore the core of each detected face, including after a stray eraser stroke.
  ctx.fillStyle='white'
  for(const f of plan.faces||[]){
    ctx.beginPath()
    ctx.ellipse(w*f.x,h*f.y,.43*w*f.w,.43*h*f.h,0,0,2*Math.PI)
    ctx.fill()
  }
  const soft=setCanvas(w,h)
  soft.filter=plan.mask.hd?'blur(0.65px)':'blur(1.2px)'
  soft.drawImage(ctx.canvas,0,0)
  const matte=alphaMap(soft)
  matte.hd=!!plan.mask.hd
  soft.clearRect(0,0,w,h)
  soft.filter='blur('+Math.max(4,Math.min(w,h)*.023)+'px)'
  soft.drawImage(ctx.canvas,0,0)
  const result={brush,matte,issue:reviewMatte(plan.audit,matte),shadow:alphaMap(soft)}
  masks.set(plan,result)
  return result
}
function recommendSet(plan){
  const f=plan.faces?.[0]
  if(f?.blink||plan.mid<100)return 'moon'
  if(f?.smile||plan.gains[2]<-5)return 'berry'
  return 'honey'
}
function qualityIssue(p){
  if(!p?.set||!p.plan.mask)return ''
  return subjectLayers(p.plan,p.brush).issue
}
function composeSet(plan,set,brush,repairPreview=false){
  if(!repairPreview&&subjectLayers(plan,brush).issue)return null
  const plate=set.id==="creative"?newFrame(plan,set):plates[set.id]
  if(!plate)return null
  const {matte,shadow}=subjectLayers(plan,brush)
  const {values,cols}=plan.lightMap
  let balance=0
  for(let i=0;i<values.length;i++)balance+=values[i]*(i%cols<cols/2?1:-1)
  // Measure light on the subject only. Ignore the old backdrop.
  let left=0,right=0,l=0,r=0
  values.forEach((value,i)=>{
    const u=(i%cols+.5)/cols,v=(Math.floor(i/cols)+.5)*cols/values.length
    if(sampleLayer(matte,u,v)<210)return
    if(u<.5){left+=value;l++}else{right+=value;r++}
  })
  const delta=l&&r?left/l-right/r:0
  const side=(delta||balance)>0?1:-1
  const lighting={close:!!plan.profile?.close,strength:clamp(Math.abs(delta)*.42,4,24),
    exposure:clamp((((left+right)/(l+r))||plan.mid)-150,-55,55)*.2,
    warmth:clamp(((plan.gains?.[2]||0)-(plan.gains?.[0]||0))*.32,-6,6),
    flat:!!plan.profile?.feet}

  if(lighting.close&&set.id==="moon"){
    const moon=closeMoon(plate,matte)
    return {lighting,plate:moon.plate,matte,shadow,side,edge:set.edge,flip:moon.flip!==set.flip,light:set.light}
  }
  if(set.id==='creative')return {lighting,plate,matte,shadow,flip:set.flip,side,light:set.light,edge:set.edge,fitted:true}
  // Score how much of each arrangement would be hidden by this subject.
  // Place the main prop on the clearer side and slide it out of crowded edges.
  const targets={honey:[[.09,.25,2],[.9,.16,1]],moon:[[.09,.21,2],[.92,.36,1]],berry:[[.1,.13,2],[.92,.25,1]]}
  let mirror=false, crop=0, best=Infinity
  for(const flipped of [false,true])for(const inset of [0,.025,.05]){
    let cost=inset*3
    for(const [x,y,weight] of targets[set.id]){
      for(const dx of [-.055,0,.055])for(const dy of [-.07,0,.07]){
        const pos=(x+dx-inset)/(1-2*inset)
        cost+=weight*sampleLayer(matte,flipped?1-pos:pos,y+dy)/255
      }
    }
    if(cost<best){best=cost;mirror=flipped;crop=inset}
  }
  return {lighting,plate,matte,shadow,side,crop,edge:set.edge,flip:mirror!==set.flip,
    light:set.light}
}
function themeControls(p){
  professionalControls(p)
  const ready=p.scanned&&!p.pending&&!!p.plan.mask
  creativeControls(p,ready)
  const available=p.set?.pro!=null?professionalImages[p.set.pro].naturalWidth:p.set?.id==='creative'?p.set.frame||props.naturalWidth:plates[p.set?.id]
  const name=recommendSet(p.plan)
  $('makePortrait').disabled=!ready||!plates[name]
  $('makePortrait').textContent=ready?'智能匹配 · '+sets[name]:'智能匹配布景'
  $('noSet').disabled=!p.set
  $('setTools').hidden=!ready||!p.set
  $('sceneSave').disabled=!ready||!available
  $('themeStatus').textContent=!p.scanned?'正在本机识别人物轮廓…':!ready?'未可靠分离人物，请换一张主体清晰的单人照':
    p.set&&!available?'布景尚未加载，请检查网络后刷新':
    p.set?setName(p.set)+' · '+(p.plan.mask.hd?'高清抠图 · ':p.demo?'':'基础抠图 · ')+(p.demo?'样片已手工修边':p.plan.fingers?.length?'已保护 '+p.plan.fingers.length+' 只手，请检查指尖':'未识别到手部，可点「修正轮廓」'):'适合俯拍平躺照 · 默认保留原图人物'
  const issue=qualityIssue(p)
  $('reviewRisk').hidden=!issue
  $('proofSheet').disabled=!!issue
  if(issue){
    $('sceneSave').disabled=$('save').disabled=$('share').disabled=true
    $('themeStatus').textContent='换景已暂停 · '+issue+'。请点「查看标记并修正」，或选择原背景。'
  }
  for(const button of $('sets').children){
    button.disabled=!ready||!plates[button.dataset.set]
    button.setAttribute('aria-pressed',button.dataset.set===p.set?.id)
  }
  if(p.set){
    $('setLight').value=p.set.light
    $('setEdge').value=p.set.edge
  }
}
function chooseSet(id){
  if(!active?.plan.mask||!plates[id])return
  adjust({set:{id,edge:0,light:0,flip:false,prior:active.set?.prior??active.power},power:0,patches:[]})
  slider.value=0
  compare()
}
for(const [id,title] of Object.entries(sets)){
  const button=document.createElement('button'),pic=new Image()
  button.dataset.set=id
  button.disabled=true
  pic.alt=''
  button.append(pic,title)
  $('sets').append(button)
  button.onclick=()=>chooseSet(id)
  pic.onload=()=>{
    const ctx=setCanvas(pic.naturalWidth,pic.naturalHeight)
    ctx.drawImage(pic,0,0)
    plates[id]=ctx.getImageData(0,0,pic.naturalWidth,pic.naturalHeight)
    if(active){
      themeControls(active)
      if(active.set?.id===id)render()
    }
  }
  pic.onerror=()=>button.textContent=title+' · 加载失败'
  backdropsReady.then(()=>{pic.src='themes/'+id+'.jpg'})
}
$('makePortrait').onclick=()=>chooseSet(recommendSet(active.plan))
$('noSet').onclick=()=>adjust({set:null,power:active.power||active.set?.prior||0})
$('sceneSave').onclick=()=>$('save').click()
$('flipSet').onclick=()=>adjust({set:{...active.set,flip:!active.set.flip}})
for(const [id,key] of [['setLight','light'],['setEdge','edge']]){
  $(id).oninput=e=>adjust({set:{...active.set,[key]:+e.target.value}},true)
  $(id).onchange=()=>{active.dragging=false;saveProject()}
}

$('reviewRisk').onclick=()=>$('maskEdit').click()
$('maskEdit').onclick=()=>{
  const p=active
  if(!p?.set||!p.plan.mask)return
  show('修正人物轮廓',`<div id="brushTools"><button id="retain" aria-pressed="true">保留人物</button><button id="cut" aria-pressed="false">擦除背景</button></div>
    <label><input type="checkbox" id="seeHands" checked> 透出原图，找回被遮挡的手指</label>
    <canvas id="brushPad"></canvas><label>笔刷大小 <input id="brushSize" type="range" min="1" max="18" value="5"></label>
    <div id="brushTip">沿原图手指涂抹，关闭透视检查成片。</div>
    <div class="row"><button id="popMark">撤回一笔</button><button id="clearMarks">重置</button><button id="doneMarks">应用</button></div>`)
  const pad=$('brushPad'),src=bitmap(before,720)
  pad.width=src.width;pad.height=src.height
  const ctx=pad.getContext('2d')
  let brush=p.brush||[], keep=true, draft=null
  function repaint(){
    const pixels=src.getContext('2d').getImageData(0,0,src.width,src.height)
    ctx.putImageData(enhance(pixels,settings({...p,brush,repairPreview:true})),0,0)
    if($('seeHands').checked){
      ctx.globalAlpha=.6;ctx.drawImage(src,0,0);ctx.globalAlpha=1
    }
    const {issue,matte}=subjectLayers(p.plan,brush)
    if(issue){
      const view=ctx.getImageData(0,0,src.width,src.height)
      for(let y=0;y<src.height;y++)for(let x=0;x<src.width;x++){
        const i=Math.floor(y*matte.h/src.height)*matte.w+Math.floor(x*matte.w/src.width)
        const flag=p.plan.audit.evidence[i]
        if(!flag||(flag===3?matte.alpha[i]>=140:matte.alpha[i]<120))continue
        const k=4*(y*src.width+x)
        view.data[k]=flag===3?30:255
        view.data[k+1]=flag===3?210:view.data[k+1]*.42
        view.data[k+2]=flag===3?180:view.data[k+2]*.55
      }
      ctx.putImageData(view,0,0)
      $('brushTip').textContent='绿色为疑似缺口，用「保留人物」补回。红色为疑似残留，仅擦除确认属于背景的部分。'
    }else $('brushTip').textContent='未发现大块疑似残留，请核对手指和帽檐。'
    $('popMark').disabled=!brush.length
  }
  function mode(value){
    keep=value
    $('retain').setAttribute('aria-pressed',value)
    $('cut').setAttribute('aria-pressed',!value)
  }
  if(qualityIssue(p))mode(qualityIssue(p).includes('缺口'))
  $('seeHands').onchange=repaint
  $('retain').onclick=()=>mode(true)
  $('cut').onclick=()=>mode(false)
  function point(e){
    const r=pad.getBoundingClientRect()
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]
  }
  pad.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    pad.setPointerCapture(e.pointerId)
    draft={keep,size:+$('brushSize').value/100,xy:[point(e)]}
    ctx.strokeStyle=keep?'#38e3ae99':'#ff654499'
    ctx.lineWidth=draft.size*pad.width
    ctx.lineCap='round'
  }
  pad.onpointermove=e=>{
    if(!draft||!e.isPrimary)return
    const [x,y]=draft.xy.at(-1),[u,v]=point(e)
    ctx.beginPath()
    ctx.moveTo(x*pad.width,y*pad.height)
    ctx.lineTo(u*pad.width,v*pad.height)
    ctx.stroke()
    draft.xy.push([u,v])
  }
  pad.onpointerup=e=>{
    if(!draft||!e.isPrimary)return
    draft.xy.push(point(e))
    brush=[...brush,draft]
    draft=null
    repaint()
  }
  pad.onpointercancel=()=>{draft=null;repaint()}
  $('clearMarks').onclick=()=>{brush=[];repaint()}
  $('popMark').onclick=()=>{brush=brush.slice(0,-1);repaint()}
  $('doneMarks').onclick=()=>{adjust({brush});$('modal').close()}
  $('modal').addEventListener('close',()=>$('info').replaceChildren(),{once:true})
  repaint()
}

function setName(set){
  if(set.pro!=null)return professionalNames[set.pro]
  if(set.id!=='creative')return sets[set.id]
  return (set.frame?'云端 · ':'本机 · ')+concepts[set.idea][0]
}

// Scale the moon into the free margin of close portraits. The lower textile
// provides a continuous backing when the opposite props would touch the face.
const moonFrames=new WeakMap()
function closeMoon(plate,matte){
  if(moonFrames.has(matte))return moonFrames.get(matte)
  const w=plate.width,h=plate.height,src=setCanvas(w,h),ctx=setCanvas(w,h)
  src.putImageData(plate,0,0)
  ctx.drawImage(src.canvas,0,h*.58,w,h*.42,0,0,w,h)
  let best={size:0,flip:false}
  for(const flip of [false,true]){
    for(let s=.94;s>.36;s-=.05){
      let clear=true
      for(let x=0;x<=.28&&clear;x+=.02)for(let y=0;y<=.5;y+=.025){
        if(sampleLayer(matte,flip?1-x*s:x*s,y*s*Math.min(1,matte.w/matte.h))>70){clear=false;break}
      }
      if(clear&&s>best.size){best={size:s,flip};break}
    }
  }
  const s=best.size||.36
  const patch=setCanvas(w,h)
  patch.drawImage(src.canvas,0,0)
  patch.globalCompositeOperation='destination-in'
  for(const [x,y] of [[w*.52,0],[0,h*.75]]){
    const fade=patch.createLinearGradient(0,0,x,y)
    fade.addColorStop(.68,'black');fade.addColorStop(1,'transparent')
    patch.fillStyle=fade;patch.fillRect(0,0,w,h)
  }
  ctx.drawImage(patch.canvas,0,0,w*s,h*s)
  const result={plate:ctx.getImageData(0,0,w,h),flip:best.flip}
  moonFrames.set(matte,result)
  return result
}
