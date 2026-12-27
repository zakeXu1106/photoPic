const test=require('node:test')
const assert=require('node:assert/strict')
const {findClutter,repair}=require('../cleanup')
function scene(){
  const w=512,h=512, data=new Uint8ClampedArray(w*h*4).fill(255)
  const mask={w,h,alpha:new Uint8Array(w*h)}
  const faces=[{x:.5,y:.5,w:.2,h:.2}]
  function dot(x,y,n=10){
    for(let j=y;j<y+n;j++)for(let i=x;i<x+n;i++)data[4*(j*w+i)]=20
  }
  const image={width:w,height:h,data}
  return {image,mask,faces,dot,find:()=>findClutter(image,faces,mask)}
}
test('only isolated, compact defects with full background protection qualify',()=>{
  const s=scene()
  s.dot(65,80)
  s.dot(250,245) // detected face, even if matte misses it
  s.dot(400,400)
  s.mask.alpha[400*512+390]=100 // uncertain edge
  s.dot(1,380) // cut by frame
  s.dot(395,90,36) // large object
  assert.equal(s.find().length,1)
  assert.deepEqual(findClutter(s.image,[],s.mask),[])
  assert.deepEqual(findClutter(s.image,s.faces,null),[])
  s.dot(78,80,2) // non-uniform surroundings
  assert.equal(s.find().length,0)
})
test('reject repeated decorations',()=>{
  const s=scene()
  for(let x=30;x<500;x+=40)s.dot(x,45)
  assert.equal(s.find().length,0)
})
test('repair is selective and agrees across crop and tile origins',()=>{
  const s=scene()
  s.dot(80,250);s.dot(390,330)
  const patches=s.find()
  assert.equal(patches.length,2)
  const original=structuredClone(s.image)
  repair(s.image,[],0,0,512,512)
  assert.deepEqual(s.image,original)
  repair(s.image,[patches[0]],0,0,512,512)
  assert.equal(s.image.data[(255*512+85)*4],255)
  assert.equal(s.image.data[(332*512+390)*4],20)
  for(const offset of [248,256]){
    const tile={width:30,height:8,data:new Uint8ClampedArray(30*8*4)}
    for(let y=0;y<8;y++){
      const i=((y+offset)*512+70)*4
      tile.data.set(original.data.slice(i,i+120),y*120)
    }
    repair(tile,[patches[0]],70,offset,512,512)
    for(let y=0;y<8;y++){
      const i=((y+offset)*512+70)*4
      assert.deepEqual(tile.data.slice(y*120,y*120+120),s.image.data.slice(i,i+120))
    }
  }
})

test('freehand repair preserves the unselected area inside its bounding box at export scale',()=>{
  const pixels=new Uint8ClampedArray(3*3*4)
  for(const i of [1,3,4,5,7])pixels.set([180,140,100,255],i*4)
  const patch={manual:true,l:1,t:1,r:4,b:4,w:5,h:5,pixels}
  const data=new Uint8ClampedArray(10*10*4).fill(55)
  repair({data,width:10,height:10},[patch],0,0,10,10)
  assert.equal(data[4*(2*10+2)],55)
  assert.equal(data[4*(4*10+4)],180)
  assert.equal(data[4*(4*10+4)+3],55)
  const tile={width:6,height:3,data:new Uint8ClampedArray(6*3*4).fill(55)}
  repair(tile,[patch],2,4,10,10)
  for(let y=0;y<3;y++){
    const start=4*((4+y)*10+2)
    assert.deepEqual(tile.data.slice(y*24,(y+1)*24),data.slice(start,start+24))
  }
})
