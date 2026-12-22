/**
 * PCOC V2.0.2 — Microsoft 365 delegated login + SharePoint scoped visit lookup and append-only assessment writes.
 * No client secret; no local PHI storage; no automatic writes upon assessment preview.
 * SharePoint internal names, permissions and destination must be verified by hospital IT.
 */
import { PublicClientApplication, InteractionRequiredAuthError } from '@azure/msal-browser';

import { setupVisits } from './board.js';
import { itemsUrl, LookupError, graphStore } from './store.js';

const cfg = window.PCOC_CONFIG || {};
const authGate = document.getElementById('authGate');
const loginBtn = document.getElementById('loginBtn');
const loginMessage = document.getElementById('authMessage');
const app = document.getElementById('pcocApp');
const accountText = document.getElementById('signedInAccount');
const uploadBtn = document.getElementById('spUploadBtn');
const uploadState = document.getElementById('spUploadState');
const review = document.getElementById('reviewConfirmed');
const statusBadge = document.getElementById('statusBadge');

let pca = null;
let currentAccount = null;
let isUploading = false;
window.PCOC_PENDING = null;
window.PCOC_UPLOAD_COMPLETE = false;
window.PCOC_UPLOAD_UNCERTAIN = false;
window.PCOC_AUTH_ACCOUNT = null;

function showMessage(msg) { loginMessage.textContent = msg; }
function setUploadMessage(msg, kind='normal') {
  uploadState.textContent = msg;
  uploadState.style.color = kind==='error'?'#a54545':kind==='success'?'#24786b':'#1f2b2a';
  updateUploadButton();
}
function configurationIssues() {
  const problems = [];
  if (!cfg.clientId || !cfg.tenantId || !cfg.redirectUri) problems.push('尚未提供 Entra App / Redirect URI 設定');
  if (!cfg.siteId || !cfg.listId) problems.push('尚未填入 SharePoint Site ID / List ID');
  if (cfg.includeTitle !== true) problems.push('需設定 Title = case_id（includeTitle: true）');
  if (cfg.fieldMappingVerified !== true) problems.push('SharePoint 欄位 Internal Name / 資料型態尚未核對完成');
  if (cfg.recordIdNonUniqueVerified !== true) problems.push('record_id 仍須取消 SharePoint 唯一值限制');
  if (cfg.assessmentIdUniqueVerified !== true) problems.push('assessment_id 尚未確認唯一值設定');
  if (cfg.encounterIdDateTimeVerified !== true) problems.push('encounter_id 的 SharePoint DateTime（含時間）設定尚未核對');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cfg.activeListId)||cfg.activeListId===cfg.listId||cfg.wardVerified!==true)problems.push('請先完成 5CI 收案主檔與欄位驗收');
  if(!cfg.approvedHome||cfg.approvedHome!==location.origin+location.pathname.replace(/index\.html$/,'')||location.protocol!=='https:')problems.push('尚未設定核准的部署網址');
  if(cfg.testOnly===true || ['visit_key','shift_key','bed_no'].some(key=>cfg.fieldMap?.[key]!==key))problems.push('請核對 V2 的 config.js 及三個新增欄位');
  return problems;
}
function updateUploadButton() {
  uploadBtn.disabled = !currentAccount || !window.PCOC_PENDING || !review.checked ||
    isUploading || window.PCOC_UPLOAD_COMPLETE || window.PCOC_UPLOAD_UNCERTAIN || configurationIssues().length>0;
}
window.PCOC_prepareUpload = () => {
  if (window.PCOC_UPLOAD_UNCERTAIN) {
    review.checked=false;
    setUploadMessage('上一筆上傳結果不明，請先依 assessment_id 查核，勿重新預覽或重送。','error');
    return;
  }
  review.checked = false;
  setUploadMessage(configurationIssues().length ?
    '已產生本次評估預覽，但尚未上傳。\n設定未完成：'+configurationIssues().join('；') :
    '尚未上傳。請核對護理問題／措施後勾選確認，再按正式上傳。');
};
window.PCOC_invalidateDraft = () => {
  if (window.PCOC_UPLOAD_COMPLETE) return;
  review.checked=false;
  window.PCOC_PENDING=null;
  setUploadMessage('本次評估內容已變更，請重新按「完成評估」產生新預覽。');
};
window.PCOC_markEdited = () => {
  if (!window.PCOC_UPLOAD_COMPLETE) {
    review.checked=false;
    setUploadMessage('建議護理問題／措施已調整；請重新核對後再勾選確認。');
  }
};
window.PCOC_resetUpload = () => {
  protectForm();
  review.checked=false;
  setUploadMessage('尚未上傳：請先完成新的評估。');
  statusBadge.textContent='預覽';
};

