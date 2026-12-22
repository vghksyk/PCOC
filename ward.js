export const beds=Array.from({length:21},(_,i)=>i+1).filter(n=>n!==4&&n!==14);
export const shifts=['大夜','白班','小夜'];
export const kinds=['每日','惡化班','死亡班'];
export const hours=['00:00–08:00','08:00–16:00','16:00–24:00'];
const step=8*3600000;
export const slot=ms=>Math.floor(ms/step)+1;
export function describe(k){
  const day=new Date(k*step).toISOString().slice(0,10);
  return {day,shift:shifts[k%3],hours:hours[k%3],key:day+'-'+k%3};
}
export function period(key){
  if(!/^\d{4}-\d\d-\d\d-[012]$/.test(key))throw new Error('班別資料無效');
  const n=Date.parse(key.slice(0,10)+'T00:00Z')/step+Number(key.slice(-1));
  if(!Number.isSafeInteger(n)||describe(n).key!==key)throw new Error('日期無效');
  return n;
}
export function mrn(value){
  const id=String(value??'').trim();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,31}$/.test(id))throw new Error('請輸入 1–32 碼病歷號，使用半形英數字或連字號。');
  return id;
}
export function summary(start,records,k){
  const since=slot(Date.parse(start));
  if(!Number.isFinite(since)||since>k)throw new Error('收案日期異常');
  const seen=new Set();
  const ordered=records.map(r=>{
    const n=period(r.shift_key);
    if(!kinds.includes(r.assessment_type)||n<since||n>k||!Number.isFinite(Date.parse(r.saved_at))||
      !['0','1','2','3'].includes(String(r.phase))||!['SAS','客觀評估'].includes(r.consciousness))throw new Error('紀錄不完整');
    seen.add(n);
    return {...r,n};
  }).sort((a,b)=>b.n-a.n||Date.parse(b.saved_at)-Date.parse(a.saved_at)||Number(b.id)-Number(a.id));
  const done=seen.has(k);
  return {ordered,done,latest:ordered[0],since,seen,missing:k-since-seen.size+Number(done)};
}
export function validateBeds(rows){
  const numbers=new Set(),keys=new Set();
  for(const r of rows){
    if(!beds.includes(Number(r.bed_key))||numbers.has(Number(r.bed_key))||keys.has(r.visit_key)||!/^\d+$/.test(r.id)||
       !/^[0-9a-f-]{36}$/i.test(r.visit_key)||r.state_code!=='ACTIVE'||!Number.isFinite(Date.parse(r.started_at)))throw new Error('床位資料不一致，請聯絡管理者。');
    numbers.add(Number(r.bed_key));keys.add(r.visit_key);
  }
  return rows;
}
