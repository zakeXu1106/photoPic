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
// Match a saturated floor against the visible bottom edge. Stop at the
// first confident subject pixel, even when the outfit has the same hue.
function clearFloor(image,base,alpha){
  const {width:w,height:h,data}=image
  if(!base.raw||w<32||h<32)return
  const raw=(x,y)=>base.raw[Math.floor(y*base.h/h)*base.w+Math.floor(x*base.w/w)]
  const hue=i=>{
    const a=data[4*i]-data[4*i+2],b=data[4*i+1]-data[4*i+2]
    if(Math.max(a,b,0)-Math.min(a,b,0)<86)return -1
    return Math.round((Math.atan2(b,a)+Math.PI)*32)
  }
  const bins=new Uint32Array(204)
  for(let x=0;x<w;x++)if(raw(x,h-1)<70){
    const k=hue(w*(h-1)+x)
    if(k>=0)bins[k]++
  }
  const peak=Math.max(...bins)
  if(peak<w*.16)return
  const center=bins.indexOf(peak)
  const top=Math.floor(h*.63),seen=new Uint8Array((h-top)*w),q=new Int32Array(seen.length)
  let count=0
  function add(x,y){
    if(x<0||x>=w||y<top||y>=h)return
    const j=(y-top)*w+x
    if(seen[j])return
    seen[j]=1
    const i=y*w+x
    if(raw(x,y)>190||Math.abs(hue(i)-center)>5)return
    q[count++]=i
  }
  for(let x=0;x<w;x++)add(x,h-1)
  for(let j=0;j<count;j++){
    const i=q[j],x=i%w,y=Math.floor(i/w)
    add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1)
  }
  for(let j=0;j<count;j++)alpha[q[j]]=0
}
// A bright rim against foliage or bedding may bring a thin band of old
// colour with it. Re-estimate coverage using opposite sides of that edge.
// Work on a copy so corrections cannot propagate into solid skin or cloth.
function trimSpill({width:w,height:h,data:d},alpha){
  const src=alpha.slice(),r=Math.max(3,Math.round(Math.min(w,h)*.007))
  const axes=[r,r*w,r*w+r,r*w-r]
  for(let y=r;y<h-r;y++)for(let x=r;x<w-r;x++){
    const i=y*w+x
    if(!src[i])continue
    let best=0
    for(const step of axes){
      const f=src[i+step]>src[i-step]?i+step:i-step
      const b=2*i-f
      if(src[f]<215||src[b]>15)continue
      let fg=0,bg=0
      for(let c=0;c<3;c++){
        const v=d[i*4+c]
        fg+=Math.abs(v-d[f*4+c])
        bg+=Math.abs(v-d[b*4+c])
      }
      if(fg>125&&bg<48&&fg>bg*4)best=Math.max(best,(fg-bg)/(fg+bg))
    }
    if(best)alpha[i]=Math.round(alpha[i]*(1-best))
  }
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
    // A lace brim can extend far beyond the low-resolution face mask.
    // Require both continuous fabric and local support from the detail model.
    if(base.brim?.[index]&&b>155){
      alpha[i]=255;continue
    }
    const raw=base.raw?.[index]
    const k=4*i,r=d[k],g=d[k+1],blue=d[k+2]
    const neutral=Math.max(r,g,blue)-Math.min(r,g,blue)<32
    // White trousers often contain false holes where a fold is mistaken
    // for the bedding. Only fill well inside a confident lower silhouette.
    if(y>h*.55&&neutral&&g>130&&raw>244&&b<210){
      const inset=Math.max(2,Math.round(.02*Math.min(pitch,base.h)))
      if(index%pitch>=inset&&index%pitch<pitch-inset&&
        [index-inset,index+inset,index-pitch*inset,index+pitch*inset].every(j=>base.raw[j]>192)){
        alpha[i]=255;continue
      }
    }
    // Lower-edge leaks: same-colour floor between feet, white duvet below
    // sleeves. Preserve warm skin and confident sleeves independently.
    const floor=y>h*.65&&raw<85&&(neutral&&g>120||r>140&&g>100&&blue<g*.36)
    const radius=floor?Math.min(reach,Math.max(3,.012*pitch)):reach
    const confidence=Math.max(0,Math.min(1,2-distance[index]/radius))
    if(conservative&&distance[index]===0&&b<45&&base.raw?.[index]>225){
      alpha[i]=base.raw[index];continue
    }
    alpha[i]=Math.round(confidence*(b>218?255:b<28?0:.85*b+.15*a))
  }
  if(union<n*.02||common<union*.52||faces.some(f=>alpha[Math.floor(f.y*h)*w+Math.floor(f.x*w)]<160))return null
  if(conservative&&base.brim&&base.brim.includes(1)){
    // Remove dark patterned cloth connected to the outside of a pale
    // bonnet. Stop at the face, skin, or the light fabric itself.
    const seen=new Uint8Array(n),q=new Int32Array(n)
    let end=0
    for(let i=0;i<n;i++)if(alpha[i]<20){seen[i]=1;q[end++]=i}
    for(let j=0;j<end;j++){
      const i=q[j]
      for(const t of [i-w,i+w,i-1,i+1]){
        if(t<0||t>=n||seen[t]||Math.abs(i%w-t%w)>1)continue
        seen[t]=1
        const x=t%w,y=Math.floor(t/w),k=4*t
        const v=base.raw[Math.floor(y*base.h/h)*pitch+Math.floor(x*pitch/w)]
        if(v>225||Math.min(d[k],d[k+1],d[k+2])>103)continue
        if(faces.some(f=>Math.hypot((x/w-f.x)/f.w,(y/h-f.y)/f.h)<.63))continue
        if(d[k]>d[k+1]+12&&d[k+1]>d[k+2])continue
        alpha[t]=0;q[end++]=t
      }
    }
  }
  clearFloor(image,base,alpha)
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
  trimSpill(image,alpha)
  separateFabric(image,alpha)
  toeSpill(image,alpha)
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
  cleanSlivers(image,out)
  refineFlyaways(image,out,faces,base)
  cleanCurlSpill(image,out,faces)
  cleanSlivers(image,out,true)
  return {w,h,alpha:out,hd:true,removed,disagreement:repaired/n}
}

