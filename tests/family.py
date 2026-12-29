"""Real browser upload and PNG export on synthetic fixtures. Run from repo root."""
import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

import io
directory=Path(os.getenv("FAMILY_OUT","/tmp/fnew"))
directory.mkdir(exist_ok=True)
def fixture(i):
 if i==12:return Path("tests/edges/scene0.jpg")
 image=Image.open("tests/edges/family.png" if i>=13 else "poses.jpg")
 cols=2 if i>=13 else 4
 size=image.width//cols
 y,x=divmod(i-13 if i>=13 else i,cols)
 buf=io.BytesIO()
 image.crop((x*size,y*size,(x+1)*size,(y+1)*size)).save(buf,"PNG")
 return {"name":f"{i}.png","mimeType":"image/png","buffer":buf.getvalue()}
# Original coordinates. Foreground checks include fingers, temples,
# supporting arms, shoulder fabric and feet, background checks include bedding.
probes={
 3: ([(206,118),(255,207),(214,290),(65,312)],[(25,36),(340,58)]),
 9: ([(151,109),(260,156),(176,202),(195,254)],[(32,28),(339,21)]),
 10: ([(125,132),(200,197),(240,90),(148,296)],[(12,20),(342,36)]),
 11: ([(238,79),(139,141),(270,198),(199,306)],[(33,116),(140,280)]),
 5: ([(210,50),(272,216),(204,132),(201,221),(180,197),(245,254)],[(18,48),(38,107)]),
 12: ([(126,170),(166,164),(130,345),(405,180)],[(149,178),(64,555)]),
 13: ([(324,210),(92,360),(543,471),(482,333),(545,334),(370,460),(138,597),(199,611),(199,618)],[(82,84),(577,230)]),
 14: ([(207,142),(490,308),(298,417),(398,571)],[(564,74),(609,576)]),
 15: ([(305,113),(206,151),(402,150),(287,337),(348,586)],[(135,118),(497,270),(472,467)]),
 16: ([(309,164),(62,343),(478,258),(588,222),(319,38)],[(65,107),(559,367)])
}
def check(i,source,out):
 fg,bg=probes[i]
 return [p for p in fg+bg if (source.getpixel(p)==out.getpixel(p))!=(p in fg)]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844})
 t.set_default_timeout(95000)
 errors=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.goto(os.getenv('PHOTO_URL','http://localhost:3471'))
 t.wait_for_function('active?.scanned&&!drawing')
 for i in [13,5,15,16,3,9,10,11,12,14]:
  file=fixture(i)
  source=Image.open(io.BytesIO(file["buffer"]) if isinstance(file,dict) else file).convert("RGB")
  t.evaluate('window.prev=active')
  t.set_input_files('#files',file)
  t.wait_for_function('active!==window.prev&&active?.scanned&&!drawing')
  print(i,t.evaluate('[active.plan.faces?.length,active.plan.mask?.hd,active.plan.fingers?.length,active.plan.audit?.restored,active.plan.mask&&subjectLayers(active.plan).issue]'),flush=True)
  assert t.evaluate('active.plan.mask&&!subjectLayers(active.plan).issue'),i
  for pro in (range(15)):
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
   file_out=directory/f'{i}-{pro}.png'
   d.value.save_as(file_out)
   out=Image.open(file_out).convert('RGB')
   assert out.size==source.size
   errors.extend((i,pro,p) for p in check(i,source,out))
   print(i,pro,flush=True)
 assert not errors,errors
