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

test('preserve a neutral trouser fold inside strong foreground but not a gap at the outer edge',()=>{
 const {image,base,model}=scene()
 base.raw=base.alpha.slice()
 for(let y=75;y<95;y++)for(let x=49;x<90;x++){
   const i=y*160+x
   image.data.set([218,219,221,255],4*i)
   model.alpha[i]=0
 }
 const m=refineMatte(image,base,model,[])
 assert.equal(m.alpha[84*160+73],255)
 assert.ok(m.alpha[84*160+49]<120)
})

test('cut the connected floor between feet, retain matching fabric',()=>{
 const {image,base,model}=scene()
 for(let i=0;i<base.alpha.length;i++){
   image.data.set([243,191,13,255],4*i)
   if(i%160>=72&&i%160<=88&&i>=160*92)base.alpha[i]=80
 }
 base.raw=base.alpha.slice()
 const m=refineMatte(image,base,model,[])
 assert.equal(m.alpha[105*160+80],0)
 assert.equal(m.alpha[78*160+80],255)
})

const detail=vm.runInNewContext(fs.readFileSync(require.resolve('../matting.js'),'utf8')+'\n;({toeSpill,cleanSlivers,refineFlyaways,separateFabric})')
test('remove isolated floor slivers, preserve connected toes',()=>{
 const {image,base:{alpha}}=scene()
 alpha.fill(255,160*112+8,160*112+25)
 detail.cleanSlivers(image,alpha)
 assert.equal(alpha[160*112+10],0)
 assert.equal(alpha[160*112+50],255)
})
test('yellow fringe needs skin inside and a saturated background outside',()=>{
 const {image,base:{alpha}}=scene()
 const i=160*95+49
 for(let j=0;j<alpha.length;j++)if(alpha[j])image.data.set([222,222,222,255],4*j)
 image.data.set([216,155,23,255],4*i)
 detail.toeSpill(image,alpha)
 assert.equal(alpha[i],255)
 image.data.set([165,110,85,255],4*(i+3))
 detail.toeSpill(image,alpha)
 assert.ok(alpha[i]<40)
 assert.equal(alpha[i+3],255)
})
test('pale fabric without a contact shadow is not trimmed',()=>{
 const {image,base:{alpha}}=scene()
 image.data.fill(225)
 const prev=alpha.slice()
 detail.separateFabric(image,alpha)
 assert.deepEqual(alpha,prev)
})
test('a sustained seam separates pale bedding from the cuff',()=>{
 const {image,base:{alpha}}=scene()
 image.data.fill(222)
 for(let y=80;y<100;y++)image.data.fill(90,4*(160*y+54),4*(160*y+55))
 detail.separateFabric(image,alpha)
 assert.equal(alpha[160*90+50],0)
 assert.equal(alpha[160*90+56],255)
})
test('restore a strand leading into hair but reject isolated specks',()=>{
 const {image,base}=scene()
 image.data.fill(220)
 for(let y=19;y<26;y++)image.data.fill(75,4*(160*y+80),4*(160*y+81))
 image.data.fill(75,4*(160*20+70),4*(160*20+71))
 detail.refineFlyaways(image,base.alpha,[{x:.5,y:.5,w:.4,h:.4}],base)
 assert.ok(base.alpha[160*21+80]>90)
 assert.equal(base.alpha[160*20+70],0)
})
test('trim bright bedding below a cuff at the frame edge only next to a gap',()=>{
 const {image,base:{alpha}}=scene()
 image.data.fill(220)
 for(const x of [50,80]){
   const i=115*160+x
   image.data.fill(130,4*i,4*i+4)
 }
 detail.separateFabric(image,alpha)
 assert.equal(alpha[119*160+50],0)
 assert.equal(alpha[114*160+50],255)
 assert.equal(alpha[119*160+80],255)
})
test('a short warm highlight gap survives, a green gap stays transparent',()=>{
 const {image,base}=scene()
 image.data.fill(80)
 for(const x of [60,80]){
   for(let y=16;y<26;y++)image.data.set([205,180,130,255],4*(160*y+x))
   image.data.set(x===60?[105,90,70,255]:[45,90,40,255],4*(160*21+x))
 }
 detail.refineFlyaways(image,base.alpha,[{x:.5,y:.5,w:.5,h:.4}],base)
 assert.ok(base.alpha[160*21+60]>=140)
 assert.equal(base.alpha[160*21+80],0)
})
const curls=vm.runInNewContext(fs.readFileSync(require.resolve('../matting.js'),'utf8')+';cleanCurlSpill')
test('remove yellow in curls only with an exposed matching background',()=>{
 const {image,base:{alpha}}=scene(),i=160*30+51
 const faces=[{x:.5,y:.5,w:.4,h:.4}]
 image.data.set([245,190,10,255],4*i)
 image.data.set([40,32,15,255],4*(i+1))
 curls(image,alpha,faces)
 assert.equal(alpha[i],255)
 image.data.set([245,190,10,255],4*(i-4))
 curls(image,alpha,faces)
 assert.equal(alpha[i],0)
 assert.equal(alpha[i+1],255)
})
