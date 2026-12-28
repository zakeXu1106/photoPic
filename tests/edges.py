"""Real browser upload and PNG export on synthetic fixtures. Run from repo root."""
import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

# Foreground pixels must survive both bright and dark sets. Background
# probes include gaps between fingers, toes, the brim and the old duvet.
samples=[
 ([(126,170),(166,164),(200,185),(130,345),(215,312),(294,535),(405,180),(466,567)],[(149,178),(185,167),(64,555)]),
 ([(147,470),(410,570),(162,550),(320,465),(89,489),(530,464),(459,549)],[(280,571),(360,562),(321,544)]),
 ([(60,250),(116,257),(175,197),(572,251),(76,235),(130,333),(181,219),(526,346)],[(265,44),(550,405),(61,145)]),
 ([(165,186),(167,197),(124,122),(159,116),(186,149),(113,283),(296,100),(294,111),(298,119)],[(198,184),(204,150),(208,163),(199,312)])]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844})
 t.set_default_timeout(95000)
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:3471'))
 t.wait_for_function('active?.scanned&&!drawing')
 for i,(fg,bg) in enumerate(samples):
  file=Path(f'tests/edges/scene{i}.jpg')
  source=Image.open(file).convert('RGB')
  t.evaluate('window.prev=active')
  t.set_input_files('#files',file)
  t.wait_for_function('active!==window.prev&&active?.scanned&&!drawing')
  assert t.evaluate('active.plan.mask?.hd'),i
  for pro in (range(15) if os.getenv('ALL_TEMPLATES') else [2,1]):
   if pro<6:
    t.locator('#proGrid button').nth(pro).click()
    t.wait_for_function(f'active.set?.pro==={pro}&&!drawing')
   elif pro<9:
    name=['honey','moon','berry'][pro-6]
    t.click('[data-set='+name+']')
    t.wait_for_function(f'active.set?.id==="{name}"&&!drawing')
   else:
    button=t.locator('#themeGrid button').nth(pro-9)
    idea=button.get_attribute('data-idea')
    button.click()
    t.click('#variants button:first-child')
    t.wait_for_function(f'active.set?.idea==="{idea}"&&!drawing')
   with t.expect_download() as d:t.click('#sceneSave')
   file_out=Path(f'/tmp/result{i}-{pro}.png')
   d.value.save_as(file_out)
   out=Image.open(file_out).convert('RGB')
   assert out.size==source.size
   for p in fg+bg:
    if (source.getpixel(p)==out.getpixel(p))!=(p in fg):
     errors.append((i,pro,p))
   print(i,pro,errors,flush=True)
 assert not errors,errors