// Calls are serialized by portraitEngine. Release WASM memory after idle.
let matteWorker,matteIdle
function stopMatting(){
  matteWorker?.terminate()
  matteWorker=null
}
async function detailMask(source,base,faces){
  const low=navigator.deviceMemory&&navigator.deviceMemory<=2
  const first=await mattePass(source,base,faces,low)
  return first||await mattePass(source,base,faces,true)
}
function mattePass(source,base,faces,low){
  return new Promise(resolve=>{
    clearTimeout(matteIdle)
    const timer=setTimeout(fail,18000)
    function fail(){clearTimeout(timer);stopMatting();resolve(null)}
    try{
      matteWorker??=new Worker('matte-worker.js?v=studio2')
      matteWorker.onerror=fail
      matteWorker.onmessage=({data})=>{
        if(data?.error)return fail()
        clearTimeout(timer)
        matteIdle=setTimeout(stopMatting,45000)
        resolve(data)
      }
      const canvas=bitmap(source,low?896:1792)
      const detail=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)
      const large=Math.max(canvas.width,canvas.height)>1280
      const scale=Math.min((low?512:large?960:768)/Math.max(canvas.width,canvas.height),(low?384:large?640:512)/Math.min(canvas.width,canvas.height))
      const size=x=>Math.max(32,Math.round(x*scale/32)*32)
      const ctx=setCanvas(size(canvas.width),size(canvas.height))
      ctx.drawImage(canvas,0,0,ctx.canvas.width,ctx.canvas.height)
      const input=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height)
      matteWorker.postMessage({input,detail,base,faces},[input.data.buffer,detail.data.buffer])
    }catch{fail()}
  })
}
// Trace a contact shadow between two bright textiles. Require several
// adjacent scan lines before moving the boundary away from the bedding.
function separateFabric({width:w,height:h,data:d},alpha){
  const range=Math.round(Math.min(w,h)*.055)
  if(range<7||h<=range+5)return
  const pale=i=>Math.abs(d[4*i]-d[4*i+2])<26&&Math.abs(d[4*i]-d[4*i+1])<20
  // Work back from exposed bedding at the frame edge. Only accept
  // a continuous shadow terminating at an existing background gap.
  for(const step of [1,-1]){
    let run=0
    for(let x=step>0?0:w-1;x>=0&&x<w;x+=step){
      const bottom=(h-1)*w+x
      if(alpha[bottom]<80){run=range;continue}
      if(!run)continue
      run--
      let i=bottom
      while(i>bottom-range*w&&pale(i)&&d[i*4+1]>174)i-=w
      if(i===bottom||!pale(i)||d[4*(i-4*w)+1]<145||
        d[4*Math.min(bottom,i+2*w)+1]-d[4*i+1]<35)continue
      let nearGap=false
      for(let j=1;j<range&&x-j*step>=0&&x-j*step<w;j++)
        if(alpha[i-j*step]<65){nearGap=true;break}
      if(nearGap)for(let k=i+w;k<=bottom;k+=w)alpha[k]=0
    }
  }
  for(const step of [1,-1]){
    const seams=new Int32Array(h)
    for(let y=Math.floor(.63*h);y<h;y++){
      const start=y*w+(step>0?0:w-1)
      let x=0
      while(x<w&&alpha[start+x*step]<130)x++
      if(x<5||x>w*.46||x+range+6>=w)continue
      const edge=start+x*step
      if(!pale(edge)||!pale(edge-step)||d[4*(edge-step)+1]<145)continue
      let best=42
      for(let t=2;t<range;t++){
        const i=edge+step*t
        if(!pale(i)||alpha[i]<110)break
        const dark=d[4*i+1]
        if(dark>151||!pale(i+step*5))continue
        const score=Math.min(d[4*(i-5*step)+1],d[4*(i+5*step)+1])-dark
        if(score>best){best=score;seams[y]=i}
      }
    }
    // Follow a fading seam only from a sustained run, tapering toward
    // the model boundary when the shadow is no longer distinguishable.
    const tracked=new Int32Array(h)
    for(let y=2;y<h-2;y++){
      if(!seams[y])continue
      let neighbors=0
      for(let j=-2;j<=2;j++)if(Math.abs(seams[y+j]-seams[y]-j*w)<10)neighbors++
      if(neighbors>=3)tracked[y]=seams[y]%w+step
    }
    for(const dir of [-1,1]){
      let run=0
      for(let y=dir===1?0:h-1;y>=0&&y<h;y+=dir){
        if(!tracked[y]){run=0;continue}
        if(++run<5||tracked[y+dir])continue
        const slope=(tracked[y]-tracked[y-4*dir])/4
        if(Math.abs(slope)>2.5)continue
        let x=tracked[y]
        for(let j=1;j<range;j++){
          const row=y+j*dir
          if(row<0||row>=h||tracked[row])break
          x+=slope
          const u=Math.round(x-step*range*.65*(j/range)**2)
          if(u<2||u>=w-2)break
          tracked[row]=u
        }
        run=-range
      }
    }
    // When the seam flattens under a cuff, follow it horizontally.
    // Stop at an occlusion, a weak shadow or the end of the narrow band.
    for(let y=2;y<h-6;y++){
      if(!seams[y]||!tracked[y]||seams[y+1]||!seams[y-2])continue
      const x=seams[y]%w
      if((x-seams[y-2]%w)*step<2)continue
      let row=y
      for(let j=1;j<=range*3;j++){
        const col=x+j*step
        if(col<0||col>=w||row>=h-2)break
        let best=0
        for(let k=0;k<=2&&row+k<h;k++){
          const i=(row+k)*w+col
          if(pale(i)&&d[4*i+1]<168&&(!best||d[4*i+1]<d[4*best+1]))best=i
        }
        if(!best)break
        const shadow=d[4*best+1]
        const brightBelow=best+2*w<w*h&&d[4*(best+2*w)+1]>shadow+40
        if(d[4*(best-4*w)+1]-shadow<18&&!brightBelow)break
        row=Math.floor(best/w)
        let k=1
        while(k<range&&row+k<h&&alpha[best+k*w]>70&&pale(best+k*w))k++
        if(k===range||(row+k<h&&alpha[best+k*w]>70))break
        for(let t=0;t<k;t++)alpha[best+t*w]=0
      }
    }
    for(let y=0;y<h;y++)if(tracked[y]){
      const end=y*w+tracked[y]
      for(let j=1;j<range+5;j++){
        const i=end-j*step
        if(Math.floor(i/w)!==y||(!pale(i)&&d[4*i+1]>120))break
        alpha[i]=0
      }
    }
  }
}