const visits=setupVisits(graphStore(cfg),graphToken,()=>!!currentAccount && !isUploading && !configurationIssues().length);
window.PCOC_VISIT=visits;
// Do not allow changes during a POST or to a finalized assessment.
function protectForm() {
  const locked=isUploading || window.PCOC_UPLOAD_COMPLETE || window.PCOC_UPLOAD_UNCERTAIN;
  document.getElementById('return').disabled=isUploading;
  document.getElementById('reset').disabled=locked;
  document.getElementById('logoutBtn').disabled=isUploading;
  document.getElementById('finish').disabled=locked;
  for(const box of document.querySelectorAll('main > :not(#summary),#problemSuggestions,#measureSuggestions')){
    box.inert=locked && !(box.id==='caseCard' && window.PCOC_UPLOAD_COMPLETE && !isUploading);
  }
  review.disabled=locked;
}
review.addEventListener('change',updateUploadButton);
function signedIn(account) {
  if(configurationIssues().length){showMessage(configurationIssues().join('。'));return}
  if(account.tenantId?.toLowerCase()!==cfg.tenantId.toLowerCase()){
    showMessage('請使用院方授權的帳號。');return;
  }
  currentAccount=account;
  window.PCOC_AUTH_ACCOUNT=account;
  accountText.textContent=account.username || '奇美 M365 使用者';
  app.hidden=false;visits.home();
  authGate.hidden=true;
  updateUploadButton();
  if (configurationIssues().length) {
    document.getElementById('caseSource').textContent='設定未完成，無法查詢。'+configurationIssues().join('、');
    setUploadMessage('尚無法上傳：'+configurationIssues().join('；'));
  }
}
function handleAuthError(err) {
  // Avoid dumping token, claims, or signed-in account details into the UI.
  const code = err?.errorCode || err?.code || 'auth_error';
  showMessage('登入未完成（'+code+'）。請資訊室確認 Client ID、SPA Redirect URI 與 Graph 委託授權。');
}
const start=window.PCOC_START;
const probeLogout=document.getElementById('probeLogout');
const oidcOnly=configurationIssues().length>0;
const expectedHome=location.origin+location.pathname.replace(/index\.html$/,'');
function stopInit(text){
  start.stage='ready';loginBtn.disabled=true;showMessage(text);
}
async function initializeAuth() {
  if(start.failed)return;
  const validId=x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
  if(!validId(cfg.clientId)||!validId(cfg.tenantId)||!cfg.redirectUri)
    return stopInit('[P02] 未載入完整的 config.js。請確認檔案與首頁同層，並核對應用程式及租用戶識別碼。');
  if(location.protocol!=='https:' || cfg.redirectUri!==expectedHome+'redirect.html' || (cfg.approvedHome && cfg.approvedHome!==expectedHome))
    return stopInit('[P06] 網址與設定不符。請由已登錄的 HTTPS 首頁進入，核對 config.js 及登入回呼。');
  if(!window.isSecureContext || !window.crypto?.subtle || !window.crypto?.randomUUID)
    return stopInit('[P07] 此環境無法啟動登入。請使用支援安全連線的新版瀏覽器。');
  if(oidcOnly){
    const info=document.getElementById('wardInfo');
    info.hidden=false;
    info.textContent='[W01] 床位看板尚未啟用，暫停讀寫 SharePoint。\n'+configurationIssues().join('。')+'。';
    loginBtn.textContent='僅測試 Microsoft 365 登入';
  }
  showMessage('正在初始化 Microsoft 365…');
  try {
    pca = new PublicClientApplication({
      auth:{
        clientId:cfg.clientId,
        authority:`https://login.microsoftonline.com/${cfg.tenantId}`,
        redirectUri:cfg.redirectUri,
        navigateToLoginRequestUrl:true
      },
      cache:{cacheLocation:'sessionStorage'},
      system:{loggerOptions:{piiLoggingEnabled:false}}
    });
    await pca.initialize();
    const response=await pca.handleRedirectPromise();
    if (response?.account) pca.setActiveAccount(response.account);
    const account=pca.getActiveAccount() || pca.getAllAccounts().find(a=>a.tenantId?.toLowerCase()===cfg.tenantId.toLowerCase());
    start.stage='ready';
    if(account && oidcOnly){
      if(account.tenantId?.toLowerCase()!==cfg.tenantId.toLowerCase()){
        showMessage('帳號與院方租用戶不符，請登出後再試。');
      }else{
        showMessage(response?.account?'Microsoft 365 登入回呼成功。看板尚未啟用。':'已找到院方登入工作階段。要重新測試回呼，請先登出。');
      }
      loginBtn.hidden=true;probeLogout.hidden=false;
      probeLogout.onclick=async()=>{
        probeLogout.disabled=true;
        try{await pca.logoutRedirect({account,postLogoutRedirectUri:expectedHome})}
        catch{showMessage('登出未完成，請關閉共用瀏覽器視窗。');probeLogout.disabled=false}
      };
      return;
    }
    if(account){
      pca.setActiveAccount(account);
      signedIn(account);
    }else{
      showMessage(oidcOnly?'登入模組已就緒。現在可單獨測試奇美帳號登入。':'尚未登入。請使用已獲 SharePoint 權限的奇美 M365 帳號。');
    }
    loginBtn.disabled=false;
  }catch(err){
    const code=String(err?.errorCode||err?.name||'init_error').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,50);
    stopInit('[P08] 登入初始化或回呼失敗（'+code+'）。請關閉此分頁，再從首頁重新開啟。');
  }
}
loginBtn.addEventListener('click',async()=>{
  if (!pca||start.failed||start.stage!=='ready') return;
  loginBtn.disabled=true;
  showMessage('正在轉往 Microsoft 365 登入頁…');
  try{
    await pca.loginRedirect({scopes:oidcOnly?['openid','profile']:[cfg.graphScope||'Sites.Selected']});
  }catch(err){handleAuthError(err);loginBtn.disabled=false;}
});
document.getElementById('logoutBtn').addEventListener('click',async()=>{
  if (!pca || !currentAccount)return;
  window.PCOC_PENDING=null;
  window.PCOC_AUTH_ACCOUNT=null;
  window.PCOC_UPLOAD_COMPLETE=false;
  const account=currentAccount;
  currentAccount=null;
  visits.dispose();
  app.hidden=true;
  authGate.hidden=false;
  showMessage('正在登出…');
  try {await pca.logoutRedirect({account,postLogoutRedirectUri:window.location.origin+window.location.pathname});}
  catch(_) {loginBtn.disabled=true;showMessage('登出未完成，請關閉瀏覽器或通知資訊室。');}
});

