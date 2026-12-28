"""Test real model detection with a synthetic margin, including downloaded pixels."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(viewport={'width':375,'height':812},has_touch=True)
    errors=[]
    t.on('pageerror',lambda error:errors.append(error))
    t.goto(os.getenv("PHOTO_URL","http://localhost:8090"))
    t.click('#tryDemo')
    t.wait_for_function("active?.scanned")
    t.evaluate("""async ()=>{
      const c=document.createElement('canvas')
      c.width=c.height=2048
      const ctx=c.getContext('2d')
      ctx.fillStyle='#e0e0e0';ctx.fillRect(0,0,2048,2048)
      ctx.drawImage(before,250,250,1548,1548)
      ctx.fillStyle='#203040'
      ctx.fillRect(112,496,40,40)
      ctx.fillRect(1880,496,32,32)
      await load([new File([await new Promise(r=>c.toBlob(r))],'spots.png',{type:'image/png'})])
    }""")
    t.wait_for_function("active?.scanned && !drawing")
    print(t.evaluate("active.plan.candidates?.map(c=>[c.l,c.t])"))
    assert t.is_enabled('#clutter')
    t.click('#reset')
    t.click('#clutter')
    assert t.is_disabled('#apply')
    t.locator('#choices input').first.check()
    t.click('#keep')
    assert t.evaluate('active.patches.length')==0
    t.click('#clutter')
    t.locator('#choices input').first.check()
    t.click('#apply')
    t.wait_for_function("!drawing")
    assert t.evaluate('active.patches.length')==1
    t.click('#undo')
    assert t.evaluate('active.patches.length')==0
    t.click('#redo')
    t.wait_for_function("!drawing")
    # Circle the right-hand spot on a mobile viewport. The middle of the
    # sample should be rejected by the real face/foreground safety mask.
    session=t.context.new_cdp_session(t)
    def circle(x,y,r):
        from math import cos,sin,pi
        box=t.locator('#trace').bounding_box()
        for i in range(25):
            a=i*pi/12
            pt={'x':box['x']+box['width']*(x+r*cos(a))/2048,
                'y':box['y']+box['height']*(y+r*sin(a))/2048}
            session.send('Input.dispatchTouchEvent',{'type':'touchStart' if i==0 else 'touchMove','touchPoints':[pt]})
        session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        t.wait_for_timeout(100)
    t.click('#lasso')
    circle(1024,990,70)
    assert t.is_disabled('#accept') and '人物' in t.inner_text('#traceHint'), t.inner_text('#traceHint')
    t.check('#allowPeople')
    circle(1024,990,70)
    assert t.is_enabled('#accept'),t.inner_text('#traceHint')
    t.once('dialog',lambda d:d.dismiss())
    t.click('#accept')
    assert t.evaluate('active.patches.length')==1
    t.uncheck('#allowPeople')
    assert t.is_disabled('#accept')
    circle(1896,512,55)
    assert t.is_enabled('#accept'),t.inner_text('#traceHint')
    t.click('#inspect')
    assert t.is_disabled('#accept')
    t.click('.close')
    assert t.evaluate('active.patches.length')==1
    t.click('#lasso')
    circle(1896,512,55)
    t.click('#accept')
    t.wait_for_function('!drawing')
    assert t.evaluate('active.patches.length')==2
    t.click('#lasso')
    t.click('#restoreManual')
    assert t.evaluate('active.patches.length===1 && !active.patches[0].manual')
    t.click('#undo')
    t.click('#clutter')
    t.locator('#choices input').first.uncheck()
    t.click('#apply')
    t.wait_for_function('!drawing')
    assert t.evaluate('active.patches.length===1 && active.patches[0].manual')
    with t.expect_download() as d:t.click('#save')
    t.set_input_files('#files',d.value.path())
    t.wait_for_function('active?.url && !importing && active.scanned && !drawing')
    colors=t.evaluate("""()=>[132,1896].map(x=>before.getContext('2d').getImageData(x*1280/2048,322,1,1).data[0])""")
    assert colors[0]<70 and colors[1]>200,colors
    assert not errors,errors
    print('PASS: candidate selection, cancel, undo, redo and selective PNG export')
