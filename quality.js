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
  return {removed,evidence}
}
function reviewMatte(audit,matte){
  if(!audit)return ''
  const {alpha,w,h}=matte
  let fragments=0,extension=0
  for(let i=0;i<alpha.length;i++){
    if(alpha[i]<120)continue
    if(audit.evidence[i]===1)fragments++
    if(audit.evidence[i]===2)extension++
  }
  if(fragments>w*h*.0015)return '人物外仍有较大碎片'
  if(extension>w*h*.012)return '头部或肩侧疑似保留了床品'
  return ''
}
if(typeof module!=='undefined')module.exports={inspectPortrait,reviewMatte}
