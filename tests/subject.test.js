const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const recover=vm.runInNewContext(fs.readFileSync(require.resolve('../portrait.js'),'utf8')+'\nrecoverSubject')
test('recover skin touching a chin even when both hand detections fail',()=>{
  const data=new Uint8Array(40000),alpha=new Uint8Array(10000)
  for(let i=0;i<10000;i++){
    const y=Math.floor(i/100),x=i%100
    const subject=x>=30&&x<70&&y>=20&&y<80
    data.set(subject?[216,172,155,255]:[135,190,225,255],4*i)
    if(subject&&(y<54||y>68))alpha[i]=255
  }
  const mask=recover({data,width:100,height:100},{w:100,h:100,alpha},[],[{x:.5,y:.4,w:.45,h:.4}])
  assert.equal(mask.alpha[6050],255)
  assert.equal(alpha[6050],0)
  assert.equal(mask.alpha[6029],0)
  assert.equal(mask.bg[6029],1)
})
test('connected white brim survives while isolated dots and a white wall stay out',()=>{
 const w=160,h=180,data=new Uint8Array(w*h*4),alpha=new Uint8Array(w*h)
 const run=()=>recover({data,width:w,height:h},{w,h,alpha},[],[{x:.5,y:.5,w:50/w,h:50/h}])
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x
   const white=(x>=60&&x<65&&y>=32&&y<40)||(y>=40&&y<70&&x>=55&&x<=105)||(y>=63&&y<=73&&x>=26&&x<125)||(y>=65&&y<72&&x>=12&&x<21)
   data.set(white?[236,228,223,255]:[213,158,38,255],4*i)
   if(x>=60&&x<100&&y>46&&y<110)alpha[i]=255
 }
 const m=run()
 assert.equal(m.alpha[68*w+28],255)
 assert.equal(m.alpha[68*w+122],255)
 assert.equal(m.alpha[68*w+17],0)
 assert.equal(m.alpha[35*w+62],0)
 data.fill(235)
 assert.equal(run().alpha[68*w+28],0)
})
test('repair a gap between two detected joints without filling neighbouring fingers',()=>{
 const src=fs.readFileSync(require.resolve('../themes.js'),'utf8')
 const points=Array.from({length:21},()=>({x:.5,y:.5}))
 points[0]={x:.5,y:.8}
 points[8]={x:.5,y:.1}
 const strokes=[]
 const ctx={save(){},restore(){},beginPath(){this.line=[]},lineTo(x,y){this.line.push(y)},stroke(){strokes.push(this.line)}}
 const retain=vm.runInNewContext(src.slice(src.indexOf('function retainHand'),src.indexOf('function subjectLayers'))+';retainHand',
  {sampleLayer:(m,x,y)=>Math.abs(y-.3)<.01?0:255})
 retain(ctx,points,{w:100,h:100,hd:true})
 assert.equal(strokes.length,1)
 assert.equal(strokes[0].at(-1),10)
})
