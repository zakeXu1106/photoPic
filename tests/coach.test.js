const {test}=require('node:test')
const assert=require('node:assert/strict')
const {evaluateFrame}=require('../coach')
const single=(x=.5,y=.26,width=.34,angle=90)=>evaluateFrame(6,[[50,26,20,23]],[{xCenter:x,yCenter:y,width}],null,angle)
test('aim the camera toward the subject, check relative size',()=>{
  assert.match(single(.8).text,/向右/)
  assert.match(single(.1).text,/向左/)
  assert.match(single(.5,.6).text,/向下/)
  assert.match(single(.5,.1).text,/向上/)
  assert.match(single(.5,.26,.6).text,/退后/)
  assert.match(single(.5,.26,.1).text,/拉近/)
})
test('missing or incorrect pitch never signals ready',()=>{
  assert.equal(single().aligned,true)
  for(const angle of [null,10,135])assert.equal(single(.5,.26,.34,angle).aligned,false)
})
test('no false ready when missing landmarks, detail framing or incomplete group',()=>{
  for(const i of [0,1,4,7,10])assert.equal(evaluateFrame(i,[[50,50,20,20]],[],null,30).aligned,false)
})
