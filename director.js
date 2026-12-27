'use strict'
// The only inputs to the text prompt are a curated theme, a composition
// summary and the user's optional description. Never send pixels or landmarks.
const concepts={
  comic:['漫画放学日','#ffb515','#258552',[0,1,2],'tangerine yellow comic studio, oversized soft-focus mischievous cartoon schoolboy doll in red and yellow, white puppy, forest green base and colorful sticker-like doodles'],
  twinkle:['星星来信','#38637e','#ffca39',[3,4,5],'matte petrol blue wall, dimensional butter-yellow rounded arch and a hanging embroidered smiling gold star, fluffy little clouds'],
  bus:['阳光校车','#79c8c4','#ffc329',[2,1,3],'mint playroom with a chunky yellow toy school bus, ivory clouds and a little white puppy'],
  rainbow:['彩虹棉花糖','#f4beb2','#fdf1cd',[6,4,1],'soft peach quilted fabric and handmade pastel fabric rainbows, little puffy clouds'],
  bear:['牛仔小熊','#cfdfec','#4778a3',[7,6,3],'blue gingham playroom, tiny seated teddy bear wearing denim overalls with golden buttons, honey-yellow star cushions'],
  orange:['橘子汽水','#ffdc80','#689e5b',[8,6,4],'citrus yellow and sage green, smiling mandarin plush with felt leaves, gingham picnic textile and tiny daisies']
}
function describeFrame({width:w,height:h,data},mask,faces){
  const face=faces.slice().sort((a,b)=>b.w*b.h-a.w*a.h)[0]
  const stats=[0,0,0,0,0],space=[0,0]
  let n=0
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
    const u=x/w,v=y/h
    const coverage=mask.alpha[Math.floor(v*mask.h)*mask.w+Math.floor(u*mask.w)]
    if(coverage<48&&v<.68)space[+(u>.5)]+=v<.34?3:1
    if(coverage<205||v<(face?face.y+.48*face.h:.38)||v>.89)continue
    const j=(y*w+x)*4,r=data[j],g=data[j+1],b=data[j+2]
    if(r>g&&g>b&&r-g>8&&r-g<58&&g-b<52&&r>110)continue
    n++
    if(r-g>48&&r-b>46)stats[0]++
    else if(r-b>43&&g-b>28)stats[1]++
    else if(b-r>14&&b>g+4)stats[2]++
    else if(g-r>16&&g-b>10)stats[3]++
    else stats[4]++
  }
  const [red,yellow,blue,green]=stats.map(x=>x/Math.max(n,1))
  const close=!!face&&(face.w>.43||face.h>.49)
  const side=space[0]>space[1]?'left':'right'
  const tone=red>.09&&yellow>.07?'红黄撞色':blue>.13?'蓝色系':red>.14?'红色系':yellow>.16?'暖黄色':green>.13?'绿色系':'柔和中性色'
  const idea=red>.09&&yellow>.07?'comic':blue>.13?(close?'twinkle':'bear'):green>.13?'orange':yellow>.16?'bus':close?'twinkle':'rainbow'
  return {tone,idea,side,close,aspect:w/h,pose:close?'面部特写':'半身或全身',w,h}
}
function poseHint(points,profile){
  if(!points||profile.close)return
  const shown=i=>points[i]?.visibility>.55
  profile.feet=[27,28,31,32].some(i=>shown(i)&&points[i].y<1&&points[i].y>0)
  if(!shown(11)||!shown(12))return
  const shoulder=(points[11].y+points[12].y)/2
  const raised=[15,16].find(i=>shown(i)&&points[i].y<shoulder)
  if(raised){
    profile.pose='抬手'
    profile.side=points[raised].x<.5?'right':'left'
  }
  else if(shown(23)&&shown(24)){
    const hip=(points[23].x+points[24].x)/2
    const tilt=Math.abs(hip-(points[11].x+points[12].x)/2)
    profile.pose=tilt>.17?'侧倾':'正面躯干'
  }
}
function artPrompt(profile,id,detail){
  const {side,close,pose,tone,aspect}=profile
  return ['One photorealistic EMPTY children’s photography studio backdrop plate, '+(aspect<.85?'vertical':aspect>1.18?'horizontal':'square')+'.',
    concepts[id][4]+'.',detail,
    'Match this clothing palette: '+tone+'. The foreground subject will be composited later ('+pose+').',
    'Keep central area and lower center quiet. Position the main prop in the '+side+' outer margin. '+(close?'Very close crop, one softly lit plush accent centered in the upper outer sixth, no text, gentle lens blur.':'One large softly defocused prop in the upper outer quarter, crisp miniature stickers near the opposite edge and a low prop box at floor level.'),
    'Soft window key light, realistic prop shadows, clean saturated colors, high-end playful photography. Background only. No humans, faces of real people, limbs, clothing on a person, placeholders, text, captions or watermarks.'].join(' ')
}
if(typeof module!=='undefined')module.exports={describeFrame,poseHint,artPrompt,concepts}
