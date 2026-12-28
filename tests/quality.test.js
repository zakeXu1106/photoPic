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
