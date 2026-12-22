import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const strip=s=>s.replace(/^import .*$/gm,'').replace(/^export /gm,'');
let source=read('index.html');
let config=read('public/config.js').replace(/^  (?:clientId|tenantId|redirectUri|siteId|listId|graphScope):.*$/gm,'');
let ui=strip(read('src/graph-integration.js'));
function cut(a,b,r=''){
 const i=ui.indexOf(a),j=ui.indexOf(b,i);
 if(i<0||j<i)throw new Error(a);
 ui=ui.slice(0,i)+r+ui.slice(j);
}
cut('function configurationIssues()', 'function updateUploadButton()', 'function configurationIssues(){return []}\n');
cut('function signedIn(', 'function makeGraphFields');
cut('async function graphToken()', 'async function submitToSharePoint()', "async function graphToken(){return 'offline'}\n");
ui=ui.replace('graphStore(cfg)','demo.store').replace('itemsUrl(cfg)',"'local'").replace('await fetch(endpoint','await demo.post(endpoint')
.replace('已成功新增至 SharePoint！','模擬新增成功，僅保留於本頁。').replace('✓ 已上傳 SharePoint','✓ 已模擬儲存').replace('initializeAuth();',`
function switchAccount(name){
  currentAccount=window.PCOC_AUTH_ACCOUNT={username:name,localAccountId:name};
  accountText.textContent=name;
  authGate.hidden=true;app.hidden=false;visits.home();
}
el('logoutBtn').onclick=()=>{
 if(!window.PCOC_UPLOAD_UNCERTAIN&&confirm('切換示範護理師，未儲存的內容會清除。'))switchAccount(currentAccount.username==='護理師 A'?'護理師 B':'護理師 A');
};
el('sample').onclick=()=>{if(demo.seed()){visits.home().then(()=>el('metrics').querySelector('button')?.click())}};
window.PCOC_START.stage='ready';switchAccount('護理師 A');`);
const parts=[read('src/ward.js'),'class LookupError extends Error {}',read('src/visits.js'),read('src/visit-form.js'),read('src/board.js'),read('scripts/demo-adapter.js'),ui];
const code=parts.map(strip).join('\n');
source=source.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">`)
.replace('<link rel="stylesheet" href="./ward.css">',()=>'<style>'+read('ward.css')+'</style>')
.replace('<script src="./date-time.js"></script>',()=>'<script>'+read('public/date-time.js')+'</script>')
.replace('<script src="./config.js?v=202"></script>',()=>'<script>'+config+'</script>')
.replace('<script type="module" src="/src/graph-integration.js"></script>',()=>'<script>(()=>{'+code+'})();</script>')
.replace('>登出</button>','>切換人員</button>')
.replace('<div id="metrics"', '<div class="demo-note"><b>離線示範</b>　限填虛構資料，重新整理即清空。</div><div id="metrics"')
.replace('<div class="ward-tools">','<div class="ward-tools"><button id="sample" class="outline">載入範例</button>')
.replace('病歷號</label>','病歷號（示範限填虛構號碼）</label>').replace('輸入或掃描病歷號','例如 000917，限虛構號碼').replace('按下方按鈕才會真正新增一筆獨立評估','本頁只會模擬儲存，無法跨裝置共用').replace('5CI 床位看板｜PCOC','5CI 床位看板｜PCOC 離線示範')
.replace('確認並上傳 SharePoint','模擬儲存').replaceAll('SharePoint','示範清單').replaceAll('上傳','儲存').replaceAll('奇美 M365','示範');
if(/graph.microsoft.com|login.microsoftonline.com|github.io|sharepoint.com|\bfetch\(/i.test(source))throw new Error('Network reference');
writeFileSync('5ci.html',source);