function makeGraphFields(draft) {
  const fields={};
  const expected=Object.keys(draft);
  const mapping=cfg.fieldMap||{};
  const unmapped=expected.filter(key=>!mapping[key]);
  if (unmapped.length) throw new Error('尚未對應 SharePoint 欄位：'+unmapped.join(', '));
  const numbers=new Set(cfg.numberFields||[]);
  const dateTimes=new Set(cfg.dateTimeFields||[]);
  const used=new Set();
  for (const [key,value] of Object.entries(draft)) {
    const target=mapping[key];
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(target)) throw new Error('欄位 Internal Name 不合法：'+key);
    if (used.has(target))throw new Error('SharePoint 欄位重複映射：'+target);
    used.add(target);
    // Absence is not 0. Omit scores that were not assessed.
    if (value===null || value===undefined || value==='') continue;
    if (numbers.has(key)) {
      const n=Number(value);
      if (!Number.isFinite(n))throw new Error('欄位必須為數字：'+key);
      fields[target]=n;
    } else if (dateTimes.has(key)) {
      if (!window.PCOC_TIME.isTaipeiISO(value)) {
        throw new Error('日期時間欄位需為台灣時間 ISO 8601（含 +08:00）：'+key);
      }
      // 保留 +08:00，讓 Graph 明確取得台灣時間；SharePoint 可自行正規化底層儲存。
      fields[target]=value;
    } else {
      fields[target]=String(value);
    }
  }
  // Title 是同一病歷號 case_id，不是 assessment_id 或登入者。
  if (cfg.includeTitle === true) fields[cfg.titleInternalName||'Title']=draft.case_id;
  return fields;
}
async function graphToken() {
  const scopes=[cfg.graphScope||'Sites.Selected'];
  try {
    const result=await pca.acquireTokenSilent({scopes,account:currentAccount});
    return result.accessToken;
  } catch(err) {
    if (err instanceof InteractionRequiredAuthError || ['interaction_required','consent_required','login_required'].includes(err?.errorCode)) {
      setUploadMessage('需要 Microsoft 365 再次驗證；登入完成後請重新核對本次資料。');
      window.PCOC_PENDING=null;
      await pca.acquireTokenRedirect({scopes,account:currentAccount});
      return null;
    }
    throw err;
  }
}
async function submitToSharePoint() {
  if (isUploading || window.PCOC_UPLOAD_COMPLETE || window.PCOC_UPLOAD_UNCERTAIN)return;
  if (configurationIssues().length) {setUploadMessage('尚未設定完成：'+configurationIssues().join('；'),'error');return;}
  if (!currentAccount || !window.PCOC_PENDING || !review.checked)return;
  const draft=window.PCOC_PENDING;
  // Identity is bound to the currently signed-in M365 account, not a manually edited input.
  if (!currentAccount.username || draft.record_id !== currentAccount.username.trim().toLowerCase()) {
    setUploadMessage('評估者帳號與目前登入者不一致；請重新完成評估。','error');return;
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draft.assessment_id||'')) {
    setUploadMessage('缺少有效的 assessment_id，請重新完成評估。','error');return;
  }
  if (!draft.case_id) {setUploadMessage('缺少病歷號。','error');return;}
  if (!draft.encounter_id || !window.PCOC_TIME.isTaipeiISO(draft.encounter_id)) {
    setUploadMessage('住院時間格式錯誤，請重新完成評估。','error');return;
  }
  if (Date.parse(draft.encounter_id) > Date.now()+5*60*1000) {setUploadMessage('住院時間不可晚於目前時間。','error');return;}
  // Persisted data is intentionally prohibited in this prototype.
  isUploading=true; protectForm();updateUploadButton();setUploadMessage('正在核對住院資料…');
  let requestStarted=false;
  try {
    const token=await graphToken();
    if (!token) return;
    await visits.verify(draft,token);
    if(window.PCOC_PENDING!==draft || !review.checked || !currentAccount)throw new LookupError('評估內容已改變，請重新確認。');
    setUploadMessage('正在新增本次評估…');
    // saved_at: 台灣時間 +08:00；SharePoint Created 為伺服器端可信時間。
    draft._submissionTimestamp = window.PCOC_TIME.now();
    draft.saved_at = draft._submissionTimestamp;
    const fields=makeGraphFields(Object.fromEntries(Object.entries(draft).filter(([k])=>!k.startsWith('_'))));
    // Only predefined Microsoft Graph origin; no tokens or data sent to arbitrary URL.
    const endpoint=itemsUrl(cfg);
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),25000);
    let resp;
    try {
      requestStarted=true;
      resp=await fetch(endpoint,{
        method:'POST',redirect:'error',
        headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
        body:JSON.stringify({fields}),
        signal:controller.signal,
        cache:'no-store',
        credentials:'omit'
      });
    } finally {clearTimeout(timeout);}
    const result=await resp.json().catch(()=>({}));
    if (!resp.ok) {
      const code=result?.error?.code || 'graph_error';
      const serverMessage=String(result?.error?.message||'');
      const possibleDuplicate=[400,409].includes(resp.status) && /duplicate|unique|already exists|重複|唯一/i.test(serverMessage);
      if (possibleDuplicate) {
        window.PCOC_UPLOAD_UNCERTAIN=true;
        setUploadMessage(`可能已有相同 assessment_id 的紀錄（HTTP ${resp.status}，${code}）。請先在 SharePoint 查核「${draft.assessment_id}」，勿重送。`,'error');
        return;
      }
      const itHint=resp.status===403?'缺少 Delegated 寫入權限／指定站台授權／使用者 List 權限':
        resp.status===401?'Token 無效或已過期':resp.status===400?'欄位 Internal Name 或資料型態可能不符':
        resp.status===404?'Site ID 或 List ID 不正確':'請資訊室查核 Graph API 回應';
      // Gateway error can occur after an item has already been created; don't blindly retry.
      if (resp.status>=500 || resp.status===429) {
        window.PCOC_UPLOAD_UNCERTAIN=true;
        setUploadMessage(`上傳結果不確定（HTTP ${resp.status}，${code}）。請先依 assessment_id「${draft.assessment_id}」查核是否已新增，避免重複寫入。`,'error');
      } else {
        setUploadMessage(`未成功新增（HTTP ${resp.status}，${code}）。${itHint}；請修正設定後再測試。`,'error');
      }
      return;
    }
    if (!result?.id) {
      window.PCOC_UPLOAD_UNCERTAIN=true;
      setUploadMessage(`Graph 已回應成功，但缺少 List item ID。請依 assessment_id「${draft.assessment_id}」確認，勿直接重送。`,'error');
      return;
    }
    window.PCOC_UPLOAD_COMPLETE=true;
    review.checked=false;
    document.getElementById('finish').disabled=true;
    document.querySelectorAll('#editor input,#editor select').forEach(el=>{if(el.id!=='nursingRecordPreview')el.disabled=true;});
    setUploadMessage(`已成功新增至 SharePoint！\nList Item ID：${result.id}\nAssessment ID：${draft.assessment_id}\n登入評估者（record_id）：${draft.record_id}\n5CI ${draft.bed_no} 床\n此頁尚未與 HIS 連線，護理紀錄仍須人工確認後複製。`,'success');
    statusBadge.textContent='✓ 已上傳 SharePoint';
    document.getElementById('return').textContent='完成，返回看板';
  } catch(err) {
    if(requestStarted){
      window.PCOC_UPLOAD_UNCERTAIN=true;
      setUploadMessage(`送出後發生網路／逾時錯誤，無法確認是否已寫入。請先用 assessment_id「${draft.assessment_id}」在 SharePoint 查核，勿直接重送。`,'error');
    } else {
      review.checked=false;
      setUploadMessage(err instanceof LookupError?'尚未送出。'+err.message:'尚未送出，請核對登入、網路與欄位設定。','error');
    }
  } finally {isUploading=false;protectForm();updateUploadButton();}
}

