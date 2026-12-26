const {test}=require('node:test')
const assert=require('node:assert/strict')
const {diagnose,enhance}=require('../engine')
function run(fn,power=75){
  const data=new Uint8ClampedArray(100*100*4)
  for(let i=0;i<10000;i++){
    const v=fn(i)
    data.set([...(typeof v==='number'?[v,v,v]:v),255],i*4)
  }
  const image={width:100,height:100,data}
  const plan=diagnose(image)
  enhance(image,{style:'true',power,plan})
  return {data,plan}
}
test('balanced midtones remain neutral, blown highlights stay white',()=>{
  for(const v of [0,128,255])assert.equal(run(()=>v).data[0],v)
})
test('dark input lifted, bright input restrained',()=>{
  assert.ok(run(()=>55).data[0]>70)
  assert.ok(run(()=>225).data[0]<225)
})
test('backlit split scene adjusts shadows independently',()=>{
  const {data,plan}=run(i=>i<2000?55:245)
  assert.ok(data[0]>70 && data[9999*4]<=245)
  assert.equal(plan.scene,'强明暗反差')
})
test('reduce green and warm casts on neutral samples',()=>{
  const green=run(()=>[150,180,150]).data
  assert.ok(green[1]-green[0]<20)
  const warm=run(()=>[193,177,151]).data
  assert.ok(warm[0]-warm[2]<30)
})
test('zero strength bypasses all edits',()=>{
  assert.deepEqual([...run(()=>[30,45,70],0).data.slice(0,4)],[30,45,70,255])
})
test('detect soft gradient and noisy gray field',()=>{
  assert.ok(run(i=>70+i%100).plan.soft)
  const noisy=run(i=>128+((i%2)?6:-6))
  assert.ok(noisy.plan.noisy)
  assert.ok(noisy.data[103*4]-noisy.data[102*4]<12)
})
