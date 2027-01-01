'use strict'
// Compare the original segmentation to the proposed portrait. Never classify
// a pale object by colour alone: require separation or conflicting evidence.
function inspectPortrait(image,raw,mask,faces,hands,brim){
  const {w,h,alpha}=mask,n=w*h
  const evidence=new Uint8Array(n),seen=new Uint8Array(n),q=new Int32Array(n)
  const marks=new Set()
  const anchor=(x,y)=>marks.add(Math.floor(y*h)*w+Math.floor(x*w))
  for(const f of faces)anchor(f.x,f.y)
  for(const hand of hands)for(const p of hand)anchor(p.x,p.y)
  const index=i=>Math.floor(Math.floor(i/w)*raw.h/h)*raw.w+Math.floor(i%w*raw.w/w)
  let removed=0
  for(let i=0;i<n;i++){
    if(seen[i]||alpha[i]<64)continue
    let count=1,attached=false,weak=0,pale=0
    q[0]=i;seen[i]=1
    for(let j=0;j<count;j++){
      const p=q[j],k=index(p),v=4*k,d=image.data
      if(marks.has(p))attached=true
      if(raw.alpha[k]<95)weak++
      if(d[v+1]>148&&Math.abs(d[v]-d[v+2])<54&&Math.abs(d[v]-d[v+1])<30)pale++
      for(const t of [p-1,p+1,p-w,p+w,p-w-1,p-w+1,p+w-1,p+w+1]){
        if(t<0||t>=n||seen[t]||alpha[t]<64||Math.abs(t%w-p%w)>1)continue
        seen[t]=1;q[count++]=t
      }
    }
    if(attached||!faces.length||count>n*.055)continue
    if(count<n*.018&&weak>count*.72&&pale>count*.75){
      for(let j=0;j<count;j++)alpha[q[j]]=0
      removed+=count
    }else if(count>n*.002){
      for(let j=0;j<count;j++)evidence[q[j]]=1
    }
  }
  // Look for broad pale extensions along the head or outside the shoulders.
  // Ignore uniform thin boundary differences and protect hands and the face.
  if(faces.length===1){
    const f=faces[0],d=image.data
    for(let i=0;i<n;i++){
      if(alpha[i]<155)continue
      const x=(i%w+.5)/w,y=(Math.floor(i/w)+.5)/h
      if(y>f.y+1.3*f.h||Math.abs(x-f.x)<f.w*.52)continue
      const j=index(i),k=j*4
      if(brim?.[j]||raw.alpha[j]>80||d[k+1]<150||Math.abs(d[k]-d[k+2])>52||Math.abs(d[k]-d[k+1])>26)continue
      if(hands.some(hand=>hand.some(p=>Math.abs(x-p.x)<.045&&Math.abs(y-p.y)<.045)))continue
      evidence[i]=2
    }
  }
  // Audit negative space too. Only fill enclosed gaps supported by the
  // independent person mask, below the head, away from open finger gaps.
  let restored=reconcileFamily(image,raw,mask,faces,hands,brim)
  restored+=recoverTorso(image,raw,mask,faces,hands,brim,seen,q)
  restored+=recoverCloseEdges(image,raw,mask,faces,brim)
  restored+=bridgeCloseNotches(image,raw,mask,faces,brim)
  if(faces.length===1){
    const f=faces[0]
    seen.fill(0)
    for(let i=0;i<n;i++){
      if(seen[i]||alpha[i]>=155)continue
      let count=1,open=false,solid=0,cloth=0,protectedGap=false
      seen[i]=1;q[0]=i
      for(let j=0;j<count;j++){
        const p=q[j],x=p%w,y=Math.floor(p/w)
        if(!x||x===w-1||!y||y===h-1)open=true
        if(!open){
          const k=index(p),d=image.data,t=4*k
          if(y/h<f.y+.33*f.h||brim?.[k])protectedGap=true
          if(raw.alpha[k]>205)solid++
          if(d[t]>110&&d[t+1]>70&&d[t]>=d[t+2]-10&&d[t+1]>=d[t+2]-12)cloth++
        }
        for(const a of [p-1,p+1,p-w,p+w]){
          if(a<0||a>=n||seen[a]||alpha[a]>=155||Math.abs(a%w-x)>1)continue
          seen[a]=1;q[count++]=a
        }
      }
      if(open||protectedGap||count<Math.max(5,n*.000025)||count>n*.05)continue
      const nearTips=hands.some(hand=>[4,8,12,16,20].some(t=>{
        const tip=hand[t]
        if(!tip)return false
        for(let j=0;j<count;j++)if(Math.abs(q[j]%w/w-tip.x)<.022&&Math.abs(Math.floor(q[j]/w)/h-tip.y)<.022)return true
        return false
      }))
      if(nearTips)continue
      if(solid>count*.82&&cloth>count*.65&&count<n*.018){
        for(let j=0;j<count;j++)alpha[q[j]]=255
        restored+=count
      }else if(solid>count*.55&&count>n*.0008){
        for(let j=0;j<count;j++)evidence[q[j]]=3
      }
    }
  }
  return {removed,restored,evidence}
}
function reviewMatte(audit,matte){
  if(!audit)return ''
  const {alpha,w,h}=matte
  let fragments=0,extension=0,missing=0
  for(let i=0;i<alpha.length;i++){
    if(audit.evidence[i]===3&&alpha[i]<140)missing++
    if(alpha[i]<120)continue
    if(audit.evidence[i]===1)fragments++
    if(audit.evidence[i]===2)extension++
  }
  if(missing>w*h*.0006)return '衣物或手部疑似有缺口'
  if(fragments>w*h*.0015)return '人物外仍有较大碎片'
  if(extension>w*h*.012)return '头部或肩侧疑似保留了床品'
  return ''
}
if(typeof module!=='undefined')module.exports={inspectPortrait,reviewMatte}