// Only follow thin ridges that run into the upper silhouette. The ridge
// must contrast with both sides, so a flat patch of sky cannot spread.
function refineFlyaways({width:w,height:h,data:d},alpha,faces,base){
  if(faces.length!==1||base.brim?.reduce((n,v)=>n+v,0)>w*h*.06)return
  const f=faces[0],size=f.w*w,r=Math.max(2,Math.round(size*.012))
  const src=alpha.slice(),limit=Math.min(32,Math.round(size*.14))
  const axes=[1,w,w-1,w+1]
  for(let y=r+1;y<Math.min(h-r-1,h*(f.y-.41*f.h));y++){
    for(let x=Math.max(r+1,Math.floor(f.x*w-size*1.24));x<Math.min(w-r-1,f.x*w+size*1.24);x++){
      const i=y*w+x
      if(src[i]>205)continue
      const k=i*4,v=d[k+1]
      if(d[k]+5<v||d[k+2]>d[k]+12)continue
      for(const across of axes){
        const delta=v-d[(i-across*r)*4+1],other=v-d[(i+across*r)*4+1]
        const contrast=Math.min(Math.abs(delta),Math.abs(other))
        if(delta*other<=0||contrast<15)continue
        const along=across===1?w:across===w?1:across===w-1?w+1:w-1
        if(Math.abs(v-d[4*(i-along)+1])+Math.abs(v-d[4*(i+along)+1])>contrast*1.6)continue
        for(let j=1;j<=limit;j++){
          const a=i+j*along,b=i-j*along
          if((src[a]>175&&Math.abs(a%w-x)<=j)||(src[b]>175&&Math.abs(b%w-x)<=j)){
            alpha[i]=Math.max(alpha[i],delta>0?Math.min(207,134+contrast*.7):Math.min(134,80+contrast*.42))
            break
          }
        }
      }
    }
  }
  // Bridge short breaks only between two detected highlights. Require
  // the original hair colour throughout the gap, without painting RGB.
  const ridges=alpha.slice()
  for(let i=4*w;i<alpha.length-4*w;i++){
    if(ridges[i]<140||src[i]>=ridges[i]||i%w<4||i%w>=w-4)continue
    for(const axis of axes){
      for(let j=1;j<=4;j++){
        const p=i+j*axis,k=p*4
        if(ridges[p]>=140){
          for(let t=1;t<j;t++)alpha[i+t*axis]=Math.max(alpha[i+t*axis],165)
          break
        }
        if(d[k]<d[k+1]||d[k+1]<d[k+2]||d[k+1]<65||d[k]-d[k+2]<9)break
      }
    }
  }
  // Suppress isolated ridge detections while retaining continuous strands.
  const candidate=alpha.slice()
  for(let i=w+1;i<candidate.length-w-1;i++){
    if(candidate[i]<=src[i])continue
    let support=0
    for(const j of axes){
      if(candidate[i-j]>90)support++
      if(candidate[i+j]>90)support++
    }
    if(support<2)alpha[i]=src[i]
    else if(support===2&&candidate[i]<124)alpha[i]=Math.max(src[i],106)
  }
}

