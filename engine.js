'use strict'
// All decisions use a common analysis bitmap, independent of output scale.
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const luma = (d, i) => (54*d[i] + 183*d[i+1] + 19*d[i+2] + 128) >> 8

function diagnose({data, width, height}) {
  const histogram = new Uint32Array(256)
  const gray = [0, 0, 0]
  let count=0, candidates=0, texture=0, noise=0, flat=0, samples=0
  const stride=width*4
  for(let i=0; i<data.length; i+=4) {
    if(data[i+3]<220) continue
    const y=luma(data,i)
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
  const exposure=mixed?0:clamp((clamp(mid,108,170)-mid)*.49,-25,37)
  const shadows=mixed?32:lo<56 && mid<150?12:0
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
  return {scene,actions,warning,gains,exposure,shadows,highlights,contrast,noisy,soft,mid}
}

// Shared luminance curve preserves RGB differences. Taper at black/white.
function enhance(image,{plan,style,power}) {
  if(!power)return image
  const {data,width}=image
  const {exposure,shadows,highlights,contrast,gains,mid,noisy,soft}=plan
  const strength=power/75
  const cream=style==='cream', warm=style==='warm'
  const tint=warm?[8,1,-9]:cream?[4,1,-3]:[0,0,0]
  const curve=new Float32Array(256*3)
  for(let y=0;y<256;y++) {
    const t=y/255, envelope=4*t*(1-t)
    const shadow=shadows*clamp((162-y)/100,0,1)
    const highlight=highlights*clamp((y-150)/75,0,1)
    let shift=exposure+shadow-highlight+(y-mid)*contrast
    if(cream)shift+=.14*(166-y)
    if(style==='natural')shift+=.045*(y-105)+3
    for(let c=0;c<3;c++)curve[y*3+c]=strength*envelope*(shift+gains[c]+tint[c])
  }
  const src=noisy||soft?data.slice():data
  const stride=width*4
  for(let i=0;i<src.length;i+=4) {
    const y=luma(src,i)
    const interior=src!==data && i>=stride && i<src.length-stride && i%stride && i%stride<stride-4
    for(let c=0;c<3;c++) {
      const j=i+c, x=src[j]
      let detail=0
      if(interior) {
        const residual=x-(src[j-4]+src[j+4]+src[j-stride]+src[j+stride])*.25
        // Smooth small residuals only. Bound edge sharpening to avoid halos.
        if(noisy && Math.abs(residual)<20) detail=-.42*residual
        else if(soft)detail=clamp(.28*residual,-4,4)
      }
      const delta=curve[y*3+c]+strength*detail
      data[j]=x+delta*Math.min(1,(delta>0?255-x:x)/48)
    }
  }
  return image
}
if(typeof module!=='undefined')module.exports={diagnose,enhance}
