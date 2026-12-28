from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
 t=b.new_page(viewport={'width':375,'height':812},has_touch=True)
 t.on('pageerror',lambda e:print(e))
 t.route("**/vendor/*",lambda route:route.abort())
 t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
 t.click('#tryDemo')
 t.wait_for_function('active?.scanned&&!drawing')
 t.evaluate("""async()=>{const c=document.createElement('canvas');c.width=900;c.height=600;const ctx=c.getContext('2d');ctx.fillStyle='#eeeedc';ctx.fillRect(0,0,900,600);ctx.fillStyle='red';ctx.fillRect(185,170,25,30);await load([new File([await new Promise(r=>c.toBlob(r))],'test.png')])}""")
 t.wait_for_function('active?.scanned&&!drawing')
 assert t.is_enabled('#lasso')
 t.click('#lasso')
 box=t.locator('#trace').bounding_box()
 from math import cos,sin,pi
 for i in range(25):
  a=i*pi/12
  t.mouse.move(box['x']+(198+35*cos(a))*box['width']/900,box['y']+(185+35*sin(a))*box['height']/600)
  if i==0:t.mouse.down()
 t.mouse.up()
 assert t.is_enabled('#accept'),t.inner_text('#traceHint')
 t.once('dialog',lambda d:d.accept())
 t.click('#accept')
 t.wait_for_function('!drawing')
 assert t.evaluate("after.getContext('2d').getImageData(195,185,1,1).data[1]>160")
 t.click('#undo')
 assert t.evaluate('!active.patches.length')
 print('PASS landscape')
