"""Run with the static site on port 3461. Only uses the synthetic test fixture."""
import os,io
from PIL import Image
from playwright.sync_api import sync_playwright
source=Image.open('tests/brim.jpg').crop((0,0,470,300)).convert('RGB')
buf=io.BytesIO()
source.save(buf,'PNG')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':390,'height':844})
 page.set_default_timeout(100000)
 errors=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.goto(os.getenv('PHOTO_URL','http://localhost:3461'))
 page.wait_for_function('active?.scanned&&!drawing')
 for fallback in [False,True]:
  if fallback:
   page.evaluate('stopMatting()')
   page.route('**/vendor/modnet.onnx',lambda r:r.abort())
  page.evaluate('window.previousPhoto=active')
  page.set_input_files('#files',{'name':'test.png','mimeType':'image/png','buffer':buf.getvalue()})
  page.wait_for_function('active!==window.previousPhoto&&active?.scanned&&!drawing')
  assert page.evaluate('!!active.plan.mask.hd')!=fallback
  page.click('[data-set=moon]')
  page.wait_for_function('!drawing')
  with page.expect_download() as d:page.click('#sceneSave')
  out=Image.open(d.value.path()).convert('RGB')
  assert out.size==source.size
  assert out.getpixel((232,172))==source.getpixel((232,172))
  if not fallback:
   out.save('/tmp/hd-matte.png')
   for p in [(80,155),(60,165),(175,265),(320,260),(310,285)]:
    assert out.getpixel(p)==source.getpixel(p),p
   for p in [(365,141),(366,222),(96,251)]:
    assert out.getpixel(p)!=source.getpixel(p),p
  print('PASS', 'offline fallback' if fallback else 'HD matte',flush=True)
 assert not errors,errors
