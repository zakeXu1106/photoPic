'use strict'
// One inference at a time: each MediaPipe solution owns a single callback.
const portraitEngine=(()=>{
  let queue=Promise.resolve(), detector, segmenter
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
  async function scan(image){
    if(!detector){
      detector=new FaceDetection(config)
      detector.setOptions({model:'short',minDetectionConfidence:.65})
    }
    const boxes=await run(detector,image,r=>r.detections.map(d=>d.boundingBox))
    const pixels=image.getContext('2d').getImageData(0,0,image.width,image.height)
    const faces=measureFaces(pixels,boxes)
    if(!faces.length)return {faces}
    try{
      if(!segmenter){
        segmenter=new SelfieSegmentation(config)
        segmenter.setOptions({modelSelection:0})
      }
      const mask=await run(segmenter,image,readMask)
      if(mask&&faces.every(f=>mask.alpha[Math.floor(f.y*mask.h)*mask.w+Math.floor(f.x*mask.w)]>180))
        return {faces,mask,candidates:findClutter(pixels,faces,mask),softened:softenBackground(pixels,mask)}
    }catch{ /* Face corrections still work if segmentation is unavailable. */ }
    return {faces}
  }
  return image=>{
    const pending=queue.then(()=>scan(image))
    queue=pending.catch(()=>{})
    let timer
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),12000)})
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
