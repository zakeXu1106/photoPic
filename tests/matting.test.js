const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {refineMatte,removePrint}=vm.runInNewContext(fs.readFileSync(require.resolve('../matting.js'),'utf8')+'\n;({refineMatte,removePrint})')
function scene(){
 const w=160,h=120,n=w*h
 const data=new Uint8Array(n*4),alpha=new Uint8Array(n)
 for(let i=0;i<n;i++){
   const x=i%w,y=Math.floor(i/w)
   const child=x>48&&x<110&&y>25
   data.set(child?[240,220,182,255]:[185,114,8,255],i*4)
   alpha[i]=child?255:0
 }
 return {image:{width:w,height:h,data},base:{w,h,alpha},model:{w,h,alpha:alpha.slice()}}
}
test('reject inconsistent person and lost face',()=>{
 const {image,base,model}=scene()
 model.alpha[60*160+80]=0
 assert.equal(refineMatte(image,base,model,[{x:.5,y:.5}]),null)
 model.alpha.fill(0)
 assert.equal(refineMatte(image,base,model,[]),null)
})
test('recover small cream sleeve gap without face landmarks and reject remote background',()=>{
 const {image,base,model}=scene()
 for(let y=60;y<70;y++)base.alpha.fill(0,y*160+49,y*160+53)
 model.alpha[40*160+7]=255
 const m=refineMatte(image,base,model,[])
 assert.equal(m.alpha[65*160+51],255)
 assert.equal(m.alpha[40*160+7],0)
})
test('repeated light dots are removed without dropping a yellow strap',()=>{
 const {image,base:{alpha}}=scene()
 for(const [cx,cy] of [[14,15],[140,15],[18,86],[114,56]]){
   for(let i=0;i<alpha.length;i++)if(Math.hypot(i%160-cx,Math.floor(i/160)-cy)<6){
     image.data.set([222,218,218,255],4*i)
     if(cx===114)alpha[i]=255
   }
 }
 for(let y=30;y<120;y++)image.data.set([245,202,57,255],4*(160*y+109))
 assert.ok(removePrint(image,alpha,[])>=1)
 assert.equal(alpha[56*160+114],0)
 assert.equal(alpha[86*160+109],255)
})
