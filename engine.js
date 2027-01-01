'use strict'
// All decisions use a common analysis bitmap, independent of output scale.
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const luma = (d, i) => (54*d[i] + 183*d[i+1] + 19*d[i+2] + 128) >> 8

function diagnose({data, width, height}) {
  // Low-frequency illumination reference shared by preview, crop and export.
  const cols=Math.min(width,32),rows=Math.min(height,32)
  const sums=new Float32Array(cols*rows),hits=new Uint32Array(cols*rows)
  const histogram = new Uint32Array(256)
  const gray = [0, 0, 0]
  let count=0, candidates=0, texture=0, noise=0, flat=0, samples=0
  const stride=width*4
  for(let i=0; i<data.length; i+=4) {
    if(data[i+3]<220) continue
    const y=luma(data,i)
    const cell=Math.floor((i/4%width)*cols/width)+cols*Math.floor(Math.floor(i/stride)*rows/height)
    sums[cell]+=y
    hits[cell]++
    histogram[y]++
    count++
    // Only moderately bright, low-chroma regions can vote on the illuminant.
    const r=data[i], g=data[i+1], b=data[i+2]
    if(y>105 && y<241 && Math.max(r,g,b)-Math.min(r,g,b)<Math.min(60,y*.29)) {
      for(let c=0;c<3;c++) gray[c]+=data[i+c]-y
      candidates++
    }
    if(i<stride || i>=data.length-stride || i%stride===0 || i%stride===stride-4) continue
    const left=luma(data,i-4), right=luma(data,i+4)
    const up=luma(data,i-stride), down=luma(data,i+stride)
    const residual=Math.abs(y-(left+right+up+down)/4)
    texture+=Math.min(25,residual)
    samples++
    if(Math.abs(left-right)+Math.abs(up-down)<22) {
      noise+=Math.min(15,residual)
      flat++
    }
  }
  function percentile(p) {
    let sum=0
    for(let y=0;y<256;y++) if((sum+=histogram[y])>=count*p)return y
    return 255
  }
  const lo=percentile(.1), mid=percentile(.5), hi=percentile(.9)
  const mixed=lo<82 && hi>210
  const dark=mid<95 && !mixed
  const bright=mid>182 && !mixed
  const exposure=mixed?0:clamp((clamp(mid,115,178)-mid)*.57,-26,43)
  const shadows=mixed?40:lo<56 && mid<150?12:0
  const highlights=hi>218?14:0
  const contrast=hi-lo<125 && hi-lo>28?0.12:0
  const gains=gray.map(v=>candidates>count*.06?clamp(-.63*v/candidates,-16,16):0)
  const cast=Math.max(...gains)-Math.min(...gains)
  if(cast<5) gains.fill(0)
  const noisy=flat>samples*.12 && noise/flat>2.8
  const soft=samples>500 && texture/samples<1.2 && hi-lo>35
  const scene=mixed?'强明暗反差':dark?'低光环境':bright?'高亮画面':contrast?'低对比度':'曝光均衡'
  const actions=[]
  if(exposure>0) actions.push('提亮中间调')
  if(exposure<0) actions.push('降低曝光')
  if(shadows) actions.push('暗部补光')
  if(highlights) actions.push('压低高光')
  if(cast>=5) actions.push(gains[1]<Math.min(gains[0],gains[2])?'减弱绿偏':gains[2]>gains[0]?'减弱暖偏':'校正色偏')
  if(contrast) actions.push('提升层次')
  if(noisy) actions.push('平滑噪点')
  if(soft) actions.push('轻锐化')
  const warning=soft?'细节偏少，建议放大检查清晰度':histogram[255]>count*.08?'部分纯白区域可能已丢失细节':''
  const lightMap={cols,rows,values:sums.map((sum,i)=>hits[i]?sum/hits[i]:mid)}
  return {detail:texture/Math.max(1,samples),lightMap,scene,actions,warning,gains,exposure,shadows,highlights,contrast,noisy,soft,mid}
}

