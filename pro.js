'use strict'
const professionalNames=['小新漫画屋','奶油小熊','小小宇航员','水果宝宝','周岁生日','复古玩具屋']
const framingLabels={close:'近景',half:'半身',full:'全身'}
const proCache=new WeakMap()
function recommendedStudio(profile){
  return ({comic:0,rainbow:1,twinkle:2,orange:3,bus:5,bear:5})[profile.idea]??1
}
function studioLayout(plan,set){
  const f=plan.profile
  const face=plan.faces?.[0]
  let bottom=0
  for(let i=0;i<20;i++)bottom+=sampleLayer(plan.mask,(i+.5)/20,.982)/255
  const full=f.feet||(bottom<1.4&&face&&face.h<.28)
  const mode=set.framing&&set.framing!=='auto'?set.framing:f.close?'close':full?'full':'half'
  // Score the upper and lower props independently of subject framing.
  const band=mode==='close'?.34:mode==='half'?.26:.2
  function cost(right){
    let value=(f.side==='right')===right?0:f.pose==='抬手'?45:8
    for(let i=0;i<6;i++)for(let j=0;j<12;j++){
      const u=band*(i+.5)/6
      value+=sampleLayer(plan.mask,right?1-u:u,(j+.5)/12)/255*(j<5?1.6:1)
    }
    return value
  }
  return {mode,right:cost(true)<cost(false)}
}
function professionalFrame(plan,set){
  const img=professionalImages[set.pro]
  if(!img?.naturalWidth||!plan.profile)return null
  const {mode,right}=studioLayout(plan,set)
  const key=[set.pro,mode,right].join('/')
  const cached=proCache.get(plan)
  if(cached?.key===key)return cached.frame
  const a=plan.profile.aspect
  const w=Math.max(1,Math.round(1600*Math.min(1,a))),h=Math.max(1,Math.round(1600*Math.min(1,1/a)))
  const ctx=setCanvas(w,h)
  const zoom={close:1.72,half:1.23,full:1}[mode]
  const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*zoom
  const sw=img.naturalWidth*scale,sh=img.naturalHeight*scale
  // Anchor to the decorated edge. Keep the birthday numeral readable.
  if(right&&set.pro!==4){ctx.translate(w,0);ctx.scale(-1,1)}
  const anchor=[.12,.53,.18,.2,.1,.53][set.pro]
  const y=set.pro===4?0:mode==='full'?1:mode==='half'?.52:anchor
  ctx.drawImage(img,0,(h-sh)*y,sw,sh)
  const frame=ctx.getImageData(0,0,w,h)
  proCache.set(plan,{key,frame})
  return frame
}
const professionalImages=professionalNames.map((name,i)=>{
  const button=document.createElement('button'),img=new Image()
  button.disabled=true;img.alt=''
  button.append(img,name)
  $('proGrid').append(button)
  button.onclick=()=>selectStudio(i)
  img.onload=()=>{if(active?.scanned){themeControls(active);if(active.set?.pro===i)render()}}
  img.onerror=()=>button.textContent=name+' · 加载失败'
  backdropsReady.then(()=>{img.src='themes/pro'+i+'.jpg'})
  return img
})
function professionalControls(p){
  const ready=p.scanned&&!p.pending&&!!p.plan.profile&&!!p.plan.mask
  const chosen=p.set?.pro
  const rec=ready?recommendedStudio(p.plan.profile):null
  $('proAuto').disabled=!ready||!professionalImages[rec].naturalWidth
  $('proAuto').textContent=ready?'智能选景 · '+professionalNames[rec]:'智能选景'
  Array.from($('proGrid').children).forEach((b,i)=>{
    b.disabled=!ready||!professionalImages[i].naturalWidth
    b.setAttribute('aria-pressed',chosen===i)
  })
  if(ready&&chosen!=null){
    $('framing').value=p.set.framing||'auto'
    const layout=studioLayout(p.plan,p.set)
    $('proNote').textContent=[p.plan.profile.tone,p.plan.profile.pose,framingLabels[layout.mode], '仅换背景'].join(' · ')
  }else $('proNote').textContent='构图只调整背景，人物保持原位'
}
async function selectStudio(pro){
  const p=active,framing=$('framing').value
  if(!await prepare(p)||active!==p)return
  applyFrame({pro,framing})
}
$('proAuto').onclick=()=>selectStudio(recommendedStudio(active.plan.profile))
$('framing').onchange=()=>{
  if(active?.set?.pro!=null)adjust({set:{...active.set,framing:$('framing').value}})
}
