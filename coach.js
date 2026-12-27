'use strict'
// Coordinates refer to the square camera crop, with (0,0) at top left.
function evaluateFrame(index,targets,faces,body,tilt){
  const overhead=[0,2,11].includes(index)
  const oblique=index===8
  const angle=tilt==null?'角度待核对':Math.round(tilt)+'°'
  const response=(text,pose='',aligned=false)=>({text,pose,angle,aligned})
  if([1,4].includes(index))return response('手脚特写请手动对齐虚线','手动构图')
  const full=overhead||index===7
  const count=index===8?1:targets.length
  if(!full&&faces.length!==count)return response(count===1?'请让一张脸完整入镜':'请让 '+count+' 张脸同时入镜')
  let pose='',items=[]
  if(full){
    const visible=i=>body?.[i]?.visibility>.55
    const ids=overhead?[0,11,12,23,24,27,28]:[0,11,12,13,14]
    if(!ids.every(visible))return response(overhead?'请让头和双脚完整入镜':'请让脸、肩膀和双肘入镜')
    const xs=ids.map(i=>body[i].x),ys=ids.map(i=>body[i].y)
    if(overhead){
      pose='全身入镜'
      const feet=(body[27].y+body[28].y)/2
      const head=body[0]
      if(feet-head.y<0.18||Math.abs(head.x-(body[27].x+body[28].x)/2)>.2)
        return response('转动手机，让头在上、脚在下',pose)
      const height=feet-head.y
      const [x,y,,ry]=targets[0]
      items=[{dx:(Math.min(...xs)+Math.max(...xs))/2-x/100,dy:(feet+head.y)/2-y/100,ratio:height/(ry*.0145)}]
    }else{
      pose='抬头姿势'
      if(body[0].y>=Math.min(body[13].y,body[14].y)-.06)return response('还没对齐，请等待自然抬头','观察中')
      if(faces.length!==1)return response('请让宝宝的脸完整入镜',pose)
    }
  }
  if(!items.length){
    pose=pose||(count>1?count+' 人合影':'人像构图')
    const goals=targets.slice(0,count).sort((a,b)=>a[0]-b[0])
    items=[...faces].sort((a,b)=>a.xCenter-b.xCenter).map((f,i)=>{
      const [x,y,rx]=goals[i]
      return {dx:f.xCenter-x/100,dy:f.yCenter-y/100,ratio:f.width/(rx*.017)}
    })
  }
  const mean=key=>items.reduce((n,v)=>n+v[key],0)/items.length
  const dx=mean('dx'),dy=mean('dy')
  if(items.some(v=>v.ratio>1.28))return response('稍微退后一点',pose)
  if(Math.abs(dx)>.075)return response(dx>0?'向右移动手机 →':'← 向左移动手机',pose)
  if(Math.abs(dy)>.08)return response(dy>0?'向下移动取景 ↓':'向上移动取景 ↑',pose)
  if(mean('ratio')<.72)return response('画面偏远，稍微拉近取景',pose)
  if(items.some(v=>Math.abs(v.dx)>.14||Math.abs(v.dy)>.14||v.ratio<.54))
    return response('调整合影位置，对齐各自的圈',pose)
  if(tilt==null)return response('位置和远近合适，请手动核对角度',pose)
  const [low,high]=overhead?[0,28]:oblique?[25,65]:[68,108]
  if(tilt>high)return response('镜头再向下倾一点',pose)
  if(tilt<low)return response('镜头再抬高一点',pose)
  return response('构图合适，可以拍照了',pose,true)
}

function createCoach(video,output,voice){
  let tilt=null,enabled=false,stopped=false,timer,detector,poseModel
  const speech=window.speechSynthesis
  const orientation=e=>{
    if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return
    const r=Math.PI/180
    tilt=Math.acos(Math.cos(e.beta*r)*Math.cos(e.gamma*r))/r
  }
  window.addEventListener('deviceorientation',orientation)
  let last='',since=0,said='',time=-Infinity,frames=0
  function speak(text){
    if(!enabled)return
    const msg=new SpeechSynthesisUtterance(text.replace(/[←→↑↓]/g,''))
    msg.lang='zh-CN'
    msg.onerror=e=>{
      if(!stopped&&enabled&&!['canceled','interrupted'].includes(e.error)){
        enabled=false
        voice.textContent='语音不可用'
      }
    }
    speech.cancel()
    speech.speak(msg)
  }
  voice.disabled=!speech
  voice.textContent=speech?'开启语音':'仅文字引导'
  voice.onclick=()=>{
    enabled=!enabled
    voice.textContent=enabled?'关闭语音':'开启语音'
    if(enabled){said='';speak('语音引导已开启')}
    else speech.cancel()
  }
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=320
  const ctx=canvas.getContext('2d')
  const config={locateFile:f=>'vendor/'+f}
  function start(index,targets){
    const needsPose=[0,2,7,11].includes(index)
    const needsFace=![0,1,2,4,11].includes(index)
    let body,faces=[]
    output.textContent='正在本地识别，仍可手动拍照'
    async function tick(){
      if(stopped)return
      try{
        const w=video.videoWidth,h=video.videoHeight,s=Math.min(w,h)
        if(!s||video.readyState<2){timer=setTimeout(tick,250);return}
        ctx.drawImage(video,(w-s)/2,(h-s)/2,s,s,0,0,320,320)
        if(needsPose&&!poseModel){
          poseModel=new Pose(config)
          poseModel.setOptions({modelComplexity:0,smoothLandmarks:true,minDetectionConfidence:.6,minTrackingConfidence:.6})
          poseModel.onResults(r=>{body=r.poseLandmarks})
        }
        if(needsFace&&!detector){
          detector=new FaceDetection(config)
          detector.setOptions({model:'short',minDetectionConfidence:.6})
          detector.onResults(r=>{faces=r.detections.map(d=>d.boundingBox)})
        }
        if(poseModel)await poseModel.send({image:canvas})
        if(!stopped&&detector)await detector.send({image:canvas})
        if(stopped)return
        const advice=evaluateFrame(index,targets,faces,body,tilt)
        const now=performance.now()
        if(last!==advice.text){last=advice.text;since=now;frames=0}
        frames++
        const stable=frames>=3&&now-since>=700
        const ready=stable&&advice.aligned
        const prompt=advice.aligned&&!stable?'保持稳定…':last
        output.textContent=[advice.pose,advice.angle,prompt].filter(Boolean).join(' · ')
        output.classList.toggle('ready',ready)
        if(enabled&&stable&&said!==last&&(ready||now-time>2800)){
          speak(last)
          time=now
          said=last
        }
        timer=setTimeout(tick,200)
      }catch{
        if(!stopped)output.textContent='自动识别不可用，请按虚线手动构图'
      }
    }
    tick()
  }
  return {start,stop(){
    stopped=true
    clearTimeout(timer)
    if(enabled)speech.cancel()
    window.removeEventListener('deviceorientation',orientation)
    output.classList.remove('ready')
    for(const task of [detector,poseModel])task?.close().catch(()=>{})
  }}
}
if(typeof module!=='undefined')module.exports={evaluateFrame}
