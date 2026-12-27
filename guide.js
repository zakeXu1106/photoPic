'use strict'
;(()=>{
// Name, positioning, camera, cue, subject guides in a square 100-unit frame.
const poses=[
 ['平躺全身','宝宝仰卧在平整地垫上，左侧窗户拉一层纱帘。','从侧上方俯拍，头脚各留一指宽。','双手握稳手机，别悬在宝宝脸上方。',[[50,50,26,46]]],
 ['小手握指','家长伸一根干净手指，等宝宝自己握住。','从手背一侧靠近，把小手放在中央。','窗光从左侧照亮指节，不要拉扯手指。',[[48,46,33,27]]],
 ['熟睡时刻','宝宝仰卧在平坦坚实的空婴儿床里。','站在床侧斜向下拍，头放在上三分线。','用窗边散射光，不开闪光灯，不为摆拍翻动宝宝。',[[50,53,30,42]]],
 ['怀里的对视','家长坐稳，托住宝宝头颈和身体。','请另一人平视拍摄，两张脸沿对角线排列。','家长面向左侧窗光，低头看看宝宝。',[[45,24,20,23],[78,57,17,18]]],
 ['小脚丫','让宝宝仰卧，穿上柔软小袜子。','从脚边俯拍，把双脚放在两个圈里。','左侧光照出针织纹理，等双脚自然靠近。',[[29,57,18,25],[70,57,18,25]]],
 ['窗边侧脸','家长抱稳宝宝，脸朝向明亮的左侧。','镜头和眼睛同高，视线前方留白。','避开直射阳光，等眼睛里出现窗光。',[[58,40,34,39]]],
 ['坐姿微笑','家长坐稳，让宝宝靠在怀里，双手扶住躯干。','镜头降到眼睛高度，脸在画面上方。','柔光从左侧来，轻声逗笑。不能稳坐就改抱姿。',[[50,26,20,23]]],
 ['趴趴抬头','仅在宝宝清醒、能自主抬头时趴在平整地垫上。','手机贴近地面平拍，留出两只小手。','左侧窗光，另一位成人贴身看护，累了立即停。',[[44,40,26,27]]],
 ['伸手够玩具','宝宝仰卧，家长从侧面拿稳大号软玩具。','从侧上方拍，脸在左下，玩具在右上。','左侧柔光，等小手伸出。玩具避开口鼻。',[[21,61,19,20],[55,24,18,18]]],
 ['亲子贴贴','家长抱稳宝宝，托好头颈，轻轻靠近。','请另一人从侧面平拍，双眼尽量在同一高度。','两人一起朝向窗光，保持口鼻通畅。',[[39,32,24,25],[78,48,19,19]]],
 ['三人合影','父母坐近，稳稳抱住宝宝，三张脸排成三角形。','请另一人平视拍摄，头顶留白。','面向大窗，确认每个人的脸都有光。',[[24,30,19,22],[64,22,18,21],[53,55,16,19]]],
 ['留白纪念照','宝宝仰卧在浅色地垫上，身体放在画面右侧。','从侧上方俯拍，左边留给纪念文字。','窗光从左侧来，双手握稳手机并避开脸部上方。',[[65,50,29,44]]]
]
let index=0
$('tips').onclick=()=>{
 const dialog=$('modal')
 show('拍照指引',`<div id="shoot">
 <div id="ages"><button>百天</button><button>半岁</button></div>
 <div id="examples"></div>
 <div class="row"><strong id="poseName"></strong><span id="poseNum"></span></div>
 <div id="view"><div class="example"></div><video muted playsinline autoplay hidden></video><canvas hidden></canvas><svg viewBox="0 0 100 100"></svg></div>
 <button id="voice" hidden>开启语音</button><div id="steps"></div><div id="camStatus" role="status"></div>
 <div id="buttons"><button id="back"></button><button class="primary" id="snap"></button></div>
 <button id="existing">已有照片，直接导入</button></div>`)
 const view=$('view'),video=view.querySelector('video'),shot=view.querySelector('canvas')
 const overlay=view.querySelector('svg'),sample=view.querySelector('.example')
 let coach,stream,stage,request=0
 function stop(){
   request++
   coach?.stop()
   coach=null
   stream?.getTracks().forEach(track=>track.stop())
   stream=null
   video.srcObject=null
 }
 function display(mode,notice=''){
   stage=mode
   const browse=mode==='browse',review=mode==='review'
   $('examples').hidden=$('ages').hidden=!browse
   $('existing').hidden=!browse
   $('voice').hidden=mode!=='live'
   $('steps').hidden=!browse
   sample.hidden=!browse
   video.hidden=browse||review
   shot.hidden=!review
   overlay.style.display=review?'none':'block'
   $('snap').disabled=mode==='waiting'
   $('snap').textContent={browse:'照着拍',waiting:'相机启动中…',live:'拍照',review:'使用照片去精修'}[mode]
   $('back').textContent=browse?'下一张':review?'重拍':'返回示范'
   $('camStatus').textContent=notice
   dialog.scrollTop=0
 }
 function pick(i){
   index=i
   const base=i<6?0:6
   const [name,place,angle,cue,circles]=poses[i]
   const position=n=>(n%4)*100/3+'% '+Math.floor(n/4)*50+'%'
   Array.from($('ages').children).forEach((button,k)=>{
     button.setAttribute('aria-pressed',k*6===base)
     button.onclick=()=>pick(k*6)
   })
   $('examples').replaceChildren()
   for(let n=base;n<base+6;n++){
     const button=document.createElement('button')
     button.className='example'
     button.style.backgroundPosition=position(n)
     button.setAttribute('aria-label',poses[n][0])
     button.setAttribute('aria-pressed',n===i)
     button.onclick=()=>pick(n)
     $('examples').append(button)
   }
   sample.style.backgroundPosition=position(i)
   $('poseName').textContent=name
   $('poseNum').textContent='AI 示范 · '+(i-base+1)+' / 6'
   overlay.innerHTML='<path d="M33 0V100 M67 0V100 M0 33H100 M0 67H100" opacity=".42"/>'+circles.map(([x,y,rx,ry])=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" stroke-dasharray="2 1"/>`).join('')
   $('steps').innerHTML=[place,angle,cue].map((v,k)=>'<div><span>'+['摆姿','机位','提示'][k]+'</span>'+v+'</div>').join('')
   display('browse','点「照着拍」启用相机。允许方向传感器后可提示俯仰角，照片留在本机。')
 }
 async function start(){
   const token=++request
   display('waiting')
   coach=createCoach(video,$('camStatus'),$('voice'))
   if(typeof window.DeviceOrientationEvent?.requestPermission==='function'){
     DeviceOrientationEvent.requestPermission().catch(()=>{})
   }
   try{
     const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1920}},audio:false})
     if(token!==request||!dialog.open){result.getTracks().forEach(t=>t.stop());return}
     stream=result
     video.srcObject=result
     await video.play()
     if(token===request){
       display('live')
       coach.start(index,poses[index][4])
     }
   }catch{
     if(token!==request)return
     stop()
     display('browse','无法开启相机，请允许相机权限，或用系统相机拍好后导入。')
   }
 }
 $('back').onclick=()=>{
   if(stage==='browse')pick(index%6===5?index-5:index+1)
   else if(stage==='review')start()
   else{stop();pick(index)}
 }
 $('snap').onclick=()=>{
   if(stage==='browse')return start()
   if(stage==='live'){
     const w=video.videoWidth,h=video.videoHeight,s=Math.min(w,h)
     if(!s)return
     shot.width=shot.height=s
     shot.getContext('2d').drawImage(video,(w-s)/2,(h-s)/2,s,s,0,0,s,s)
     stop()
     display('review','仅保留方形取景范围。')
   }else if(stage==='review'){
     if(importing)return
     if(active&&!active.demo&&!confirm('使用这张照片会替换当前编辑，继续吗？'))return
     $('snap').disabled=true
     const token=request
     shot.toBlob(blob=>{
       if(token!==request)return
       if(!blob){display('review','生成失败，请重试');return}
       $('age').selectedIndex=index<6?0:1
       dialog.close()
       load([new File([blob],'photoPic.jpg',{type:blob.type})])
     },'image/jpeg',.96)
   }
 }
 $('existing').onclick=()=>{dialog.close();$('upload').click()}
 const hide=()=>{if(document.hidden&&['waiting','live'].includes(stage)){stop();pick(index)}}
 document.addEventListener('visibilitychange',hide)
 dialog.addEventListener('close',()=>{
   stop()
   document.removeEventListener('visibilitychange',hide)
   $('info').replaceChildren()
 },{once:true})
 pick(index)
}
})()