// Discard disconnected slivers left below the subject by spill removal.
function cleanSlivers({width:w,height:h,data},alpha,upper=false){
  // Discard only tiny isolated coloured print above the shoulders.
  // Preserve dark hair and pale lace even if disconnected.
  if(upper)alpha=alpha.subarray(0,w*Math.floor(h*.55))
  const top=upper?0:w*Math.floor(h*.62),seen=new Uint8Array(alpha.length-top)
  const q=new Int32Array(seen.length)
  for(let i=top;i<alpha.length;i++){
    if(alpha[i]<75||seen[i-top])continue
    let count=1,attached=false
    q[0]=i;seen[i-top]=1
    for(let j=0;j<count;j++){
      const p=q[j]
      if(p<top+w)attached=true
      for(const k of [p-1,p+1,p-w,p+w,p-w-1,p-w+1,p+w-1,p+w+1]){
        if(k<top||k>=alpha.length||Math.abs(k%w-p%w)>1||seen[k-top]||alpha[k]<75)continue
        seen[k-top]=1;q[count++]=k
      }
    }
    if(upper){
      if(count>Math.max(24,w*h*.00045))continue
      let colour=0
      for(let j=0;j<count;j++){
        const k=q[j]*4
        if(data[k]>75&&Math.abs(data[k]-data[k+2])>22)colour++
      }
      if(colour<count*.32)continue
    }
    if(!attached&&count<w*h*.0015)for(let j=0;j<count;j++)alpha[q[j]]=0
  }
}

