import os,base64
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844})
 t.set_default_timeout(80000)
 errors=[]
 t.on('pageerror',lambda e:(errors.append(str(e)),print(e)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:3432'))
 t.wait_for_function('active?.scanned&&!drawing')
 t.click('#proAuto')
 t.wait_for_function('active.set?.pro!=null&&!drawing')
 print('auto',t.inner_text('#proNote'),flush=True)
 for i in range(6):
  t.locator('#proGrid button').nth(i).click()
  t.wait_for_function('active.set?.pro==='+str(i)+'&&!drawing')
  seen=set()
  for mode in ['close','half','full']:
   t.select_option('#framing',mode)
   t.wait_for_function(f"active.set.framing==='{mode}'&&!drawing")
   assert t.evaluate("""()=>{
    const region=c=>c.getContext('2d').getImageData(510,415,220,216).data
    const a=region(before),b=region(after)
    return a.every((x,i)=>x===b[i])&&active.power===0
   }""")
   data=t.evaluate("bitmap(after,220).toDataURL('image/jpeg',.95).split(',')[1]")
   seen.add(data)
   open(f'/tmp/set{i}{mode}.jpg','wb').write(base64.b64decode(data))
  assert len(seen)==3
  print('PASS',i,flush=True)
 with t.expect_download() as d:t.click('#sceneSave')
 assert d.value.path().read_bytes()[:4]==b'\x89PNG'
 assert not errors,errors
