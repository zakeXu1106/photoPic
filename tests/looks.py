"""Exercise the eight presets against the same locally analyzed portrait."""
import os, base64
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(viewport={'width':375,'height':812})
    errors=[]
    t.on('pageerror',lambda error:errors.append(str(error)))
    t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
    t.wait_for_function('active?.plan.zones && !drawing',timeout=60000)
    buttons=t.locator('#libraryLooks button')
    assert buttons.count()==8
    assert t.evaluate('document.documentElement.scrollWidth<=375')
    for i,btn in enumerate(buttons.all()):
        btn.click()
        t.wait_for_function('!drawing')
        assert btn.get_attribute('aria-pressed')=='true'
        assert btn.inner_text() in t.inner_text('#lookNote')
        data=t.evaluate("bitmap(after,180).toDataURL().split(',')[1]")
        with open('/tmp/photopic-look%d.png'%i,'wb') as file:
            file.write(base64.b64decode(data))
    assert t.evaluate('''()=>{
      const data=after.getContext('2d').getImageData(0,0,after.width,after.height).data
      for(let i=0;i<data.length;i+=4)if(data[i]!==data[i+1]||data[i]!==data[i+2])return false
      return true
    }''')
    t.click('#undo')
    assert t.get_attribute('#woods','aria-pressed')=='true'
    assert not errors,errors
    print('PASS: mobile looks, mono, undo')