// Reconcile interior defects with the independent low-resolution person map.
// Do not close open fingers, lace or the background between two faces.
function reconcileFamily(image,raw,mask,faces,hands,brim){
  if(!faces.length)return 0
  const {alpha,w,h}=mask,d=image.data,W=raw.w,H=raw.h
  const src=alpha.slice(),r=Math.max(2,Math.round(Math.min(W,H)*.018))
  const large=faces.some(f=>f.w>.31)
  const top=Math.min(...faces.map(f=>f.y+f.h*.32))
  const tips=hands.flatMap(hand=>[4,8,12,16,20].map(i=>hand[i]).filter(Boolean))
  const near=(u,v)=>tips.some(t=>Math.abs(u-t.x)<.035&&Math.abs(v-t.y)<.035)
  const directions=[1,-1,W,-W,W+1,W-1,1-W,-1-W]
  let restored=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,u=(x+.5)/w,v=(y+.5)/h
    const X=Math.floor(u*W),Y=Math.floor(v*H),j=Y*W+X,k=j*4
    const prior=raw.alpha[j]
    if(brim?.[j])continue
    // On a fallback mask, avoid expanding a pale knit into a pale duvet.
    if(!mask.hd&&mask.bg&&prior>0&&v>top&&src[i]>0&&prior<168&&d[k+1]>110&&
       Math.abs(d[k]-d[k+2])<35&&!near(u,v)){
      alpha[i]=Math.min(src[i],Math.max(0,(prior-92)*3))
      continue
    }
    if(faces.length>1&&src[i]>0&&prior<125&&v>top&&
       (u<.08||u>.92)&&d[k+1]>130&&Math.abs(d[k]-d[k+2])<44&&!near(u,v)){
      alpha[i]=Math.min(src[i],Math.max(0,2*(prior-48)))
      continue
    }
    if(!mask.hd||src[i]>=200||prior<234||near(u,v))continue
    const face=faces.some(f=>f.w>.28&&Math.hypot((u-f.x)/f.w,(v-f.y)/f.h)<.87)
    const fabric=v>top&&(large||faces.length>1)&&d[k]>95&&d[k+1]>60&&d[k]>=d[k+2]-12
    if(!face&&!fabric)continue
    const inset=src[i]>30&&fabric?Math.max(1,r>>2):r
    if(X<inset||X>=W-inset||Y<inset||Y>=H-inset)continue
    if(!directions.every(step=>raw.alpha[j+step*inset]>205))continue
    alpha[i]=255
    restored++
  }
  // A cuff can run off the bottom of a close portrait. Recover short
  // notches only between opaque anchors with continuous fabric evidence.
  if(mask.hd&&large){
    for(let y=Math.floor(h*.96);y<h;y++){
      let left=-1
      for(let x=0;x<w;x++){
        const i=y*w+x
        if(alpha[i]>=220){
          if(left>=0&&x-left>1&&x-left<w*.065){
            alpha.fill(255,y*w+left+1,i)
            restored+=x-left-1
          }
          left=x
          continue
        }
        const u=(x+.5)/w,v=(y+.5)/h
        const j=Math.floor(v*H)*W+Math.floor(u*W),k=j*4
        if(raw.alpha[j]<64||brim?.[j]||near(u,v)||d[k+1]<135||Math.abs(d[k]-d[k+2])>45)left=-1
      }
    }
  }
  return restored
}