// Sample the inner ellipse of each face. Exposure is relative to the scene,
// never a fixed "ideal" skin tone. Limit adjustments for naturally dark skin.
function measureFaces({width,height,data},boxes){
  const faces=[]
  let average=0
  for(let i=0;i<data.length;i+=4)average+=luma(data,i)
  average/=width*height
  for(const {xCenter:x,yCenter:y,width:w,height:h} of boxes){
    if(!(x>0&&x<1&&y>0&&y<1&&w>0&&h>0))continue
    const values=[]
    for(let j=0;j<height;j++)for(let k=0;k<width;k++){
      if(((k/width-x)/w)**2+((j/height-y)/h)**2<.11)
        values.push(luma(data,(j*width+k)*4))
    }
    if(values.length<50)continue
    values.sort((a,b)=>a-b)
    const median=values[Math.floor(values.length/2)]
    const lift=clamp((average-median-9)*.4,0,30)*clamp((180-median)/60,0,1)
    faces.push({x,y,w,h,lift:Math.round(lift)})
  }
  return faces
}

// Bilinear interpolation keeps the low-resolution matte continuous across
// export strips. Only confident background pixels receive the full effect.
function sampleLayer(mask,x,y){
  const {w,h,alpha}=mask
  const u=clamp(x*w-.5,0,w-1), v=clamp(y*h-.5,0,h-1)
  const col=Math.floor(u), row=Math.floor(v), i=row*w+col
  const right=col<w-1?1:0, down=row<h-1?w:0
  const a=alpha[i]+(alpha[i+right]-alpha[i])*(u-col)
  const b=alpha[i+down]+(alpha[i+down+right]-alpha[i+down])*(u-col)
  return a+(b-a)*(v-row)
}
function backgroundWeight(mask,x,y){
  const t=clamp((145-sampleLayer(mask,x,y))/125,0,1)
  return t*t*(3-2*t)
}

function baseLight({cols,rows,values},u,v){
  const x=clamp(u*cols-.5,0,cols-1),y=clamp(v*rows-.5,0,rows-1)
  const l=Math.floor(x),t=Math.floor(y),i=t*cols+l
  const right=l<cols-1?1:0,down=t<rows-1?cols:0
  const a=values[i]+(x-l)*(values[i+right]-values[i])
  const b=values[i+down]+(x-l)*(values[i+down+right]-values[i+down])
  return a+(b-a)*(y-t)
}

// Exposure, S-curve, saturation delta, shadow/highlight RGB, edge falloff.
// Evaluate once per luminance level, independent of export tile size.
const profiles={
  baby:   [23,-24,-.44,[14,5,-3],[10,4,-10],0],
  air:    [27,-12,-.18,[-26,11,23],[-14,7,13],0],
  studio: [12, 10,-.13,[12,-6,9],[9,-4,6],0],
  sun:    [ 6, 13, .16,[13,-6,-16],[30,9,-25],14],
  doc:    [-3,  9, .05,[-2,-1,2],[2,1,-1],0],
  cinema: [-20, 27,-.18,[-41,13,22],[26,4,-19],36],
  woods:  [-6, 12,-.19,[-23,10,1],[-5,10,-17],17],
  mono:   [ 1, 26,  0,[0,0,0],[0,0,0],12]
}
function gradeTable(profile){
  const [lift,contrast,,low,high]=profile
  const table=new Float32Array(256*4)
  for(let y=0;y<256;y++){
    const t=clamp((y-(profile===profiles.cinema?108:48))/158,0,1), mix=t*t*(3-2*t)
    table[y*4]=lift+contrast*Math.tanh((y-125)/54)
    for(let c=0;c<3;c++)table[y*4+c+1]=low[c]+mix*(high[c]-low[c])
  }
  return table
}

