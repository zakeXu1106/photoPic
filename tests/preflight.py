"""Inject a flagged region into a browser fixture to exercise the delivery gate."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':390,'height':844})
 t.set_default_timeout(90000)
 t.goto(os.environ.get('PHOTO_URL','http://localhost:3992'))
 t.wait_for_function('active?.scanned&&!drawing')
 t.evaluate("""()=>{
  const plan=active.plan, evidence=new Uint8Array(plan.mask.alpha.length)
  evidence.fill(2)
  plan.audit={evidence}
  masks.delete(plan)
 }""")
 t.click('[data-set=moon]')
 t.wait_for_function('active.set&&!drawing')
 assert t.is_visible('#reviewRisk')
 for key in ['save','share','sceneSave','poster','proofSheet']:
  assert t.is_disabled('#'+key),key
 assert t.evaluate('!settings(active).scene')
 t.click('#reviewRisk')
 assert '红色' in t.inner_text('#brushTip')
 t.click('.close')
 t.click('#noSet')
 t.wait_for_function('!active.set&&!drawing')
 assert t.is_enabled('#save')
 print('PASS')