// A close portrait can fill the frame below the chin. Both segmenters
// sometimes reject the same printed fabric. Check the surrounding silhouette
// independently, including openings that run off the bottom of the photo.
function recoverTorso(image,raw,mask,faces,hands,brim,seen,queue){
  const face=faces.find(f=>f.w>=.30)
  if(!face)return 0
  const {w,h,alpha}=mask,W=raw.w,H=raw.h,d=image.data
  const start=Math.floor(h*(face.y+.4*face.h))
  const tips=hands.flatMap(hand=>[4,8,12,16,20].map(i=>hand[i]).filter(Boolean))
  seen.fill(0)
  let fixed=0
  for(let y=start;y<h;y++){
    let left=-1
    let coverage=0
    for(let x=0;x<w;x++)if(alpha[y*w+x]>=180)coverage++
    if(coverage<w*.58)continue
    for(let x=0;x<w;x++){
      const i=y*w+x
      if(alpha[i]<180)continue
      if(left>=0&&x-left<w*.24){
        for(let a=left+1;a<x;a++)seen[y*w+a]=1
      }
      left=x
    }
  }
  for(let i=start*w;i<w*h;i++){
    if(seen[i]!==1)continue
    let count=1,cloth=0,unsafe=false,bottom=false
    queue[0]=i
    seen[i]=2
    for(let j=0;j<count;j++){
      const p=queue[j],x=p%w,y=Math.floor(p/w),u=(x+.5)/w,v=(y+.5)/h
      const k=Math.floor(v*H)*W+Math.floor(u*W),t=k*4
      if(y===h-1)bottom=true
      if(y===start||brim?.[k])unsafe=true
      if(d[t]>108&&d[t+1]>72&&d[t]>=d[t+2]-10&&d[t]-d[t+2]<115)cloth++
      for(const a of [p-1,p+1,p-w,p+w]){
        if(a>=w*h)continue
        if(seen[a]===1){seen[a]=2;queue[count++]=a}
        else if(!seen[a]&&alpha[a]<180)unsafe=true
      }
    }
    if(unsafe||count>w*h*.035||cloth<count*.78)continue
    if(bottom&&count>w*h*.009)continue
    for(let j=0;j<count;j++){
      const p=queue[j],x=p%w,y=Math.floor(p/w)
      // Preserve actual gaps near fingertips without discarding the entire component.
      if(tips.some(t=>Math.hypot(x/w-t.x,y/h-t.y)<.023))continue
      if(bottom&&(x<w*.09||x>w*.91))continue
      alpha[p]=255
      fixed++
    }
  }
  return fixed
}

