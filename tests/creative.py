import os,base64
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':375,'height':812})
 t.set_default_timeout(60000)
 errors=[]
 t.on('pageerror',lambda e: (errors.append(str(e)),print(e,flush=True)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:3297'))
 t.wait_for_function("active?.plan.profile&&!drawing")
 print(t.evaluate('active.plan.profile'),flush=True)
 t.select_option('#idea','comic')
 t.click('#createSet')
 t.wait_for_selector('#variants canvas')
 assert t.locator('#variants canvas').count()==4
 t.click('#variants button:first-child')
 t.wait_for_function('!drawing')
 print(t.evaluate('active.plan.profile'),flush=True)
 open('/tmp/new.jpg','wb').write(base64.b64decode(t.evaluate("bitmap(after,400).toDataURL('image/jpeg',.95).split(',')[1]")))
 assert t.evaluate("""()=>{
 const region=c=>c.getContext('2d').getImageData(510,415,220,216).data
 const a=region(before),b=region(after)
 return a.every((x,i)=>x===b[i])&&before.toDataURL()!==after.toDataURL()
 }""")
 with t.expect_download() as d:t.click('#sceneSave')
 assert d.value.path().read_bytes()[:4]==b'\x89PNG'
 assert t.evaluate('!window.puter')
 t.route('https://**/*',lambda r:r.abort())
 t.click('#online')
 t.click('#cloudStart')
 t.wait_for_function('!!window.puter?.ai')
 print('SDK loaded',t.inner_text('#cloudStart'),flush=True)
 t.click('.close')
 t.evaluate("""()=>{puter.auth.isSignedIn=()=>true;puter.ai.txt2img=async opts=>{window.testOpts=opts;const im=new Image();im.src='themes/berry.jpg';await im.decode();return im}}""")
 t.click('#online')
 t.fill('#artNote','白色云朵')
 t.click('#cloudStart')
 t.wait_for_function("document.querySelector('#cloudStart').textContent.includes('确认消耗')")
 t.click('#cloudStart')
 t.wait_for_selector('#cloudStatus canvas')
 assert t.evaluate("Object.keys(testOpts).sort().join(',')==='prompt,quality,size'&&testOpts.prompt.includes('白色云朵')")
 t.click('#cloudStart')
 t.wait_for_function('active.set?.frame&&!drawing')
 assert t.evaluate('active.set.frame.width===1440')
 assert not errors,errors
 print('PASS local and mocked provider flow')
