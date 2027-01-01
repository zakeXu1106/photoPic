const test=require('node:test')
const assert=require('node:assert/strict')
const {inspectPortrait,reviewMatte}=require('../quality')
function scene(){
  const w=100,h=100,alpha=new Uint8Array(w*h)
  const data=new Uint8Array(w*h*4).fill(220)
  for(let y=20;y<85;y++)alpha.fill(255,y*w+30,y*w+70)
  const raw={w,h,alpha:alpha.slice()},mask={w,h,alpha}
  const check=(hands=[])=>inspectPortrait({data},raw,mask,[{x:.5,y:.35,w:.3,h:.3}],hands)
  return {raw,mask,check,alpha}
}
test('remove isolated pale bedding at the bottom and left but spare a detected hand',()=>{
 const {alpha,check}=scene()
 for(const pos of [501,9005,5080])for(let i=pos;i<pos+600;i+=100)alpha.fill(255,i,i+6)
 const result=check([[{x:.82,y:.52}]])
 assert.equal(result.removed,72)
 assert.equal(alpha[5082],255)
 assert.equal(alpha[3535],255)
})
test('hold connected pale shoulder spill until the marked area is cleared',()=>{
 const {mask,check,alpha,raw}=scene()
 for(let i=4070;i<6070;i+=100)alpha.fill(255,i,i+18)
 const audit=check()
 assert.match(reviewMatte(audit,mask),/肩/)
 assert.equal(reviewMatte(audit,raw),'')
})
test('a supported pale brim is not rejected',()=>{
 const {mask,check}=scene()
 assert.equal(reviewMatte(check(),mask),'')
})
test('skip verified brim fabric even if the original segmentation missed it',()=>{
 const {mask,raw,alpha}=scene(),brim=new Uint8Array(10000)
 for(let i=2070;i<4070;i+=100){
   alpha.fill(255,i,i+16)
   brim.fill(1,i,i+16)
 }
 const audit=inspectPortrait({data:new Uint8Array(40000).fill(220)},raw,mask,[{x:.5,y:.35,w:.3,h:.3}],[],brim)
 assert.equal(reviewMatte(audit,mask),'')
})
test('restore enclosed warm fabric and wrist gaps but leave an open arm gap and lace alone',()=>{
 const {alpha,check}=scene()
 for(let y=0;y<6;y++){
   alpha.fill(0,6051+y*100,6060+y*100)
   alpha.fill(0,7030+y*100,7040+y*100)
   alpha.fill(0,2551+y*100,2560+y*100)
 }
 assert.equal(check().restored,54)
 assert.equal(alpha[6254],255)
 assert.equal(alpha[7234],0)
 assert.equal(alpha[2754],0)
})
test('hold large internal holes until filled without overwriting finger gaps',()=>{
 const {alpha,mask,check,raw}=scene()
 for(let y=0;y<15;y++)alpha.fill(0,5040+y*100,5055+y*100)
 const audit=check()
 assert.match(reviewMatte(audit,mask),/缺口/)
 assert.equal(reviewMatte(audit,raw),'')
 const hand=Array.from({length:21},()=>({x:.45,y:.56}))
 assert.equal(reviewMatte(check([hand]),mask),'')
})
test('family audit recovers missing shoulder but protects gaps near fingertips',()=>{
 const {alpha,mask,raw}=scene()
 mask.hd=true
 alpha[6040]=alpha[6060]=0
 const hands=[Array(9).fill({x:.60,y:.60})]
 inspectPortrait({data:new Uint8Array(40000).fill(220)},raw,mask,
   [{x:.45,y:.35,w:.21,h:.21},{x:.6,y:.4,w:.18,h:.18}],hands)
 assert.equal(alpha[6040],255)
 assert.equal(alpha[6060],0)
})
test('bottom cuff recovery needs anchors and continuous person evidence',()=>{
 const {alpha,mask,raw}=scene()
 mask.hd=true
 alpha.fill(255,9930,9970)
 raw.alpha.fill(115,9930,9970)
 raw.alpha[9960]=0
 alpha[9940]=alpha[9960]=0
 inspectPortrait({data:new Uint8Array(40000).fill(210)},raw,mask,[{x:.5,y:.35,w:.4,h:.4}],[])
 assert.equal(alpha[9940],255)
 assert.equal(alpha[9960],0)
})
test('close portrait: repair shared segmentation failures beside fingers and at the bottom',()=>{
 for(const hd of [false,true]){
  const {alpha,raw,mask}=scene()
  mask.hd=hd
  for(let y=45;y<100;y++)alpha.fill(255,y*100+3,y*100+97)
  for(let y=60;y<73;y++)alpha.fill(0,y*100+60,y*100+80)
  for(let y=93;y<100;y++)alpha.fill(0,y*100+24,y*100+32)
  for(let y=70;y<76;y++)alpha.fill(0,y*100,y*100+18)
  raw.alpha.set(alpha)
  const hand=Array(9).fill({x:.61,y:.65})
  inspectPortrait({data:new Uint8Array(40000).fill(210)},raw,mask,[{x:.5,y:.3,w:.42,h:.35}],[hand])
  assert.equal(alpha[6576],255)
  assert.equal(alpha[6561],0)
  assert.equal(alpha[9928],255)
  assert.equal(alpha[7212],0)
 }
})
test('close-up: recover clipped temples and cropped sleeves, stop at actual backdrop',()=>{
 const w=200,h=200,alpha=new Uint8Array(w*h),data=new Uint8Array(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x
   const fg=y<110?x>=45&&x<155:y<165
   data.set(fg?[184,123,98,255]:[54,89,126,255],4*i)
   if(y<110?x>=50&&x<150:x>=4&&x<196)alpha[i]=255
 }
 const raw={w,h,alpha:alpha.slice()}
 inspectPortrait({data},raw,{w,h,alpha},[{x:.5,y:.4,w:.5,h:.4}],[])
 for(const x of [45,49,150,154])assert.ok(alpha[60*w+x]>=180)
 for(const x of [44,155])assert.equal(alpha[60*w+x],0)
 for(const x of [0,199]){
   assert.equal(alpha[140*w+x],255)
   assert.equal(alpha[180*w+x],0)
 }
})
test('bridge short temple and sleeve dropouts but respect a contrasting background',()=>{
 const w=500,h=600,alpha=new Uint8Array(w*h),data=new Uint8Array(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const left=y<340?100:0
   const hole=(y>=85&&y<90||y>=410&&y<418||y>=500&&y<506)&&x<left+10
   const i=y*w+x
   data.set(x<left||y>=500&&y<506&&x<10?[81,91,149,255]:[182,130,115,255],4*i)
   if(!hole&&x>=left&&x<400)alpha[i]=255
   if(hole)data[4*i]+=20
 }
 const raw={w,h,alpha:alpha.slice()}
 inspectPortrait({data},raw,{w,h,alpha},[{x:.5,y:.35,w:.6,h:.45}],[])
 assert.equal(alpha[86*w+103],255)
 assert.equal(alpha[86*w+99],0)
 assert.equal(alpha[415*w],255)
 assert.equal(alpha[503*w],0)
})
