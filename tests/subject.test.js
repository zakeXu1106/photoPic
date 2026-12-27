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
