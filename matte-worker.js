'use strict'
importScripts('matting.js','vendor/ort.wasm.min.js')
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
self.onmessage=async({data})=>{
  try{
    const mask=refineMatte(data.detail,data.base,await infer(data.input),data.faces)
    if(!mask)return postMessage(null)
    postMessage(mask,[mask.alpha.buffer])
  }catch(e){postMessage({error:String(e)})}
}
