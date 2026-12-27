const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {studioLayout,recommendedStudio}=vm.runInNewContext(
  fs.readFileSync(require.resolve('../pro.js'),'utf8').split('const professionalImages=')[0]+'\n;({studioLayout,recommendedStudio})',
  {sampleLayer:(mask,x,y)=>x<.5?255:0})
test('studio picks a clear side and supports framing override',()=>{
 const plan={profile:{feet:true,side:'left'},mask:{}}
 assert.equal(studioLayout(plan,{}).mode,'full')
 assert.equal(studioLayout(plan,{}).right,true)
 plan.profile.feet=false
 assert.equal(studioLayout(plan,{}).mode,'half')
 plan.profile.close=true
 assert.equal(studioLayout(plan,{}).mode,'close')
 assert.equal(studioLayout(plan,{framing:'half'}).mode,'half')
 assert.equal(recommendedStudio({idea:'comic'}),0)
 assert.equal(recommendedStudio({idea:'twinkle'}),2)
})
