importScripts('cleanup.js','engine.js?v=studio2')
let plate
onmessage=({data:{image,settings}})=>{
  if(settings.scene){
    if(settings.scene.plate)plate=settings.scene.plate
    else settings.scene.plate=plate
  }
  const result=enhance(image,settings)
  postMessage(result,[result.data.buffer])
}
