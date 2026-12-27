import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=browser.new_page(viewport={'width':390,'height':844})
    errors=[]
    t.on('pageerror',lambda e:errors.append(e))
    t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
    t.wait_for_function('active?.scanned')
    t.evaluate("""async()=>{
      const img=new Image()
      img.src='poses.jpg'
      await img.decode()
      const c=document.createElement('canvas')
      c.width=c.height=320
      c.getContext('2d').drawImage(img,0,0,362,362,0,0,320,320)
      window.stream=c.captureStream(10)
      navigator.mediaDevices.getUserMedia=async()=>stream
      window.spoken=[]
      speechSynthesis.speak=m=>spoken.push(m.text)
      window.pitch=beta=>window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta,gamma:0}))
    }""")
    t.click('#tips')
    t.click('#snap')
    t.click('#voice')
    t.evaluate('pitch(70)')
    t.wait_for_function("spoken.some(s=>s.includes('向下倾'))")
    assert not t.evaluate("spoken.some(s=>s.includes('可以拍照'))")
    t.evaluate('pitch(15)')
    t.wait_for_selector('#camStatus.ready')
    assert t.evaluate("spoken.filter(s=>s.includes('可以拍照')).length===1")
    t.click('.close')
    t.wait_for_function("stream.getTracks()[0].readyState==='ended'")
    assert not errors,errors
    print('PASS: pose inference on sample, pitch correction, stable spoken cue, cleanup')
