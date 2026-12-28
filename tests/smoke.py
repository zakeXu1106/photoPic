from tempfile import TemporaryDirectory
tmp=TemporaryDirectory()
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 errors=[]
 t.on('pageerror',lambda error: errors.append(error))
 t.goto('http://localhost:8090')
 t.click('#tryDemo')
 t.wait_for_function("document.querySelector('#amount').value==='75%'",timeout=5000)
 for width in [320,375,390,430,768,1300]:
  t.set_viewport_size({'width':width,'height':844})
  assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
 t.set_viewport_size({'width':390,'height':844})
 session=t.context.new_cdp_session(t)
 for kind,x in [('touchStart',180),('touchMove',245),('touchMove',300),('touchEnd',None)]:
  session.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':205}] if x else []})
 assert int(t.input_value('#slider'))>70
 t.touchscreen.tap(182,200)
 session.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':180,'y':205}]})
 t.wait_for_selector('#frame.holding',timeout=2000)
 session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
 assert not t.locator('#frame.holding').count()
 for kind,offset in [('touchStart',30),('touchMove',65),('touchMove',90),('touchEnd',0)]:
  pts=[{'x':185+sign*offset,'y':204,'id':i} for i,sign in enumerate([-1,1])]
  session.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':pts if offset else []})
 assert t.evaluate('zoom>1')
 t.click('#zoom')
 assert t.evaluate('zoom===1')
 t.screenshot(path=tmp.name+'/mobile.png')
 t.set_viewport_size({'width':1300,'height':850})
 t.screenshot(path=tmp.name+'/web.png')
 t.set_viewport_size({'width':375,'height':812})
 t.set_input_files('#files',['demo.jpg',tmp.name+'/mobile.png','README.md'])
 t.wait_for_selector('#thumbs button')
 t.locator('#thumbs button').last.click()
 t.wait_for_function("document.querySelector('#after').width===390")
 t.click('#reset')
 eq="before.toDataURL()===after.toDataURL()"
 assert t.evaluate(eq)
 t.click('#auto')
 t.wait_for_function("!document.querySelector('#poster').disabled")
 assert not t.evaluate(eq)
 t.click('#warm')
 for selector,name in [('#save','photo'),('#export','poster')]:
  if name=='poster':
   t.click('#poster')
   t.select_option('#age',index=1)
   t.select_option('#layout',index=1)
   t.fill('#nickname','小芽')
  with t.expect_download() as d:t.click(selector)
  d.value.save_as(tmp.name+'/'+name+'.png')
  from struct import unpack
  with open(tmp.name+'/'+name+'.png','rb') as image:
   assert unpack('>II',image.read(24)[16:])==((390,844) if name=='photo' else (1440,1920))
 t.wait_for_selector('#modal',state='hidden')
 t.on('dialog',lambda dialog: dialog.accept())
 t.click('#clear')
 t.wait_for_function("document.querySelector('#count').textContent.includes('AI')")
 # Browser-generated large photo with luminance gradient and a fine detail band.
 t.evaluate("""async () => {
   const c=document.createElement('canvas')
   c.width=4032;c.height=3024
   const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,4032,0)
   g.addColorStop(0,'#333');g.addColorStop(1,'#eee')
   ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height)
   ctx.fillStyle='#444';ctx.fillRect(0,255,c.width,1)
   const file=new File([await new Promise(r=>c.toBlob(r))],'large.png',{type:'image/png'})
   await load([file])
 }""")
 t.click('#cream')
 t.wait_for_function("!document.querySelector('#poster').disabled")
 assert t.evaluate('before.width===1280')
 with t.expect_download(timeout=30000) as d:t.click('#save')
 with open(d.value.path(),'rb') as image:
  assert unpack('>II',image.read(24)[16:])==(4032,3024)
 # Compare the exported seam to an independent one-pass rendering of the same rows.
 from base64 import b64encode
 png=b64encode(d.value.path().read_bytes()).decode()
 assert t.evaluate("""async data=>{
   const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
   ctx.canvas.width=64;ctx.canvas.height=8
   const img=new Image()
   img.src=active.url
   await img.decode()
   ctx.drawImage(img,-100,-252)
   const ref=enhance(ctx.getImageData(0,0,64,8),settings(active)).data
   img.src='data:image/png;base64,'+data
   await img.decode()
   ctx.drawImage(img,-100,-252)
   const actual=ctx.getImageData(0,0,64,8).data
   return ref.every((value,i)=>i<256||i>=1792||i%256<4||i%256>=252||value===actual[i])
 }""",png)
 assert not errors,errors
 print('PASS')
