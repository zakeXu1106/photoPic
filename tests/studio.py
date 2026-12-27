import os, zipfile
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(viewport={'width':1280,'height':900})
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('dialog',lambda d:d.accept())
    t.goto(os.getenv('PHOTO_URL','http://localhost:8090'))
    t.wait_for_function('active?.scanned&&!drawing')
    t.screenshot(path='/tmp/desk.png')
    t.set_input_files('#files',['demo.jpg','poses.jpg','demo.jpg'])
    t.wait_for_function('photos.length===3&&active?.scanned&&!drawing')
    t.click('#cinema')
    t.wait_for_function('active.style==="cinema"&&!drawing')
    t.click('summary')
    t.locator('#dial-ev').press('End')
    t.wait_for_function('active.tune.ev===50&&!drawing')
    t.click('[data-page=library]')
    t.locator('#grid input').last.uncheck()
    t.click('[data-page=delivery]')
    t.click('#sync')
    assert t.evaluate('photos[1].tune.ev===50&&!photos[2].tune.ev')
    assert t.evaluate('photos[1].style==="cinema"&&photos[2].style==="natural"')
    t.set_viewport_size({'width':375,'height':812})
    t.screenshot(path='/tmp/set.png',full_page=True)
    with t.expect_download(timeout=60000) as dl:t.click('#pack')
    with zipfile.ZipFile(dl.value.path()) as z:
        assert len(z.namelist())==2
        for name in z.namelist():assert z.read(name)[:2]==b'\xff\xd8'
    t.locator('#grid button').nth(1).click()
    t.wait_for_function('active===photos[1]&&!drawing')
    t.click('#undo')
    assert t.evaluate('!active.tune.ev')
    assert not errors,errors
    print('PASS studio')