// A crop may end inside a sleeve. Look outward from opaque pixels, stopping
// at the first colour boundary. Never extend into a flat, unbounded backdrop.
function recoverCloseEdges(image,raw,mask,faces,brim){
  if(faces.length!==1||faces[0].w<.38)return 0
  const f=faces[0],{w,h,alpha}=mask,W=raw.w,H=raw.h,d=image.data
  const diff=(a,b)=>Math.max(...[0,1,2].map(c=>Math.abs(d[a+c]-d[b+c])))
  let restored=0
  for(let y=0;y<h;y++){
    const v=(y+.5)/h,row=Math.floor(v*H)*W
    const head=v>f.y-f.h*1.04&&v<f.y+.25*f.h
    if(!head&&v<f.y+.4*f.h)continue
    const at=x=>row+Math.floor((x+.5)*W/w)
    for(const dir of [-1,1]){
      const edge=dir<0?0:w-1
      let x=edge
      const limit=head?w*.055:w*.034
      while(x>=0&&x<w&&alpha[y*w+x]<218)x-=dir
      if(x<=1||x>=w-2||(!head&&Math.abs(edge-x)>limit))continue
      const u=x/w
      if(head&&((u-f.x)*dir<.24*f.w||Math.abs(u-f.x)>.76*f.w))continue
      const ref=4*at(x-dir*2)
      if(d[ref]<82||d[ref]-d[ref+2]<15||d[ref]<d[ref+1])continue
      let n=0
      for(let a=x+dir;a>=0&&a<w&&n<limit;a+=dir){
        if(brim?.[at(a)]||diff(ref,4*at(a))>23||diff(4*at(a-dir),4*at(a))>13)break
        n++
      }
      if(!n)continue
      const end=x+dir*n
      if(head){
        if(end===edge||diff(ref,4*at(end+dir))<24)continue
      }else if(end!==edge)continue
      for(let j=1;j<=n;j++){
        const p=y*w+x+dir*j
        if(alpha[p]<180)restored++
        alpha[p]=Math.max(alpha[p],head&&j===n?185:255)
      }
    }
  }
  return restored
}

// Adjacent scan lines must agree before extending the silhouette across a
// short dropout. Interpolate between two real edges, never across open space.
function bridgeCloseNotches(image,raw,{w,h,alpha},faces,brim){
  if(faces.length!==1||faces[0].w<.38)return 0
  const f=faces[0],d=image.data
  const radius=Math.max(3,Math.round(Math.min(w,h)*.024))
  const sample=(x,y)=>Math.floor(y*raw.h/h)*raw.w+Math.floor(x*raw.w/w)
  let fixed=0
  for(const sign of [1,-1]){
    const pos=x=>sign===1?x:w-1-x
    const edge=new Int32Array(h)
    for(let y=0;y<h;y++){
      let x=0
      while(x<w&&alpha[y*w+pos(x)]<160)x++
      edge[y]=x
    }
    for(let y=1;y<h-1;y++){
      const x=edge[y],u=pos(x)/w,v=y/h
      const head=v>f.y-f.h*1.12&&v<f.y+f.h*.26&&Math.abs(u-f.x)<f.w*.8
      if(x<2||x>=w-2||(!head&&(x>w*.04||v<f.y+.4*f.h)))continue
      let a=y-1,b=y+1
      while(a>0&&y-a<radius&&edge[a]>=x-1)a--
      while(b<h-1&&b-y<radius&&edge[b]>=x-1)b++
      if(b-a>radius||Math.max(edge[a],edge[b])>=x-1||Math.abs(edge[a]-edge[b])>radius*.55)continue
      const target=Math.round((edge[a]*(b-y)+edge[b]*(y-a))/(b-a))
      if(x-target>w*.04)continue
      const ref=4*sample(pos(x+1),y)
      for(let j=x-1;j>=target;j--){
        const k=sample(pos(j),y),p=y*w+pos(j)
        if(brim?.[k]||[0,1,2].some(c=>Math.abs(d[4*k+c]-d[ref+c])>34))break
        if(alpha[p]<160)fixed++
        alpha[p]=Math.max(alpha[p],j===target&&j>0?184:255)
      }
    }
  }
  return fixed
}
