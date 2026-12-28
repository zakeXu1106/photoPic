"""Local portrait and file delivery checks against the static H5 server."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 375, 'height': 812}, has_touch=True)
    errors, external = [], []
    page.on('pageerror', lambda error: errors.append(error))
    page.on('request', lambda req: external.append(req.url) if
            req.method != 'GET' or not req.url.startswith(('http://localhost:8090/', 'blob:', 'data:')) else None)
    page.goto('http://localhost:8090')
    page.click('#tryDemo')
    page.wait_for_function('active?.plan.mask && !drawing')
    assert page.evaluate('active.plan.faces.length') == 1
    assert page.evaluate("active.plan.zones.count === 1 && active.plan.zones.eyes.alpha.some(Boolean)")
    assert page.is_enabled("#dial-eyes") and page.is_enabled("#dial-bg")
    assert page.is_checked('#protect')
    page.check('#clean')
    page.click('#undo')
    assert not page.is_checked('#clean')
    page.click('#redo')
    assert page.is_checked('#clean')
    page.check('#blur')
    page.wait_for_function('!drawing')
    assert page.evaluate('!!active.plan.softened')
    page.click('#detail')
    page.wait_for_selector('#compareCrop canvas')
    assert page.locator('#compareCrop canvas').count() == 2
    page.click('.close')
    page.select_option('#format','jpg')
    with page.expect_download() as d:
        page.click('#save')
    data = Path(d.value.path()).read_bytes()
    assert data[:2] == b'\xff\xd8' and d.value.suggested_filename.endswith('.jpg')
    page.evaluate('Object.defineProperty(navigator,"share",{value:undefined,configurable:true})')
    page.click('#share')
    page.wait_for_selector('#download')
    assert page.is_hidden('#native')
    assert '1254 × 1254' in page.inner_text('#fileInfo')
    with page.expect_download() as download:
        page.click('#download')
    assert Path(download.value.path()).read_bytes() == data
    page.click('.close')
    page.evaluate("""() => {
      Object.defineProperty(navigator,'canShare',{value:({files})=>files.length===1})
      Object.defineProperty(navigator,'share',{value:async ({files})=>{
        window.shared=[files[0].type,files[0].size,navigator.userActivation.isActive]
      }})
    }""")
    page.select_option('#format','small')
    page.click('#share')
    page.click('#native')
    mime, size, activated = page.evaluate('window.shared')
    assert mime == 'image/jpeg' and size>0 and activated
    page.click('.close')
    # A 2:1 source must be reduced without changing aspect ratio.
    page.evaluate('''async () => {
        const canvas=document.createElement('canvas')
        canvas.width=2400;canvas.height=1200
        const ctx=canvas.getContext('2d')
        ctx.fillStyle='#bcad98';ctx.fillRect(0,0,2400,1200)
        const blob=await new Promise(r=>canvas.toBlob(r))
        await load([new File([blob],'wide.png',{type:'image/png'})])
    }''')
    page.click('#share')
    page.wait_for_selector('#download')
    assert '1600 × 800' in page.inner_text('#fileInfo')
    assert page.is_disabled('#clean')
    page.click('.close')
    assert not external,external
    assert not errors,errors
    print('PASS: local models, protection, cleaning, undo, crop, JPEG, fallback download, simulated Web Share')
    page.route('**/vendor/*',lambda route:route.abort())
    page.reload()
    page.click('#tryDemo')
    page.wait_for_function('active?.failed && !drawing')
    assert page.is_disabled('#clean') and page.is_enabled('#save')
    print('PASS: unavailable model fallback')
