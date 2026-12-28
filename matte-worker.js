'use strict'
importScripts('matting.js?v=studio2','vendor/ort.wasm.min.js')
ort.env.wasm.numThreads=1
ort.env.wasm.wasmPaths=new URL('vendor/',self.location.href).href
let model
async function infer(image){
  const {width:w,height:h,data}=image,n=w*h
  model??=await ort.InferenceSession.create('vendor/modnet.onnx',{executionProviders:['wasm']})
  const input=new Float32Array(n*3)
  for(let i=0;i<n;i++)for(let c=0;c<3;c++)input[i+n*c]=data[i*4+c]/127.5-1
  const tensor=new ort.Tensor('float32',input,[1,3,h,w])
  const out=await model.run({[model.inputNames[0]]:tensor})
  const values=out[model.outputNames[0]]
  if(values.data.length!==n)throw Error('Unexpected matte dimensions')
  const alpha=Uint8ClampedArray.from(values.data,v=>v*255)
  tensor.dispose();values.dispose()
  return {w,h,alpha}
}
// A mirrored, tighter view can reveal small side ponytails missed at
// full-frame scale. Never mirror the output or replace facial pixels.
async function headDetail({detail,base,faces},model){
  if(faces.length!==1||typeof OffscreenCanvas==='undefined')return
  const f=faces[0],w=detail.width,h=detail.height
  if(f.w<.14||f.w>.49||f.y<f.h*.72||base.brim?.reduce((n,x)=>n+x,0)>f.w*f.h*base.w*base.h*.6)return
  const side=Math.min(w,h,Math.round(2.42*f.w*w))
  const left=Math.max(0,Math.min(w-side,Math.round(f.x*w-side/2)))
  const top=Math.max(0,Math.min(h-side,Math.round(f.y*h-side*.67)))
  let uncertain=0
  for(let y=0;y<base.h*f.y;y++)for(let x=0;x<base.w;x++){
    const u=x/base.w,v=y/base.h
    if(Math.abs(u-f.x)<.46*f.w||Math.abs(u-f.x)>1.15*f.w||v<f.y-1.6*f.h)continue
    const a=base.raw[y*base.w+x]
    if(a>36&&a<220&&model.alpha[Math.floor(v*model.h)*model.w+Math.floor(u*model.w)]<50)uncertain++
  }
  if(uncertain<base.w*base.h*.002)return
  const src=new OffscreenCanvas(w,h),ctx=new OffscreenCanvas(512,512).getContext('2d')
  src.getContext('2d').putImageData(detail,0,0)
  ctx.translate(512,0);ctx.scale(-1,1)
  ctx.drawImage(src,left,top,side,side,0,0,512,512)
  const crop=await infer(ctx.getImageData(0,0,512,512))
  const added=new Uint8Array(model.alpha.length)
  const original=model.alpha.slice()
  for(let y=0;y<model.h*f.y;y++)for(let x=0;x<model.w;x++){
    const u=(x+.5)/model.w,v=(y+.5)/model.h
    const px=Math.floor(512*(u*w-left)/side),py=Math.floor(512*(v*h-top)/side)
    if(px<2||px>=510||py<2||py>=510||Math.abs(u-f.x)<.37*f.w)continue
    const a=base.raw[Math.floor(v*base.h)*base.w+Math.floor(u*base.w)]
    const value=crop.alpha[py*512+511-px]
    if(a>15&&value>50){
      const i=y*model.w+x
      if(value>original[i]){model.alpha[i]=value;added[i]=1}
    }
  }
  // A detail crop can detect just the tips of a ponytail. Bridge short
  // gaps toward the head only where the first model supports hair.
  const stride=model.w
  for(let i=0;i<added.length;i++){
    if(added[i]!==1||model.alpha[i]<120)continue
    const x=i%stride,y=Math.floor(i/stride)
    for(const [dx,dy] of [[0,1],[1,0],[-1,0],[1,1],[-1,1]]){
      const step=dx+dy*stride
      if(model.alpha[i+step]>125)continue
      for(let k=2;k<f.w*stride*.39;k++){
        if(x+k*dx<0||x+k*dx>=stride||y+k*dy>=model.h)break
        const j=i+k*step
        if(model.alpha[j]<160)continue
        for(let t=1;t<k;t++){
          const u=(x+dx*t+.5)/stride,v=(y+dy*t+.5)/model.h
          const a=base.raw[Math.floor(v*base.h)*base.w+Math.floor(u*base.w)]
          if(a<38)continue
          const idx=4*(Math.floor(v*h)*w+Math.floor(u*w))
          const chroma=detail.data[idx]-detail.data[idx+1]
          const m=i+t*step
          if(chroma< -7&&a<115)continue
          model.alpha[m]=Math.max(model.alpha[m],Math.min(255,a*2+66))
          added[m]=2
        }
        break
      }
    }
  }
  // Discard isolated new fragments which never connect to the initial matte.
  const seen=new Uint8Array(added.length),q=new Int32Array(added.length)
  for(let i=0;i<added.length;i++){
    if(!added[i]||seen[i])continue
    let count=1,connected=false
    q[0]=i;seen[i]=1
    for(let k=0;k<count;k++){
      const j=q[k]
      for(const t of [j-stride,j+stride,j-1,j+1]){
        if(Math.abs(t%stride-j%stride)>1)continue
        if(original[t]>150)connected=true
        if(added[t]&&!seen[t]){q[count++]=t;seen[t]=1}
      }
    }
    if(!connected)for(let k=0;k<count;k++)model.alpha[q[k]]=original[q[k]]
  }
}
self.onmessage=async({data})=>{
  try{
    const modelMask=await infer(data.input)
    try{await headDetail(data,modelMask)}catch{ /* Retain first pass on low-memory devices. */ }
    const mask=refineMatte(data.detail,data.base,modelMask,data.faces)
    if(!mask)return postMessage(null)
    postMessage(mask,[mask.alpha.buffer])
  }catch(e){postMessage({error:String(e)})}
}
