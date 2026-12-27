'use strict'
// Learn a repeated light-on-colour dot radius from isolated background
// components. A single pale button or a plain wall cannot enable removal.
function removePrint({width:w,height:h,data:d},alpha,faces){
  const n=w*h,white=new Uint8Array(n),seen=new Uint8Array(n)
  const queue=new Int32Array(n),dots=[]
  for(let i=0;i<n;i++){
    const r=d[4*i],g=d[4*i+1],b=d[4*i+2]
    white[i]=Math.min(r,g,b)>128&&Math.max(r,g,b)-Math.min(r,g,b)<41
  }
  for(let i=0;i<n;i++){
    if(!white[i]||seen[i])continue
    let x0=w,x1=0,y0=h,y1=0,tail=1,fg=0
    queue[0]=i;seen[i]=1
    for(let k=0;k<tail;k++){
      const j=queue[k],x=j%w,y=Math.floor(j/w)
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
      if(alpha[j]>90)fg++
      for(const t of [j-1,j+1,j-w,j+w]){
        if(!white[t]||seen[t]||Math.abs(t%w-x)>1)continue
        seen[t]=1;queue[tail++]=t
      }
    }
    const a=x1-x0+1,b=y1-y0+1
    if(!x0||!y0||x1===w-1||y1===h-1||fg>tail*.1||a<8||a>w*.1||Math.abs(a-b)>a*.24||tail<a*b*.64||tail>a*b*.91)continue
    dots.push((a+b)/4)
  }
  if(dots.length<3)return 0
  const r=dots.sort((a,b)=>a-b)[dots.length>>1]
  if(dots.filter(v=>Math.abs(v-r)<r*.2).length<3)return 0
  const rays=Array.from({length:24},(_,k)=>[Math.cos(k*Math.PI/12),Math.sin(k*Math.PI/12)])
  // Require a recurring saturated backdrop around candidates. Neutral
  // knits can have round motifs and must not trigger dot removal.
  const palette=new Map()
  for(let i=0;i<n;i+=4){
    if(alpha[i]>20)continue
    const k=4*i,red=d[k],green=d[k+1],blue=d[k+2]
    const range=Math.max(red,green,blue)-Math.min(red,green,blue)
    if(range<55)continue
    const key=Math.round(Math.atan2(green-blue,red-blue)*10)
    palette.set(key,(palette.get(key)||0)+1)
  }
  const [hue,count]=Array.from(palette).sort((a,b)=>b[1]-a[1])[0]||[]
  if(!count||count<n*.003)return 0
  const cloth=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const k=4*i,red=d[k],green=d[k+1],blue=d[k+2]
    if(Math.max(red,green,blue)-Math.min(red,green,blue)>52&&Math.abs(Math.atan2(green-blue,red-blue)*10-hue)<(red<160?2.1:1.45))cloth[i]=1
  }
  const hits=[],step=Math.max(1,Math.floor(r*.14)),margin=Math.ceil(r*1.7)
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
    if(!white[y*w+x]||alpha[y*w+x]<20)continue
    if(faces.some(f=>Math.hypot((x/w-f.x)/f.w,(y/h-f.y)/f.h)<.61))continue
    let inside=0,arc=0,outer=0
    for(const [u,v] of rays){
      const at=s=>{
        const px=Math.round(x+u*r*s),py=Math.round(y+v*r*s)
        return px<0||px>=w||py<0||py>=h?-1:py*w+px
      }
      if(white[at(.76)])inside++
      if(white[at(.85)]&&cloth[at(1.24)])arc++
      if(cloth[at(1.6)])outer++
    }
    if((inside>=22&&arc>=11&&outer>=11&&arc*3+inside+outer>=75)||(inside>=18&&arc>=14&&outer>=13))hits.push({x,y,score:arc*3+inside+outer})
  }
  const chosen=[]
  for(const c of hits.sort((a,b)=>b.score-a.score)){
    if(chosen.some(p=>Math.hypot(p.x-c.x,p.y-c.y)<r*1.6))continue
    chosen.push(c)
    for(let v=-margin;v<=margin;v++)for(let u=-margin;u<=margin;u++){
      const i=(c.y+v)*w+c.x+u
      if(c.x+u>=0&&c.x+u<w&&Math.hypot(u,v)<r*1.03)alpha[i]=0
    }
  }
  // Follow a continuous path from outside the silhouette. This excludes
  // enclosed garment panels even if their hue matches the bedding.
  if(chosen.length){
    let end=0
    for(let i=0;i<n;i++)if(cloth[i]&&alpha[i]<20){queue[end++]=i;cloth[i]=2}
    for(let k=0;k<end;k++){
      const i=queue[k]
      for(const j of [i-1,i+1,i-w,i+w]){
        if(cloth[j]!==1||Math.abs(j%w-i%w)>1)continue
        if(alpha[j]>200){
          const k=4*j
          if(Math.abs(d[4*i+1]-d[k+1])>20||Math.abs(d[4*i]-d[k])>27)continue
          if(d[k]>195||Math.abs(Math.atan2(d[k+1]-d[k+2],d[k]-d[k+2])*10-hue)>(d[k]<160?2.1:1))continue
        }
        if(faces.some(f=>Math.hypot((j%w/w-f.x)/f.w,(Math.floor(j/w)/h-f.y)/f.h)<.61))continue
        cloth[j]=2;queue[end++]=j;alpha[j]=0
      }
    }
  }
  return chosen.length
}
// Resample only the uncertain contour with colour-guided neighbourhoods.
// Strong disagreement over the entire person rejects the second model.
function refineMatte(image,base,model,faces){
  // Distance from the original silhouette. A disconnected prediction in
  // a blanket must not become part of the child's clothing.
  const distance=new Uint8Array(base.alpha.length)
  const pitch=base.w
  for(let i=0;i<distance.length;i++){
    distance[i]=(base.raw||base.alpha)[i]>115?0:Math.min(254,i%pitch?distance[i-1]+1:255,i>=pitch?distance[i-pitch]+1:255)
  }
  for(let i=distance.length-1;i>=0;i--)
    distance[i]=Math.min(distance[i],(i+1)%pitch?distance[i+1]+1:255,i+pitch<distance.length?distance[i+pitch]+1:255)
  let surplus=0
  for(let i=0;i<model.alpha.length;i++){
    const x=Math.floor((i%model.w)*base.w/model.w)
    const y=Math.floor(Math.floor(i/model.w)*base.h/model.h)
    if(model.alpha[i]>195&&distance[y*pitch+x]>4)surplus++
  }
  const conservative=surplus>model.alpha.length*.055
  const reach=Math.max(3,Math.min(base.w,base.h)*(conservative ? .009 : .065))
  const {width:w,height:h,data:d}=image,n=w*h,alpha=new Uint8Array(n)
  let common=0,union=0,repaired=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    const index=Math.floor(y*base.h/h)*base.w+Math.floor(x*base.w/w),a=base.alpha[index]
    const b=model.alpha[Math.floor(y*model.h/h)*model.w+Math.floor(x*model.w/w)]
    if(a>128||b>128)union++
    if(a>128&&b>128)common++
    if(Math.abs(a-b)>160)repaired++
    const confidence=Math.max(0,Math.min(1,2-distance[index]/reach))
    if(conservative&&distance[index]===0&&b<45&&base.raw?.[index]>225){
      alpha[i]=base.raw[index];continue
    }
    alpha[i]=Math.round(confidence*(b>218?255:b<28?0:.85*b+.15*a))
  }
  if(union<n*.02||common<union*.52||faces.some(f=>alpha[Math.floor(f.y*h)*w+Math.floor(f.x*w)]<160))return null
  const prior=alpha.slice()
  let removed=removePrint(image,alpha,faces)
  if(removed){
    let loss=0
    for(let i=0;i<n;i++)if(prior[i]>128&&alpha[i]<60)loss++
    // Reject an implausibly large subtraction or a disconnected face.
    if(loss>common*.08||faces.some(f=>alpha[Math.floor(f.y*h)*w+Math.floor(f.x*w)]<160)){
      alpha.set(prior)
      removed=0
    }
  }
  const out=alpha.slice()
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
    const i=y*w+x,a=alpha[i]
    if((a===0||a===255)&&alpha[i-3]===a&&alpha[i+3]===a&&alpha[i-w*3]===a&&alpha[i+w*3]===a)continue
    let sum=0,total=0
    for(let v=-3;v<=3;v++)for(let u=-3;u<=3;u++){
      const j=i+u+v*w
      const diff=Math.abs(d[4*j]-d[4*i])+Math.abs(d[4*j+1]-d[4*i+1])+Math.abs(d[4*j+2]-d[4*i+2])
      const weight=1/(1+diff*diff/500+(u*u+v*v)/8)
      sum+=alpha[j]*weight;total+=weight
    }
    out[i]=Math.round(sum/total)
  }
  return {w,h,alpha:out,hd:true,removed,disagreement:repaired/n}
}