// Shared luminance curve preserves RGB differences. Taper at black/white.
function retouch(image,{plan,style,power,tune={},patches=[],protect=true,fill=true,clean=false,blur=false,originX=0,originY=0,fullWidth=image.width,fullHeight=image.height}) {
  if(patches.length)repair(image,patches,originX,originY,fullWidth,fullHeight)
  if(!power)return image
  const {data,width}=image
  const {exposure,shadows,highlights,contrast,gains,mid,noisy,soft}=plan
  const {faces=[],mask,softened,zones}=plan
  const auto=style!=='true'&&zones
  const eyes=tune.eyes??(auto?30:0)
  const even=tune.even??(auto?26:0)
  const softness=tune.smooth??(auto?18:0)
  const strength=power/75
  const profile=profiles[style], grade=profile&&gradeTable(profile)
  const cream=style==='cream', warm=style==='warm'
  const natural=style==='natural'
  const tint=warm?[16,3,-13]:cream?[8,2,-4]:[0,0,0]
  const vivid=natural ? .13 : warm ? .08:cream?-.1:0
  const curve=new Float32Array(256*3)
  for(let y=0;y<256;y++) {
    const t=y/255, envelope=4*t*(1-t)
    const shadow=shadows*clamp((162-y)/100,0,1)
    const highlight=highlights*clamp((y-150)/75,0,1)
    let shift=exposure+shadow-highlight+(y-mid)*contrast
    shift+=(tune.ev||0)*.55+(tune.contrast||0)*(y-128)/135
    shift+=(tune.dark||0)*.7*(1-t)**2+(tune.high||0)*.7*t*t
    // Separate the toe and shoulder so highlights don't follow lifted midtones.
    const room=clamp((210-mid)/45,0,1)
    if(cream)shift+=room*16+.19*(155-y)
    if(warm)shift+=room*9+6*Math.tanh((y-100)/42)
    if(natural)shift+=room*11+9*Math.tanh((y-105)/42)-12*clamp((y-176)/58,0,1)
    if(exposure>0||shadows)shift=Math.min(shift,54)
    for(let c=0;c<3;c++)curve[y*3+c]=strength*envelope*(shift+gains[c]+tint[c]+(1-c)*(tune.temp||0)*.42)
  }
  const src=noisy||soft||softness||eyes?data.slice():data
  const stride=width*4
  for(let i=0;i<src.length;i+=4) {
    const y=luma(src,i)
    let subject=null, face=0, light=0, background=0, blend=0, sample=0
    const u=((i/4)%width+originX+.5)/fullWidth
    const v=(Math.floor(i/stride)+originY+.5)/fullHeight
    if(faces.length){
      for(const f of faces){
        const d=((u-f.x)/f.w)**2+((v-f.y)/f.h)**2
        const t=clamp((.63-d)/.47,0,1)
        const weight=t*t*(3-2*t)
        if(weight>face){subject=f;face=weight}
        light=Math.max(light,weight*f.lift)
      }
      if((clean||blur||tune.bg)&&mask)background=(1-face)*backgroundWeight(mask,u,v)
      if(blur&&softened&&background){
        sample=4*(Math.floor(v*softened.height)*softened.width+Math.floor(u*softened.width))
        blend=background*.72*softened.data[sample+3]/255
        // The precomputed blur still contains the original object. Fade it
        // out locally so confirmed repairs do not get painted back in.
        for(const p of patches){
          const dx=Math.max(p.l-u*p.w,u*p.w-p.r,0)
          const dy=Math.max(p.t-v*p.h,v*p.h-p.b,0)
          blend*=clamp((Math.max(dx,dy)-8)/6,0,1)
        }
      }
    }
    // Soft chroma fallback for exposed hands and missed faces. A mesh or
    // detector gives stronger protection regardless of the person's skin tone.
    let skin=protect?face:0
    if(profile&&protect){
      const rg=src[i]-src[i+1], gb=src[i+1]-src[i+2]
      const warmHue=clamp((rg-4)/18,0,1)*clamp((gb+10)/14,0,1)*
        clamp((rg*2+8-gb)/18,0,1)*clamp((95-rg)/28,0,1)
      const person=mask&&warmHue?sampleLayer(mask,u,v)/255:1
      skin=Math.max(skin,.76*warmHue*person)
    }
    // Use shared channel headroom on faces to prevent red highlights turning pale.
    const brightest=skin?Math.max(src[i],src[i+1],src[i+2]):0
    const darkest=skin?Math.min(src[i],src[i+1],src[i+2]):255
    const neutral=(curve[y*3]+curve[y*3+1]+curve[y*3+2])/3
    const envelope=4*y*(255-y)/65025
    const gradeLight=grade?envelope*((1-.78*skin)*grade[y*4]+skin*4-
      profile[5]*((u-.5)**2+(v-.5)**2)*2*(1-skin)):0
    const local=fill?light*envelope*clamp(1-Math.max(0,neutral)/65,.25,1):0
    // Restrict local contrast to modest differences. Suppress it on faces,
    // noisy frames and repaired regions where the analysis map is stale.
    const diff=plan.lightMap&&!patches.length&&!noisy?y-baseLight(plan.lightMap,u,v):0
    const clarity=diff*(natural ? .23 : warm ? .12:0)*clamp(1-Math.abs(diff)/84,0,1)*(1-.8*skin)
    const glow=fill&&light>0&&style!=='true'?face*clamp((208-y)/7,0,8)*envelope:0
    const interior=src!==data && i>=stride && i<src.length-stride && i%stride && i%stride<stride-4
    const mapped=subject?.mapped&&zones
    const dermis=mapped?face*sampleLayer(zones.skin,u,v)/255:0
    const eye=mapped&&eyes?sampleLayer(zones.eyes,u,v)/255:0
    const spot=dermis&&tune.spot&&zones.spots?sampleLayer(zones.spots,u,v)/255:0
    const area=zones?dermis:face
    let texture=0, sparkle=0
    if(interior && (area||eye)){
      const residual=y-(luma(src,i-4)+luma(src,i+4)+luma(src,i-stride)+luma(src,i+stride))*.25
      texture=-residual*area*softness/90*clamp(1-Math.abs(residual)/26,0,1)
      // Boost existing reflections and iris contrast without painting new dots.
      sparkle=eye*eyes/50*(clamp(residual*.36,-5,7)+clamp((y-90)*.16,0,16)*envelope)
    }
    const faceLight=face*envelope*(tune.face||0)*.44
    const relight=auto&&fill?dermis*envelope*clamp((184-y)*.11,0,10):0
    // Pull local chroma towards this person's own average at constant luma.
    const mix=dermis*envelope*(even/155+spot*.48)
    const dr=mix?clamp(subject.red+y-src[i],-28,28)*mix:0
    const db=mix?clamp(subject.blue+y-src[i+2],-28,28)*mix:0
    const lighting=relight+sparkle-spot*dermis*22+background*(tune.bg||0)*.55*envelope
    for(let c=0;c<3;c++) {
      const j=i+c, x=src[j]
      let detail=0
      if(interior) {
        const residual=x-(src[j-4]+src[j+4]+src[j-stride]+src[j+stride])*.25
        // Smooth small residuals only. Bound edge sharpening to avoid halos.
        if(noisy && Math.abs(residual)<20) detail=-.42*residual
        else if(soft)detail=clamp(.28*residual,-4,4)
      }
      // Preserve facial chroma and fine detail, even under warm presets.
      const tone=curve[y*3+c]
      const guarded=tone+.88*skin*(neutral-tone)
      const smooth=blend?blend*(softened.data[sample+c]-x):0
      const quiet=clean?background*(.32*(y-x)+.12*(mid-y)):0
      const color=(vivid+(tune.sat||0)/100)*(x-y)*(1-skin)*(1-background)*envelope
      const chroma=c===0?dr:c===2?db:-(54*dr+19*db)/183
      const denoise=noisy&&dermis&&interior?clamp((src[j-4]+src[j+4]+src[j-stride]+src[j+stride])*.25-x,-9,9)*.32*dermis:0
      const split=grade?envelope*(1-skin)*(grade[y*4+c+1]+profile[2]*(x-y)):0
      const delta=guarded+strength*(gradeLight+split+detail*(1-.9*skin)+local+quiet*(1-blend)+smooth+clarity+color+glow+faceLight+texture+lighting+chroma+denoise)
      const limit=delta>0?255-x:x
      const shared=delta>0?255-brightest:darkest
      data[j]=x+delta*Math.min(1,(limit+skin*(shared-limit))/Math.max(48,Math.abs(delta)))
    }
    // Keep silver prints neutral even at low nonzero adjustment strength.
    if(style==='mono'){
      const gray=luma(data,i)
      data[i]=data[i+1]=data[i+2]=gray
    }
  }
  return image
}
if(typeof module!=='undefined')module.exports={diagnose,enhance,measureFaces}


