import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':1366,'height':768})
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:4011'))
 for w,h in [(1366,768),(1024,680),(1440,900)]:
  t.set_viewport_size({'width':w,'height':h})
  for key in ['shoot','creativePanel','faceStatus','format','upload']:
   t.click('[data-jump='+key+']',timeout=5000)
   assert t.evaluate("""id=>{
    const node=document.getElementById(id),r=node.getBoundingClientRect()
    const rail=document.getElementById('rail').getBoundingClientRect()
    return r.top>=rail.bottom-1&&r.top<innerHeight&&getComputedStyle(document.getElementById('proStudio')).position==='static'&&scrollY===0
   }""",key),(key,w)
  assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors
 t.wait_for_function('active?.scanned&&!drawing',timeout=95000)
 t.click('[data-jump=shoot]')
 t.click('#proGrid button:nth-child(3)')
 t.wait_for_function('active.set?.pro===2&&!drawing')
 t.screenshot(path='/tmp/rail.png')
 t.click('[data-jump=format]')
 assert t.evaluate("getComputedStyle(document.querySelector('#proNote')).position==='static'")
 assert t.is_enabled('#save')
 print('PASS sidebar')
