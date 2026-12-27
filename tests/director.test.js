const test=require('node:test')
const assert=require('node:assert/strict')
const {describeFrame,poseHint,artPrompt}=require('../director')
function sample(top,bottom,close=false){
  const data=new Uint8ClampedArray(100*100*4),alpha=new Uint8Array(100*100)
  for(let i=0;i<10000;i++){
    const person=i%100>30
    if(person)alpha[i]=255
    data.set([...(person?(i<7200?top:bottom):[20,50,235]),255],4*i)
  }
  return describeFrame({width:100,height:100,data},{w:100,h:100,alpha},[{w:close?.6:.26,h:.28,x:.6,y:.27}])
}
test('red and yellow outfit ignores the blue background',()=>{
 const p=sample([196,36,10],[254,210,105])
 assert.equal(p.idea,'comic')
 assert.equal(p.side,'left')
})
test('tight denim portrait leaves room for a star on the left',()=>{
 const p=sample([18,18,18],[30,72,135],true)
 assert.equal(p.idea,'twinkle')
 assert.match(artPrompt(p,p.idea,'星星'),/left outer margin/)
})
test('a visible raised wrist moves the decoration to the opposite side',()=>{
 const p=sample([70,110,50],[60,90,45])
 const points=[]
 points[11]=points[12]={y:.54,visibility:.98}
 points[15]={x:.18,y:.26,visibility:.93}
 poseHint(points,p)
 assert.equal(p.side,'right')
 assert.equal(p.pose,'抬手')
})
