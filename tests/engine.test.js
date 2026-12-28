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

const {measureFaces}=require('../engine')
function portrait(width=100,height=100){
  const data=new Uint8ClampedArray(width*height*4)
  for(let i=0;i<data.length;i+=4){
    const x=i/4%width/width
    data.set(x<.4?[86,64,50,255]:[212,183,146,255],i)
  }
  const image={width,height,data}
  const boxes=[.22,.78].map(xCenter=>({xCenter,yCenter:.5,width:.25,height:.3}))
  const faces=measureFaces(image,boxes)
  const mask={w:3,h:3,alpha:Uint8Array.from([0,0,0,255,255,255,0,0,0])}
  return {image,options:{plan:{...diagnose(image),faces,mask},style:'warm',power:75}}
}
test('only the shadowed face gets additional light',()=>{
  const {image,options}=portrait()
  assert.ok(options.plan.faces[0].lift>0)
  assert.equal(options.plan.faces[1].lift,0)
  const lit=enhance(structuredClone(image),options).data
  const plain=enhance(image,{...options,fill:false}).data
  assert.ok(lit[5022*4]>plain[5022*4])
  assert.equal(lit[5078*4],plain[5078*4])
})
test('protect preserves original facial chroma; background ignores both faces',()=>{
  const {image,options}=portrait()
  const protectedPixels=enhance(structuredClone(image),options).data
  const tinted=enhance(structuredClone(image),{...options,protect:false}).data
  const cleaned=enhance(image,{...options,clean:true}).data
  const reds=(d,i)=>d[i]-d[i+2]
  const i=5078*4
  assert.ok(Math.abs(reds(protectedPixels,i)-66)<Math.abs(reds(tinted,i)-66))
  for(const x of [22,78]){
    const pos=(5000+x)*4
    assert.deepEqual(cleaned.slice(pos,pos+4),protectedPixels.slice(pos,pos+4))
  }
  assert.ok(reds(cleaned,0)<reds(protectedPixels,0))
})
test('normalized face and mask coordinates agree across export strip boundaries',()=>{
  const {image,options}=portrait(100,512)
  options.clean=true
  const ref=enhance(structuredClone(image),options).data
  const tile={width:100,height:258,data:image.data.slice(127*400,385*400)}
  const result=enhance(tile,{...options,originY:127,fullHeight:512})
  assert.deepEqual(result.data.slice(400,-400),ref.slice(128*400,384*400))
})
test('new natural preset increases midtone separation and protects facial highlights',()=>{
  const {image,options}=portrait()
  const result=enhance(structuredClone(image),{...options,style:'natural'}).data
  const i=5078*4
  assert.ok(Math.abs(result[i]-result[i+2]-66)<5)
  assert.ok(result[i]<255)
  const input={width:100,height:100,data:new Uint8ClampedArray(40000)}
  for(let j=0;j<input.data.length;j+=4)input.data.set([128,128,128,255],j)
  const plan=diagnose(input)
  assert.ok(enhance(input,{plan,power:75,style:'natural'}).data[0]>=138)
})
test('face dial lifts the detected region only',()=>{
  const {data,plan}=run(()=>128)
  plan.faces=[{x:.5,y:.5,w:.3,h:.3,lift:0}]
  enhance({data,width:100,height:100},{plan,style:'true',power:75,tune:{face:50}})
  assert.ok(data[5050*4]>140)
  assert.equal(data[0],128)
})
test('mesh separates catchlights, opt-in spot correction and background light',()=>{
  const {data,plan}=run(()=>165)
  const layer=alpha=>({w:1,h:1,alpha:[alpha]})
  plan.faces=[{x:.5,y:.5,w:.45,h:.45,mapped:true,lift:0,red:0,blue:0}]
  plan.zones={eyes:layer(0),skin:layer(255),spots:layer(255)}
  plan.mask=layer(0)
  const render=tune=>enhance({width:100,height:100,data:data.slice()},{plan,style:'true',power:75,tune}).data
  const center=5050*4
  assert.equal(render({})[center],165)
  assert.ok(render({spot:true})[center]<165)
  assert.ok(render({bg:-45})[0]<165)
  assert.equal(render({bg:-45})[center],165)
  plan.zones.eyes=layer(255)
  plan.zones.skin=layer(0)
  assert.equal(render({spot:true})[center],165)
  assert.ok(render({eyes:50})[center]>165)
})
test('seven color profiles retain both face tones and separate the background',()=>{
  const {image,options}=portrait()
  const colors=new Set()
  for(const style of ['baby','air','studio','sun','doc','cinema','woods']){
    const edited=enhance(structuredClone(image),{...options,style}).data
    colors.add(edited.slice(48*4,48*4+3).join(','))
    for(const i of [5022*4,5078*4]){
      for(const c of [1,2]){
        const change=edited[i]-edited[i+c]-image.data[i]+image.data[i+c]
        assert.ok(Math.abs(change)<=3,style+' face chroma '+change)
      }
    }
  }
  assert.equal(colors.size,7)
})
test('scene composite preserves the subject at zero retouch, matches tiled export',()=>{
  const {image,options}=portrait()
  const layer=values=>({w:3,h:1,alpha:Uint8Array.from(values)})
  const scene={matte:layer([0,255,0]),shadow:layer([0,0,0]),edge:0,light:0,side:1,flip:false,
    plate:{width:1,height:2,data:new Uint8ClampedArray([30,90,120,255,50,160,210,255])}}
  const opts={...options,power:0,scene}
  const result=enhance(structuredClone(image),opts)
  assert.deepEqual(result.data.slice(200,204),image.data.slice(200,204))
  assert.notEqual(result.data[0],image.data[0])
  const strip={width:100,height:20,data:image.data.slice(400*40,400*60)}
  enhance(strip,{...opts,originY:40,fullHeight:100})
  assert.deepEqual(strip.data,result.data.slice(400*40,400*60))
})

test('native edge pass preserves solid foreground and matches strip boundaries with lighting',()=>{
 const {image,options}=portrait()
 const alpha=Uint8Array.from({length:2500},(_,i)=>i%50<Math.floor(i/50)?0:255)
 const matte={w:50,h:50,alpha,hd:true}
 const scene={matte,shadow:matte,edge:0,light:0,side:-1,flip:false,fitted:true,
  lighting:{strength:15,exposure:4,warmth:3,flat:false},
  plate:{width:1,height:1,data:Uint8ClampedArray.of(140,130,120,255)}}
 const opts={...options,power:0,scene}
 const full=enhance(structuredClone(image),opts)
 const strip={width:100,height:22,data:image.data.slice(400*39,400*61)}
 enhance(strip,{...opts,originY:39,fullHeight:100})
 assert.deepEqual(strip.data.slice(400,-400),full.data.slice(400*40,400*60))
 assert.deepEqual(full.data.slice(396,400),image.data.slice(396,400))
 assert.equal(full.data[99*400+2],114)
})
