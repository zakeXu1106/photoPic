"""Exercise touch entry, local privacy defaults and a large synthetic upload."""
import os, io
from PIL import Image
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 errors=[]
 t.on('pageerror',lambda e: errors.append(str(e)))
 t.set_default_timeout(120000)
 t.goto(os.getenv('PHOTO_URL','http://localhost:3479'))
 t.wait_for_selector('#chooseFirst')
 assert not t.is_checked('#rememberFirst')
 assert not t.evaluate('performance.getEntriesByType("resource").some(x=>/wasm|onnx|themes\\//.test(x.name))')
 print('Home bytes',t.evaluate('performance.getEntriesByType("resource").reduce((a,x)=>a+x.transferSize,0)'),flush=True)
 t.screenshot(path='/tmp/home2.png')
 t.tap('#startAlbum')
 t.tap('#backEdit')
 t.tap('#startGuide')
 t.wait_for_selector('#examples button')
 t.tap('.close')
 buf=io.BytesIO()
 original=Image.open('tests/edges/scene2.jpg').convert('RGB').resize((2048,2048))
 original.save(buf,'PNG')
 with t.expect_file_chooser() as f:t.tap('#chooseFirst')
 f.value.set_files({'name':'lace.png','mimeType':'image/png','buffer':buf.getvalue()})
 t.wait_for_function('active?.scanned&&!drawing')
 assert not t.is_checked('#persist')
 print(t.evaluate('[active.plan.mask?.hd,active.plan.mask?.w,document.body.scrollWidth]'),flush=True)
 assert t.evaluate('active.plan.mask?.hd&&active.plan.mask.w===1792&&document.body.scrollWidth<=390')
 t.tap('[data-tool=shoot]')
 t.tap('#proGrid button:nth-child(3)')
 t.wait_for_function('active?.set?.pro===2&&!drawing')
 t.screenshot(path='/tmp/pro2.png')
 t.tap('[data-tool=format]')
 with t.expect_download() as d:t.tap('#save')
 out=Image.open(d.value.path()).convert('RGB')
 assert out.size==original.size
 for pt in [(1024,1024),(200,820),(1860,820)]:
  assert out.getpixel(pt)==original.getpixel(pt),pt
 assert out.getpixel((40,40))!=original.getpixel((40,40))
 assert not errors,errors
 print('PASS touch export')