uploadBtn.addEventListener('click',submitToSharePoint);
// If case, score context, or unit changes after preview, block sending stale snapshot.
document.addEventListener('change',e=>{
  if (!window.PCOC_PENDING || window.PCOC_UPLOAD_COMPLETE)return;
  const el=e.target;
  if (el===review || el.id==='nursingRecordPreview' || el.closest?.('#problemSuggestions,#measureSuggestions'))return;
  if (el.closest?.('#editor')){
    window.PCOC_invalidateDraft();
    document.getElementById('summary').style.display='none';
  }
});
document.addEventListener('input',e=>{
  if(window.PCOC_PENDING && !window.PCOC_UPLOAD_COMPLETE && e.target.matches('#date,#encounterDateTime,#dx,#sasNaReason')){
    window.PCOC_invalidateDraft();document.getElementById('summary').style.display='none';
  }
});
document.addEventListener('click',e=>{
  if (!window.PCOC_PENDING || window.PCOC_UPLOAD_COMPLETE)return;
  if (e.target.closest?.('.chip[data-status],#sasBtn,#objectiveBtn,#familyOn,#familyOff,#eligibilityStatic input')) {
    window.PCOC_invalidateDraft();
    document.getElementById('summary').style.display='none';
  }
});
// No demo/localStorage records will be submitted automatically.
initializeAuth();
