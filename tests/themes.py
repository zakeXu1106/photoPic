import os, base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':375,'height':812},has_touch=True)
 t.set_default_timeout(65000)
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
 t.click('#tryDemo')
 t.check('#persist')
 t.wait_for_function('active?.plan.mask&&!drawing')
 for name in ['honey','moon','berry']:
  t.click('[data-set='+name+']')
  t.wait_for_function('!drawing')
  assert t.evaluate("""()=>{
    const region=c=>c.getContext('2d').getImageData(510,415,220,216).data
    const a=region(before),b=region(after)
    return a.every((x,i)=>x===b[i])&&before.toDataURL()!==after.toDataURL()
  }""")
  open('/tmp/'+name+'-web.jpg','wb').write(base64.b64decode(t.evaluate("bitmap(after,410).toDataURL('image/jpeg',.94).split(',')[1]")))
 t.screenshot(path='/tmp/webphone.jpg')
 with t.expect_download() as d:t.click('#sceneSave')
 assert d.value.path().read_bytes()[:4]==b'\x89PNG'
 t.set_input_files('#files','demo.jpg')
 t.wait_for_function('active?.scanned&&!active.demo&&!drawing')
 assert t.evaluate("""()=>{
   const mask={w:256,h:256,alpha:new Uint8Array(256*256)}
   mask.alpha.fill(255,170*256)
   const points=[{x:.5,y:.7}]
   for(const x of [.2,.32,.5,.68,.8])
     for(const y of [.5,.4,.3,.2])points.push({x,y})
   const plan={...active.plan,mask,faces:[],fingers:[points]}
   for(const id of ['honey','moon','berry']){
     const scene=composeSet(plan,{id,light:0,edge:0,flip:false},[])
     if(sampleLayer(scene.matte,.5,.2)<200||sampleLayer(scene.matte,.59,.22)>50)return false
   }
   return sampleLayer(subjectLayers(plan,[{keep:false,size:.16,xy:[[.5,.18],[.5,.24]]}]).matte,.5,.2)<50
 }""")
 t.click('[data-set=moon]')
 t.wait_for_function('!drawing')
 open('/tmp/reimport.jpg','wb').write(base64.b64decode(t.evaluate("bitmap(after,410).toDataURL('image/jpeg',.94).split(',')[1]")))
 assert not errors,errors
 print('PASS themes')
 t.click('#maskEdit')
 pad=t.locator('#brushPad')
 pad.scroll_into_view_if_needed()
 pad.tap(position={'x':18,'y':18})
 t.click('#doneMarks')
 t.wait_for_function("active.brush?.length===1&&!drawing&&document.querySelector('#saved').textContent.includes('已自动')")
 t.reload()
 t.wait_for_function('active?.scanned&&active.set?.id==="moon"&&!drawing')
 assert t.evaluate('active.brush.length===1')
 t.click('#undo')
 assert t.evaluate('!active.brush?.length')
 t.click('#noSet')
 assert t.evaluate('!active.set')
 assert not errors,errors
 print('PASS paint, reload and undo')