// Remove a narrow band of backdrop colour only when the inner side
// is warm skin and the outer side shares the pixel's saturated hue.
function toeSpill({width:w,height:h,data:d},alpha){
  const r=Math.max(3,Math.round(Math.min(w,h)*.009)),src=alpha.slice()
  for(let y=Math.floor(h*.66);y<h-r;y++)for(let x=r;x<w-r;x++){
    const i=y*w+x,k=4*i
    if(!src[i]||d[k+2]>d[k]*.30||d[k+1]-d[k+2]<12)continue
    for(const offset of [r,-r,w*r,-w*r,r*(w+1),r*(w-1),-r*(w+1),-r*(w-1)]){
      const a=i+offset,b=i-offset
      if(src[a]<225||src[b]>40)continue
      if(d[4*a+2]<d[4*a]*.35||d[4*a]-d[4*a+1]<18||d[4*b+1]-d[4*b+2]<36)continue
      alpha[i]=Math.min(src[i],Math.round(150*d[k+2]/d[k]))
      break
    }
  }
}

// A bright yellow backdrop can show through tiny gaps inside dark curls.
// Require both nearby uncovered backdrop and a dark strand. Protect the
// face and solid accessories, and keep partial coverage on mixed pixels.
function cleanCurlSpill({width:w,height:h,data:d},alpha,faces){
  if(faces.length!==1)return
  const f=faces[0],r=Math.min(26,Math.round(f.w*w*.14))
  if(!(r>=4))return
  const src=alpha.slice()
  const yellow=k=>d[k]>105&&d[k+1]>.64*d[k]&&d[k+1]<.95*d[k]&&d[k+2]<.27*d[k]
  for(let y=1;y<Math.min(h-1,f.y*h);y++){
    for(let x=Math.max(1,Math.floor((f.x-f.w)*w));x<Math.min(w-1,(f.x+f.w)*w);x++){
      const i=y*w+x,k=4*i
      if(!src[i]||!yellow(k)||Math.hypot((x/w-f.x)/f.w,(y/h-f.y)/f.h)<.51)continue
      let dark=false,light=0
      for(const step of [1,-1,w,-w,w+1,w-1,-w+1,-w-1]){
        for(let j=1;j<=r;j++){
          const p=i+j*step
          if(p<0||p>=src.length||Math.abs(p%w-x)>j)break
          if(j<=10&&d[4*p+1]<75&&src[p]>115)dark=true
          if(src[p]<20&&yellow(4*p)){
            light=Math.max(light,d[4*p+1])
            break
          }
        }
      }
      if(dark&&light>135)alpha[i]=Math.round(src[i]*Math.max(0,1-d[k+1]/light))
    }
  }
}
