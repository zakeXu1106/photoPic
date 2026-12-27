'use strict'
// One inference at a time: each MediaPipe solution owns a single callback.
const portraitEngine=(()=>{
  let queue=Promise.resolve(), detector, segmenter, mesh, hands
  const config={locateFile:file=>'vendor/'+file}
  function run(task,image,read){
    let output
    task.onResults(result=>{output=read(result)})
    return task.send({image}).then(()=>output)
  }
  function readMask(result){
    const {segmentationMask:source}=result
    const canvas=document.createElement('canvas')
    const w=canvas.width=source.width, h=canvas.height=source.height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(source,0,0)
    const rgba=ctx.getImageData(0,0,w,h).data
    const alpha=new Uint8Array(w*h)
    let bg=0,fg=0
    for(let i=0;i<alpha.length;i++){
      alpha[i]=rgba[i*4+3]
      if(alpha[i]<40)bg++
      if(alpha[i]>210)fg++
    }
    if(Math.min(bg,fg)<alpha.length*.025)return null
    return {w,h,alpha}
  }
  async function detectHands(image){
    if(!hands){
      hands=new Hands(config)
      hands.setOptions({modelComplexity:1,maxNumHands:4,minDetectionConfidence:.45})
    }else await hands.reset()
    return run(hands,image,r=>r.multiHandLandmarks||[])
  }
  async function scan(image,skipHands){
    if(!detector){
      detector=new FaceDetection(config)
      detector.setOptions({model:'short',minDetectionConfidence:.65})
    }
    const boxes=await run(detector,image,r=>r.detections.map(d=>d.boundingBox))
    const pixels=image.getContext('2d').getImageData(0,0,image.width,image.height)
    const faces=measureFaces(pixels,boxes)
    let zones
    if(faces.length)try{
      if(!mesh){
        mesh=new FaceMesh(config)
        mesh.setOptions({maxNumFaces:4,refineLandmarks:true,minDetectionConfidence:.55})
      }else await mesh.reset()
      zones=portraitZones(pixels,faces,await run(mesh,image,r=>r.multiFaceLandmarks))
    }catch{ /* Keep detector-based lighting when mesh is unavailable. */ }
    try{
      if(!segmenter){
        segmenter=new SelfieSegmentation(config)
        segmenter.setOptions({modelSelection:0})
      }
      const mask=await run(segmenter,image,readMask)
      if(mask&&faces.every(f=>mask.alpha[Math.floor(f.y*mask.h)*mask.w+Math.floor(f.x*mask.w)]>180)){
        let fingers=[]
        if(!skipHands)try{fingers=await detectHands(image)||[]}catch{}
        return {faces,zones,mask,fingers,profile:describeFrame(pixels,mask,faces),candidates:findClutter(pixels,faces,mask),softened:softenBackground(pixels,mask)}
      }
    }catch{ /* Face corrections still work if segmentation is unavailable. */ }
    return {faces,zones}
  }
  return (image,skipHands=false)=>{
    const pending=queue.then(()=>scan(image,skipHands))
    queue=pending.catch(()=>{})
    let timer
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),40000)})
    return Promise.race([pending,timeout]).catch(()=>null).finally(()=>clearTimeout(timer))
  }
})()
// Build a small, premultiplied background pyramid level. Remove foreground
// before downsampling so hair and clothing cannot bleed into the background.
function softenBackground(pixels,mask){
  const {width:w,height:h}=pixels
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  for(let i=0;i<w*h;i++){
    const u=Math.min(mask.w-1,Math.floor((i%w+.5)*mask.w/w))
    const v=Math.min(mask.h-1,Math.floor((Math.floor(i/w)+.5)*mask.h/h))
    pixels.data[4*i+3]=Math.max(0,255-2*mask.alpha[v*mask.w+u])
  }
  canvas.getContext('2d').putImageData(pixels,0,0)
  const small=bitmap(canvas,72)
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,w,h)
  ctx.drawImage(small,0,0,w,h)
  return ctx.getImageData(0,0,w,h)
}

// Rasterize once at analysis scale. All previews and export tiles use the
// same normalized coordinates, including rotated and off-centre faces.
function portraitZones({width:w,height:h,data},faces,meshes){
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const skin=new Uint8Array(w*h), eyes=skin.slice(), spots=skin.slice()
  let count=0, hits=0
  for(const points of meshes){
    const nose=points[1]
    const f=faces.find(b=>!b.mapped&&Math.abs(nose.x-b.x)<b.w*.45&&Math.abs(nose.y-b.y)<b.h*.45)
    if(!f||f.w*w<50)continue
    const path=ids=>{
      ctx.beginPath()
      for(const id of ids)ctx.lineTo(points[id].x*w,points[id].y*h)
      ctx.closePath()
    }
    const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
    const lids=[[33,160,158,133,153,144],[362,385,387,263,373,380]]
    ctx.clearRect(0,0,w,h)
    ctx.fillStyle='red'
    path(oval)
    ctx.fill()
    ctx.lineWidth=Math.max(2,f.w*w*.04)
    for(const ids of [...lids,[61,40,37,0,267,270,291,321,314,17,84,91],[70,105,107],[336,334,300],[98,2,327]]){
      path(ids)
      ctx.fillStyle='black'
      ctx.fill()
      ctx.stroke()
    }
    ctx.fillStyle='lime'
    for(const ids of lids){path(ids);ctx.fill()}
    const map=ctx.getImageData(0,0,w,h).data
    const radius=Math.max(2,Math.round(f.w*w*.037))
    let red=0,blue=0,n=0
    const mouth=points[14]
    const distance=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h)
    f.blink=distance(159,145)<.16*distance(33,133)&&distance(386,374)<.16*distance(362,263)
    const corners=(points[61].y+points[291].y)/2
    f.smile=(points[13].y-corners)*h>.065*distance(61,291)&&distance(61,291)>.28*f.w*w
    for(let i=0;i<skin.length;i++){
      const j=i*4
      if(map[j+1])eyes[i]=map[j+1]
      if(!map[j])continue
      skin[i]=map[j]
      const y=luma(data,j)
      if(y>38&&y<232){
        red+=data[j]-y
        blue+=data[j+2]-y
        n++
      }
      // Small, bright, low-chroma outliers near the mouth only.
      const x=i%w,row=Math.floor(i/w)
      if(Math.abs(x-mouth.x*w)>f.w*w*.31||Math.abs(row-mouth.y*h)>f.h*h*.23||
        x<radius||x>=w-radius||row<radius||row>=h-radius||y<130||Math.abs(data[j]-data[j+2])>37)continue
      let darker=0
      for(const offset of [1,-1,w,-w,w+1,w-1,1-w,-1-w]){
        const k=j+4*radius*offset
        if(map[k]&&luma(data,k)<y-17)darker++
      }
      if(darker>=6){spots[i]=255;hits++}
    }
    if(n)Object.assign(f,{mapped:true,red:red/n,blue:blue/n})
    count++
  }
  if(!count)return
  return {skin:{w,h,alpha:skin},eyes:{w,h,alpha:eyes},spots:hits>=3?{w,h,alpha:spots}:null,count}
}
