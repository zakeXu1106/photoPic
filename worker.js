importScripts('cleanup.js','engine.js')
onmessage=({data:{image,settings}})=>{
  const result=enhance(image,settings)
  postMessage(result,[result.data.buffer])
}
