'use strict'
// Look for compact colour outliers surrounded by nearly uniform background.
// Geometry is stored in analysis pixels and mapped to the original on export.
function findClutter({width:w,height:h,data},faces,mask){
  if(!faces?.length || !mask || Math.min(w,h)<100)return []
  const n=w*h, edge=new Uint8Array(n)
  const gap=Math.ceil(Math.max(w,h)*.025)
  const distance=(a,b)=>Math.max(Math.abs(data[a]-data[b]),Math.abs(data[a+1]-data[b+1]),Math.abs(data[a+2]-data[b+2]))
  const alpha=(x,y)=>mask.alpha[Math.floor((y+.5)*mask.h/h)*mask.w+Math.floor((x+.5)*mask.w/w)]
  for(let y=gap;y<h-gap;y++)for(let x=gap;x<w-gap;x++){
    if(alpha(x,y)>20)continue
    const i=y*w+x
    // A straight edge has at least one similar neighbour on each axis.
    for(const d of [gap,gap*w]){
      if(distance(i*4,(i-d)*4)>38&&distance(i*4,(i+d)*4)>38){
        edge[i]=1
        break
      }
    }
  }
  const found=[]
  for(let start=0;start<n;start++){
    if(!edge[start])continue
    const queue=[start]
    edge[start]=0
    let l=w,r=0,t=h,b=0
    for(let p=0;p<queue.length;p++){
      const i=queue[p], x=i%w,y=Math.floor(i/w)
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
      for(let j=i-w;j<=i+w;j+=w)for(let k=j-1;k<=j+1;k++){
        if(edge[k]){edge[k]=0;queue.push(k)}
      }
    }
    const dx=r-l+1,dy=b-t+1
    if(queue.length<8 || queue.length<dx*dy*.32 || dx*dy>n*.003 ||
       Math.max(dx,dy)>gap*2-2 || Math.max(dx,dy)>4*Math.min(dx,dy))continue
    if(l<=gap||t<=gap||r>=w-gap-1||b>=h-gap-1)continue
    // Expanded guards also protect faces that the segmentation missed.
    if(faces.some(f=>l/w<f.x+f.w && r/w>f.x-f.w && t/h<f.y+f.h && b/h>f.y-f.h))continue
    let safe=true
    for(let y=t-gap;y<=b+gap&&safe;y++)for(let x=l-gap;x<=r+gap;x++){
      if(alpha(x,y)>20 || data[4*(y*w+x)+3]!==255){safe=false;break}
    }
    if(!safe)continue
    // Reject patterned backgrounds, nearby objects and lines crossing the patch.
    const corners=Array.from({length:4},()=>[0,0,0,0])
    const ring=[]
    for(let y=t-6;y<=b+6;y++)for(let x=l-6;x<=r+6;x++){
      if(x>l-4&&x<r+4&&y>t-4&&y<b+4)continue
      const i=4*(y*w+x)
      ring.push(i)
      const q=corners[Number(x>(l+r)/2)+2*Number(y>(t+b)/2)]
      for(let c=0;c<3;c++)q[c]+=data[i+c]
      q[3]++
    }
    for(const q of corners)for(let c=0;c<3;c++)q[c]/=q[3]
    const mean=[0,1,2].map(c=>corners.reduce((s,q)=>s+q[c],0)/4)
    if(ring.some(i=>mean.some((m,c)=>Math.abs(data[i+c]-m)>22)))continue
    found.push({l:l-4,t:t-4,r:r+5,b:b+5,w,h,corners,area:queue.length})
  }
  // Dense repetition often indicates patterned textiles or decorations.
  if(found.length>10)return []
  return found.sort((a,b)=>b.area-a.area).slice(0,5)
}

function repair(image,patches,originX,originY,fullWidth,fullHeight){
  const {width,height,data}=image
  for(const {l,t,r,b,w,h,corners:q} of patches){
    const sx=w/fullWidth,sy=h/fullHeight
    const x0=Math.max(0,Math.floor(l/sx)-originX),x1=Math.min(width,Math.ceil(r/sx)-originX)
    const y0=Math.max(0,Math.floor(t/sy)-originY),y1=Math.min(height,Math.ceil(b/sy)-originY)
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const a=(x+originX+.5)*sx-l,d=(y+originY+.5)*sy-t
      const u=a/(r-l),v=d/(b-t)
      const weight=Math.min(1,Math.max(0,Math.min(a,d,r-l-a,b-t-d)/2.5))
      for(let c=0;c<3;c++){
        const j=4*(y*width+x)+c
        const value=(1-v)*((1-u)*q[0][c]+u*q[1][c])+v*((1-u)*q[2][c]+u*q[3][c])
        data[j]+=weight*(value-data[j])
      }
    }
  }
}
if(typeof module!=='undefined')module.exports={findClutter,repair}