// Calls are serialized by portraitEngine. Release WASM memory after idle.
let matteWorker,matteIdle
function stopMatting(){
  matteWorker?.terminate()
  matteWorker=null
}
function detailMask(source,base,faces){
  return new Promise(resolve=>{
    clearTimeout(matteIdle)
    const timer=setTimeout(fail,18000)
    function fail(){clearTimeout(timer);stopMatting();resolve(null)}
    try{
      matteWorker??=new Worker('matte-worker.js')
      matteWorker.onerror=fail
      matteWorker.onmessage=({data})=>{
        if(data?.error)return fail()
        clearTimeout(timer)
        matteIdle=setTimeout(stopMatting,45000)
        resolve(data)
      }
      const low=navigator.deviceMemory&&navigator.deviceMemory<=2
      const canvas=bitmap(source,low?896:1280)
      const detail=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)
      const scale=Math.min((low?512:768)/Math.max(canvas.width,canvas.height),512/Math.min(canvas.width,canvas.height))
      const size=x=>Math.max(32,Math.round(x*scale/32)*32)
      const ctx=setCanvas(size(canvas.width),size(canvas.height))
      ctx.drawImage(canvas,0,0,ctx.canvas.width,ctx.canvas.height)
      const input=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height)
      matteWorker.postMessage({input,detail,base,faces},[input.data.buffer,detail.data.buffer])
    }catch{fail()}
  })
}
