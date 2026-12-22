import {beds,slot,describe,summary,mrn} from './ward.js';
import {LookupError} from './store.js';
import {eligibilityForm} from './visit-form.js';
const el=id=>document.getElementById(id);
const now=()=>slot(Date.now());
const taiwan=window.PCOC_TIME;
const fail=msg=>{throw new LookupError(msg)};
const msg=e=>e instanceof LookupError ? e.message:'資料無法核對，請重新整理或聯絡管理者。';
function note(id,txt=''){
  el(id).textContent=txt;el(id).hidden=!txt;
}
function displayTime(s){return taiwan.display(s).slice(0,16)}
function checkMrn(id){
  try{return mrn(id)}catch(e){fail(e.message)}
}
function match(r,a){
  if(!r||!a||a.state_code!=='ACTIVE'||a.visit_key!==r.visit_key||a.bed_key!==r.bed_key||String(a.id)!==String(r.id)||r.tag&&a.tag!==r.tag)
    fail('床位、住院或收案資料已變更。請返回看板重新查詢。');
}
export function setupVisits(store,token,available){
  const criteria=eligibilityForm(),dialog=el('details'),editor=el('editor'),board=el('board');
  let list=[],filter='all',busy=false,selected=null,bed=null,k=now(),opened=0,closed=false;
  function renderClock(){
    const d=describe(k);
    el('clock').innerHTML='評估日期 '+d.day+'（台灣時間）<strong>'+d.shift+'</strong> '+d.hours;
  }
  function dayMarkers(s){
    if(!s)return '';
    return '<div class="marks">'+['大','白','小'].map((label,index)=>{
      const n=k-k%3+index;
      const state=n<s.since?'未收案':n>k?'尚未開始':s.seen.has(n)?'已完成':n===k?'待評估':'缺評';
      const icon={'未收案':'–','尚未開始':'·','已完成':'✓','待評估':'○','缺評':'!' }[state];
      return '<span data-state="'+state+'" title="'+describe(n).shift+' '+state+'" aria-label="'+describe(n).shift+' '+state+'">'+label+icon+'</span>';
    }).join('')+'</div>';
  }
  function render(){
    renderClock();
    const done=list.filter(r=>r.stats.done).length, due=list.length-done;
    const skipped=list.reduce((a,r)=>a+r.stats.missing,0);
    const percent=list.length?Math.round(100*done/list.length):null;
    el('metrics').innerHTML=[['all','全部床位',beds.length],['active','追蹤中',list.length],['due','本班未完成',due],['done','本班已完成',done]]
      .map(([value,name,n])=>'<button data-filter="'+value+'" aria-pressed="'+(filter===value)+'">'+name+'<strong>'+n+'</strong></button>').join('');
    el('tabs').innerHTML='<span>本班完成率 '+(percent===null?'—':percent+'%')+'</span>'+
      [['missing','歷史缺評 '+skipped+' 班'],['free','未收案 '+(beds.length-list.length)+' 床']].map(([value,name])=>'<button data-filter="'+value+'" aria-pressed="'+(filter===value)+'">'+name+'</button>').join('');
    const visible=beds.map(b=>{
      const r=list.find(x=>Number(x.bed_key)===b),s=r?.stats;
      const status=!s?'free':s.done?'done':'due';
      if(filter!=='all' && filter!==status && !(filter==='active' && s) && !(filter==='missing' && s?.missing))return '';
      const text=!s?'尚未追蹤':s.done?'✓ 本班已完成':'● 本班未評估';
      const detail=!s?'':s.done?'Phase '+s.latest.phase:'追蹤中';
      return '<article class="bed '+status+'" data-bed="'+b+'"><div class="bed-top"><h3>'+b+' 床</h3>'+
      (s?'<button class="manage" aria-label="'+b+' 床管理、紀錄、轉床或結案" data-act="manage">管理</button>':'<span>未收案</span>')+'</div>'+
      '<div class="state">'+text+'</div><div class="last">'+detail+'</div>'+
      (s?.missing?'<span class="miss">歷史缺評 '+s.missing+' 班</span>':'')+
      '<button class="work" data-act="'+(s?.done?'manage':'open')+'">'+(!s?'＋ 收案':s.done?'查看紀錄':'立即評估')+'</button></article>';
    }).join('');
    el('beds').innerHTML=visible||'<p class="empty">目前沒有符合條件的床位。</p>';
  }
  async function run(fn,area='notice'){
    if(busy||closed||!available())return;
    busy=true;
    note(area);
    const locked=[board,editor,el('dialogBody'),el('dismiss'),el('logoutBtn')];
    locked.forEach(box=>box.inert=true);
    document.body.classList.add('loading');
    try{await fn()}catch(e){
      const target=dialog.open?'dialogError':!editor.hidden?'formNote':'notice';
      note(target,msg(e));el(target).scrollIntoView({block:'center'});
    }finally{
      locked.forEach(box=>box.inert=false);
      document.body.classList.remove('loading');busy=false;
    }
  }
  async function refresh(){
    k=now();renderClock();
    list=[];
    for(const name of ['metrics','tabs','beds','updated'])el(name).replaceChildren();
    el('updated').textContent='更新中…';
    const t=await token();
    if(!t)fail('請重新登入');
    try{
      const rows=await store.list(t);
      let i=0;
      async function worker(){
        while(i<rows.length){
          const row=rows[i++];
          row.stats=summary(row.started_at,await store.records(row.visit_key,t),k);
        }
      }
      await Promise.all(Array.from({length:Math.min(3,rows.length)},worker));
      if(closed)return;
      if(now()!==k)return refresh();
      list=rows;render();
      el('updated').textContent='更新 '+taiwan.now().slice(11,16);
    }catch(e){
      list=[];
      el('beds').replaceChildren();el('metrics').replaceChildren();el('tabs').replaceChildren();
      el('updated').textContent='同步失敗，床位暫不顯示';
      throw e;
    }
  }
  function clearForm(){
    window.resetAll(true);criteria.setFields(true);
    el('fixedTime').textContent='';el('caseId').readOnly=false;
    el('caseSource').textContent='';el('formTitle').textContent='';
    el('return').textContent='返回看板';
    el('spUploadState').textContent='';
    note('formNote');
    selected=null;bed=null;
  }
  async function back(){
    if(window.PCOC_UPLOAD_UNCERTAIN)fail('送出狀態不明，請先依 assessment_id 核對，勿重送。');
    dialog.close();el('dialogBody').replaceChildren();
    clearForm();editor.hidden=true;board.hidden=false;
    window.scrollTo(0,0);await refresh();
  }
  function home(){return run(back)}
  function form(b,r){
    clearForm();
    bed=b;selected=r;opened=now();
    const d=describe(opened);
    el('unit').value='5CI';el('date').value=d.day;el('shift').value=d.shift;
    for(const id of ['date','unit','shift'])el(id).disabled=true;
    el('visitBody').disabled=false;
    el('enroll').hidden=!!r;el('lookup').hidden=!!r;
    for(const id of ['assessmentCard','measureBody','methodCard','finish'])el(id).hidden=!r;
    if(r){
      const admission=taiwan.toInput(r.encounter_id);
      criteria.setFields(false,{criteria:r.eligibility_criteria,eligible:1,local:admission});
      el('caseId').value=checkMrn(r.active_key);el('caseId').readOnly=true;
      el('caseSource').textContent='已帶入本次住院資料，請核對病歷號、床號與入院時間。';
    }else{
      el('caseSource').textContent='保留開頭的 0。查詢可確認是否已在 5CI 收案。';
    }
    el('formTitle').textContent='5CI　'+b+' 床　'+(r?d.shift+'評估':'新增收案');
    dialog.close();el('dialogBody').replaceChildren();
    board.hidden=true;editor.hidden=false;window.scrollTo(0,0);
  }
  async function open(r){
    const t=await token(),a=await store.detail(r.id,t);match(r,a);
    form(Number(a.bed_key),a);
  }
  async function duplicate(id,t){
    const a=await store.find(id,t);
    if(!a)return false;
    if(confirm('此病歷號已在 '+Number(a.bed_key)+' 床收案。是否放棄目前的輸入，開啟該床評估？'))await open(a);
    else note('formNote','此病歷號已有收案資料，請核對是否需要轉床。');
    return true;
  }
  async function enroll(){
    const id=checkMrn(el('caseId').value);
    let admission;
    try{admission=taiwan.fromInput(el('encounterDateTime').value)}catch{fail('請填寫完整的住院起始日期與時間。')}
    if(Date.parse(admission)>Date.now())fail('住院起始時間不可晚於現在。');
    const snapshot=window.eligibilitySnapshot();
    if(!snapshot.qualified)fail('尚未符合收案條件，無法建立收案資料。');
    const t=await token();
    if(await duplicate(id,t))return;
    if(!confirm('請核對 5CI '+bed+' 床、病歷號 '+id+'、入院 '+displayTime(admission)+'。確認收案並開始本班評估？'))return;
    const data={Title:id,active_key:id,bed_key:String(bed),visit_key:crypto.randomUUID(),
      state_code:'ACTIVE',encounter_id:admission,started_at:taiwan.now(),eligibility_criteria:snapshot.criteria};
    const item=await store.create(data,t);
    try{await open({...data,id:item})}catch{fail('已建立收案。請返回看板更新後開啟，勿重複收案。')}
  }
  function manage(r){
    const b=Number(r.bed_key),s=r.stats;
    el('dialogTitle').textContent='5CI　'+b+' 床';
    const free=beds.filter(n=>!list.some(x=>Number(x.bed_key)===n));
    el('dialogBody').innerHTML='<div id="dialogError" role="alert" hidden></div><p class="muted">收案 '+displayTime(r.started_at)+'　·　缺評 '+s.missing+' 班</p>'+dayMarkers(s)+
      '<button class="btn primary wide" id="extra">'+(s.done?'再新增一筆評估':'立即評估')+'</button>'+
      '<h3>本次收案紀錄</h3><div class="records"></div>'+
      '<h3>床位管理</h3><div class="pair"><select aria-label="轉入床位" id="destination"><option value="">轉入床位</option>'+
      free.map(n=>'<option value="'+n+'">'+n+' 床</option>').join('')+'</select><button class="outline" id="transfer">轉床</button></div>'+
      '<div class="pair"><select id="reason" aria-label="結案原因"><option value="">結案原因</option><option>出院</option><option>死亡</option><option>轉出病房</option><option>其他</option></select><button id="closeCase" class="outline">結案</button></div>';
    const records=dialog.querySelector('.records');
    if(s.missing){
      const hint=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='查看缺評班別（'+s.missing+'）';
      hint.appendChild(summary);
      hint.ontoggle=()=>{
        if(!hint.open||hint.children.length>1)return;
        for(let n=k-1;n>=s.since;n--){
          if(s.seen.has(n))continue;
          const l=document.createElement('div'),d=describe(n);
          l.textContent=d.day+'　'+d.shift+'　'+d.hours;hint.appendChild(l);
        }
      };
      records.appendChild(hint);
    }
    if(!s.ordered.length)records.append('尚無評估紀錄。');
    for(const item of s.ordered){
      const line=document.createElement('div'),d=describe(item.n);
      line.textContent=d.day+' '+d.shift+' · '+(item.assessment_type==='每日'?'例行':item.assessment_type)+' · '+item.consciousness+' · Phase '+item.phase+' · '+item.bed_no+' 床';
      records.appendChild(line);
    }
    el('extra').onclick=()=>run(()=>open(r),'dialogError');
    async function change(move){
      const value=el(move?'destination':'reason').value;
      if(!value||move&&!free.includes(Number(value)))fail(move?'請選擇可轉入的床位。':'請選擇結案原因。');
      const t=await token(),a=await store.detail(r.id,t);
      match(r,a);
      const prompt=move?'轉至 '+value+' 床，保留本班評估與歷史紀錄':'以「'+value+'」結案並釋放床位，保留歷史紀錄';
      if(!confirm('5CI '+b+' 床，入院 '+displayTime(a.encounter_id)+'。確認'+prompt+'？'))return;
      const archive='CLOSED-'+r.visit_key;
      await store.change(a,move?{bed_key:value}:{bed_key:'CLOSED-'+b+'-'+r.visit_key,active_key:archive,state_code:'CLOSED',closed_at:taiwan.now(),close_reason:value},t);
      dialog.close();el('dialogBody').replaceChildren();filter='all';await refresh();
    }
    el('transfer').onclick=()=>run(()=>change(true),'dialogError');
    el('closeCase').onclick=()=>run(()=>change(false),'dialogError');
    dialog.showModal();
  }
  el('refresh').onclick=()=>run(refresh);
  board.addEventListener('click',e=>{
    const choice=e.target.closest('[data-filter]');
    if(!choice||busy||!el('metrics').childElementCount)return;
    filter=choice.dataset.filter;render();
    if(choice.closest('#metrics'))el('metrics').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
  el('archive').onclick=()=>run(async()=>{
    const items=await store.closed(await token());
    if(closed)return;
    items.sort((a,b)=>Date.parse(b.closed_at)-Date.parse(a.closed_at)||Number(b.id)-Number(a.id));
    el('dialogTitle').textContent='已結案紀錄（'+items.length+'）';
    el('dialogBody').innerHTML='<div id="dialogError" role="alert" hidden></div><p class="muted">5CI · 依結案時間排序，僅供查閱</p><div class="archives"></div>';
    const container=dialog.querySelector('.archives');
    if(!items.length)container.textContent='目前沒有已結案紀錄。';
    for(const row of items){
      const group=document.createElement('details'),title=document.createElement('summary'),box=document.createElement('div');
      const b=Number(row.bed_key?.split('-')[1]);
      title.textContent=(beds.includes(b)?b+' 床 · ':'')+displayTime(row.closed_at)+' · '+row.close_reason;
      group.append(title,box);container.append(group);
      group.ontoggle=()=>{
        if(!group.open||box.childElementCount||!dialog.open)return;
        run(async()=>{
          const data=await store.records(row.visit_key,await token());
          const s=summary(row.started_at,data,slot(Date.parse(row.closed_at)));
          const intro=document.createElement('p');
          intro.textContent='收案 '+displayTime(row.started_at)+' · 共 '+s.ordered.length+' 筆評估';
          box.append(intro);
          for(const item of s.ordered){
            const l=document.createElement('div'),d=describe(item.n);
            l.textContent=d.day+' '+d.shift+' · '+item.bed_no+' 床 · '+(item.assessment_type==='每日'?'例行':item.assessment_type)+' · '+item.consciousness+' · Phase '+item.phase;
            box.append(l);
          }
        },'dialogError');
      };
    }
    dialog.showModal();
  });
  el('beds').onclick=e=>{
    const action=e.target.closest('[data-act]')?.dataset.act;
    if(!action)return;
    const b=Number(e.target.closest('[data-bed]').dataset.bed);
    const r=list.find(x=>Number(x.bed_key)===b);
    run(async()=>{
      if(now()!==k){await refresh();return}
      if(!r)form(b,null);else if(action==='manage')manage(r);else await open(r);
    });
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  el('dismiss').onclick=()=>dialog.close();
  el('return').onclick=()=>{
    if(!window.PCOC_UPLOAD_COMPLETE&&!confirm('返回看板並放棄未儲存的表單？已收案資料仍保留。'))return;
    filter='all';home();
  };
  el('reset').onclick=()=>{if(confirm('清除本次尚未儲存的輸入？已收案資料仍保留。'))form(bed,selected)};
  el('lookup').onclick=()=>run(async()=>{
    const id=checkMrn(el('caseId').value);
    if(!await duplicate(id,await token()))el('caseSource').textContent='5CI 未查到此病歷號的收案資料，請再次核對。';
  },'formNote');
  el('caseId').onkeydown=e=>{if(e.key==='Enter'&&!selected){e.preventDefault();el('lookup').click()}};
  el('caseId').oninput=()=>{note('formNote');el('caseSource').textContent=''};
  el('enroll').onclick=()=>run(enroll,'formNote');
  function validate(){
    if(!selected||selected.active_key!==el('caseId').value||Number(selected.bed_key)!==bed)return '請核對病歷號與床位。';
    if(opened!==now())return '已換班，請返回看板後重新確認本班評估。';
    const d=describe(opened);
    if(el('date').value!==d.day||el('shift').value!==d.shift||el('unit').value!=='5CI')return '日期或班別不符。';
    if(el('encounterDateTime').value!==taiwan.toInput(selected.encounter_id)||criteria.baseline()!==window.eligibilitySnapshot().criteria)return '住院或收案資料不一致。';
    return '';
  }
  function fields(){return {visit_key:selected.visit_key,bed_no:String(bed),shift_key:describe(opened).key}}
  async function verify(draft,t){
    if(validate())fail(validate());
    match(selected,await store.detail(selected.id,t));
    if(validate()||Object.entries(fields()).some(([key,v])=>draft[key]!==v)||draft.case_id!==selected.active_key||
      draft.eligibility_criteria!==criteria.baseline()||draft.encounter_id!==taiwan.fromInput(taiwan.toInput(selected.encounter_id)))fail('請重新核對本次評估與班別。');
  }
  function tick(){
    if(!available()||busy||closed||board.hidden||dialog.open||document.hidden)return;
    run(refresh);
  }
  const timer=setInterval(tick,60000);
  const boundary=setInterval(()=>{if(now()!==k)tick()},2000);
  document.addEventListener('visibilitychange',tick);
  function dispose(){
    closed=true;clearInterval(timer);clearInterval(boundary);document.removeEventListener('visibilitychange',tick);
    list=[];selected=null;dialog.close();el('dialogBody').replaceChildren();
    window.PCOC_UPLOAD_UNCERTAIN=false;clearForm();el('beds').replaceChildren();
  }
  return {home,validate,fields,verify,dispose};
}
