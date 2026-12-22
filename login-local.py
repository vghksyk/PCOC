# Run from project root after npm run build. Requires Playwright Python and Chromium. No requests leave the browser.
import os
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
root=Path('dist')
cfg=(root/'config.js').read_text().replace('https://vghksyk.github.io/PCOC/redirect.html','https://localhost/PCOC/redirect.html')
verified=cfg.replace("approvedHome: ''","approvedHome: 'https://localhost/PCOC/'").replace("activeListId: ''","activeListId: '00000000-0000-4000-8000-000000000009'").replace("wardVerified: false","wardVerified: true")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'))
 for version in ['incomplete','verified','missing','bad','wrong','bridge','login-ok','verified-login']:
  page=b.new_page(service_workers='block')
  page.set_default_timeout(4200)
  errors=[];external=[];assets=[];api=[]
  page.on('pageerror',lambda e:errors.append(str(e)[:75]))
  def local(r):
   loc=urlparse(r.request.url)
   if loc.netloc!='localhost' or not loc.path.startswith('/PCOC/'):
    external.append(loc.netloc);r.abort();return
   f=root/(loc.path[6:] or 'index.html')
   assets.append(f.name)
   if f.name=='config.js':
    if version=='missing':r.fulfill(status=404);return
    body={'bad':"window.PCOC_CONFIG=;;;","verified":verified,"verified-login":verified,"wrong":cfg.replace('redirect.html','other.html')}.get(version,cfg)
    r.fulfill(body=body,content_type='application/javascript');return
   r.fulfill(path=f)
  page.route('**/*',local)
  if version in ('login-ok','verified-login'):
   page.add_init_script("""window.fetch=async(url,opt)=>{window.api=(window.api||[]).concat([opt?.method || 'GET']);return new Response('{"value":[]}')};""")
   from subprocess import check_output
   js=check_output(['node','--input-type=module','-e',"""import {build} from 'esbuild'; import {readFileSync} from 'node:fs';
   const src=readFileSync('src/graph-integration.js','utf8').replace(/import .*? from '@azure\\/msal-browser';/, `class InteractionRequiredAuthError extends Error{}
   class PublicClientApplication{
    async initialize(){} async handleRedirectPromise(){return {account:{tenantId:cfg.tenantId,username:'EXAMPLE'}}}
    setActiveAccount(a){this.account=a}getActiveAccount(){return this.account}
    async acquireTokenSilent(){return {accessToken:'dummy'}}
   }`);
   const b=await build({stdin:{contents:src,resolveDir:process.cwd()+'/src'},bundle:true,format:'iife',write:false});process.stdout.write(b.outputFiles[0].text)"""]).decode()
   def mockmain(r):
    h=(root/'index.html').read_text();i=h.rindex('<script>/*! Microsoft MSAL');h=h[:i]+'<script>'+js+'</script></body></html>';assets.append('index.html');r.fulfill(body=h,content_type='text/html')
   page.route('https://localhost/PCOC/',mockmain)
  page.goto('https://localhost/PCOC/'+('redirect.html' if version=='bridge' else ''))
  if version=='bridge':
   page.wait_for_selector('h2')
   assert 'empty_response' in page.inner_text('body') and not external
   print('PASS',version,assets);page.close();continue
  page.wait_for_function("window.PCOC_START.failed||window.PCOC_START.stage==='ready'")
  tip=page.inner_text('#authMessage')
  print(version,tip,page.is_disabled('#loginBtn'),errors,external,assets)
  assert not external and assets==['index.html','config.js']
  if version!='verified-login':assert page.is_hidden('#pcocApp')
  if version=='incomplete':assert '登入模組已就緒' in tip and not page.is_disabled('#loginBtn') and 'W01' in page.inner_text('#wardInfo')
  if version=='verified':assert '尚未登入' in tip and not page.is_disabled('#loginBtn')
  if version in ['missing','bad']:assert 'P02' in tip and page.is_disabled('#loginBtn')
  if version=='wrong':assert 'P06' in tip and page.is_disabled('#loginBtn')
  if version=='login-ok':assert '登入回呼成功' in tip and page.evaluate('window.api||[]')==[] and page.is_visible('#probeLogout')
  if version=='verified-login':
   page.wait_for_selector('.bed')
   assert page.locator('.bed').count()==19 and page.evaluate('window.api')==['GET']
  if version!='bad':assert not errors
  page.close()
 b.close()
