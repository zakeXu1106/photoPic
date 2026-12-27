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
  for(const {l,t,r,b,w,h,corners:q,pixels} of patches){
    const sx=w/fullWidth,sy=h/fullHeight
    const x0=Math.max(0,Math.floor(l/sx)-originX),x1=Math.min(width,Math.ceil(r/sx)-originX)
    const y0=Math.max(0,Math.floor(t/sy)-originY),y1=Math.min(height,Math.ceil(b/sy)-originY)
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const a=(x+originX+.5)*sx-l,d=(y+originY+.5)*sy-t
      if(pixels){
        const col=Math.floor(a),row=Math.floor(d)
        if(col<0||row<0||col>=r-l||row>=b-t)continue
        const i=4*(row*(r-l)+col)
        for(let c=0;c<3;c++){
          const j=4*(y*width+x)+c
          data[j]+=(pixels[i+c]-data[j])*pixels[i+3]/255
        }
        continue
      }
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

// Rasterize only the lasso bounds. The same alpha and fill samples are reused
// for preview, detail crops and individual full-resolution export strips.
function lassoPatch(canvas,points,{mask,faces=[]},allowPeople=false){
  // No segmentation on landscapes. Keep any detected face guards active.
  mask??={w:1,h:1,alpha:[0]}
  let touchesPerson=false
  if(points.length<3)throw Error('请沿杂物边缘画一个圈')
  const {width:w,height:h}=canvas
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const l=Math.floor(Math.min(...xs))-2,t=Math.floor(Math.min(...ys))-2
  const r=Math.ceil(Math.max(...xs))+2,b=Math.ceil(Math.max(...ys))+2
  const width=r-l,height=b-t
  if(l<0||t<0||r>w||b>h)throw Error('请在照片边缘留一点空隙')
  if(width*height>w*h*.09)throw Error('范围过大，请分次圈选小杂物')
  const stencil=document.createElement('canvas')
  stencil.width=width;stencil.height=height
  const pen=stencil.getContext('2d')
  pen.beginPath()
  for(const p of points)pen.lineTo(p.x-l,p.y-t)
  pen.closePath()
  pen.fill('evenodd')
  const pixels=pen.getImageData(0,0,width,height).data
  const selected=[]
  const stride=width*4
  // Integral image makes the safety margin independent of lasso complexity.
  const pitch=mask.w+1
  const sum=new Uint32Array(pitch*(mask.h+1))
  for(let y=0;y<mask.h;y++){
    let row=0
    for(let x=0;x<mask.w;x++){
      if(mask.alpha[y*mask.w+x]>24)row++
      sum[(y+1)*pitch+x+1]=sum[y*pitch+x+1]+row
    }
  }
  for(let i=0;i<pixels.length;i+=4){
    if(!pixels[i+3])continue
    const u=(l+(i/4)%width+.5)/w,v=(t+Math.floor(i/stride)+.5)/h
    const x=Math.floor(u*mask.w),y=Math.floor(v*mask.h)
    const left=Math.max(0,x-5),right=Math.min(mask.w,x+6)
    const top=Math.max(0,y-5)*pitch,bottom=Math.min(mask.h,y+6)*pitch
    if(sum[bottom+right]-sum[top+right]-sum[bottom+left]+sum[top+left] ||
       faces.some(f=>Math.abs(u-f.x)<f.w && Math.abs(v-f.y)<f.h))
    {
      if(!allowPeople)throw Error('选区靠近人物。若要移除小路人，勾选上方选项后重新画圈。')
      touchesPerson=true
    }
    selected.push(i)
  }
  if(selected.length<20)throw Error('选区太小，请完整圈住杂物')
  if(selected.length>w*h*.035)throw Error('请缩小范围，每次只圈一个小目标（不超过画面 3.5%）')
  // Interpolate from unselected pixels at both ends of each horizontal
  // and vertical span. Concave shapes may have multiple spans per row.
  const source=canvas.getContext('2d').getImageData(l,t,width,height).data
  const weights=new Float32Array(width*height)
  for(const step of [4,stride]){
    for(const i of selected){
      if(pixels[i-step+3])continue
      let end=i
      while(pixels[end+3])end+=step
      for(let j=i;j<end;j+=step){
        const a=step/(j-i+step), z=step/(end-j)
        const prior=weights[j/4]
        for(let c=0;c<3;c++){
          pixels[j+c]=(prior*pixels[j+c]+a*source[i-step+c]+z*source[end+c])/(prior+a+z)
        }
        weights[j/4]=prior+a+z
      }
    }
  }
  return {manual:true,touchesPerson,l,t,r,b,w,h,pixels}
}