// The subject is never warped. Sample only the set, in normalized full-frame
// coordinates, so zoom crops, export strips and previews share the same matte.
// Re-evaluate uncertain alpha at native resolution before retouching.
// A one-row halo is already present on both sides of each export strip.
function nativeEdges(image,options){
  const m=options.scene?.matte
  const {width:w,height:h,data:d}=image
  const H=options.fullHeight||h
  if(!m?.hd||w<=m.w||options.originX||options.fullWidth&&options.fullWidth!==w)return
  const alpha=new Uint8Array(w*h)
  for(let y=0;y<h;y++){
    const v=(y+(options.originY||0)+.5)/H
    for(let x=0;x<w;x++)alpha[y*w+x]=sampleLayer(m,(x+.5)/w,v)
  }
  const out=alpha.slice()
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,a=alpha[i]
    if(a<=48||a>=210)continue
    let hi=i,lo=i
    for(const j of [i-1,i+1,i-w,i+w,i-w-1,i+w+1,i-w+1,i+w-1]){
      if(alpha[j]>alpha[hi])hi=j
      if(alpha[j]<alpha[lo])lo=j
    }
    if(alpha[hi]-alpha[lo]<22)continue
    let dot=0,norm=0
    for(let c=0;c<3;c++){
      const diff=d[4*hi+c]-d[4*lo+c]
      dot+=diff*(d[4*i+c]-d[4*lo+c])
      norm+=diff*diff
    }
    if(norm>960)out[i]=a+clamp((dot/norm-.5)*72,-34,34)
  }
  return out
}
function enhance(image,options){
  const fine=nativeEdges(image,options)
  retouch(image,options)
  const {scene,originX=0,originY=0,fullWidth=image.width,fullHeight=image.height}=options
  if(!scene)return image
  const {matte,shadow,plate,flip,light,side,edge,crop=0}=scene
  const {width:w,height:h,data:d}=plate
  const pixels=image.data
  // Leave circular props round on portrait frames. Extend the lower,
  // prop-free textile instead of stretching the moon or teddy bear.
  const aspect=fullWidth/fullHeight
  const propHeight=.49*Math.min(1,aspect)
  const verticalCrop=Math.min(.45,Math.max(0,1-1/aspect))
  for(let y=0;y<image.height;y++){
    const v=(originY+y+.5)/fullHeight
    const offset=v<propHeight?v*.49/propHeight:.49+(v-propHeight)*.51/(1-propHeight)
    const by=clamp((scene.fitted?v:offset*(1-verticalCrop))*h-.5,0,h-1),row=Math.floor(by),dy=by-row
    const down=row<h-1?w*4:0
    for(let x=0;x<image.width;x++){
      const u=(originX+x+.5)/fullWidth
      const coverage=fine?fine[y*image.width+x]:sampleLayer(matte,u,v)
      const t=clamp((coverage+edge-68)/124,0,1)
      if(t===1)continue
      const a=t*t*(3-2*t)
      const bx=clamp((crop+(flip?1-u:u)*(1-2*crop))*w-.5,0,w-1),col=Math.floor(bx),dx=bx-col
      const right=col<w-1?4:0
      const density=sampleLayer(shadow,clamp(u-side*.008,0,1),Math.max(0,v-.011))/255
      const lighting=scene.lighting
      const contact=lighting?sampleLayer(shadow,u,Math.max(0,v-.003))/255:0
      const weight=lighting?.flat ? .09:.17*clamp((v-.52)*2.5,0,1)
      const shade=1-weight*contact*(1-contact)*3-(lighting?.close ? .12 : .40)*density*(matte.hd&&density>.7?1-.7*(1-a)*(density-.7)/.3:1)
      const j=4*(row*w+col),i=4*(y*image.width+x)
      for(let c=0;c<3;c++){
        const k=j+c
        const top=d[k]+dx*(d[k+right]-d[k])
        const bottom=d[k+down]+dx*(d[k+down+right]-d[k+down])
        const value=(top+dy*(bottom-top))*shade+light+(lighting?.exposure||0)+side*(.5-u)*(lighting?.strength||11)+(1-c)*(lighting?.warmth||0)
        pixels[i+c]=pixels[i+c]*a+(1-a)*clamp(value,0,255)
      }
      pixels[i+3]=255
      if(options.style==='mono'&&options.power)pixels[i]=pixels[i+1]=pixels[i+2]=luma(pixels,i)
    }
  }
  return image
}
