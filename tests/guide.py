import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-fake-device-for-media-stream'])
    t=b.new_page(viewport={'width':375,'height':812},permissions=['camera'])
    t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
    t.click('#tips')
    t.screenshot(path='/tmp/guide.png')
    for age in ['百天','半岁']:
        t.get_by_text(age,exact=True).first.click()
        for n in range(6):
            t.locator('#examples button').nth(n).click()
            assert t.locator('#view ellipse').count()
    t.click('#snap')
    t.wait_for_function("document.getElementById('snap').textContent==='拍照'",timeout=8000)
    t.evaluate("window.track=document.querySelector('video').srcObject.getVideoTracks()[0]")
    t.click('#snap')
    assert t.evaluate("track.readyState==='ended'")
    t.click('#back')
    t.wait_for_function("document.getElementById('snap').textContent==='拍照'")
    t.click('#snap')
    t.click('#snap')
    t.wait_for_function('active && !active.demo && !importing')
    assert t.evaluate("before.width===before.height")
    print('PASS')
