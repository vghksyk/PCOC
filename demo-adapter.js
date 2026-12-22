// Offline sample data only. This adapter is never imported by the production entry.
function memoryStore(){
 const master=[],log=[];
 const fmt=ms=>new Date(ms).toISOString();
 function seed(){
 if(master.length&&!confirm('載入範例將取代本頁的模擬紀錄，確定繼續？'))return false;
 master.length=log.length=0;
 const start=(slot(Date.now())-1)*28800000;
 for(const b of [2,3,6,8,9,11,15,17,18,20]){
   const r={id:String(b),bed_key:String(b),visit_key:crypto.randomUUID(),active_key:'000'+String(100+b),encounter_id:fmt(start-86400000*2),
   state_code:'ACTIVE',tag:1,eligibility_criteria:'其他或罕見疾病',started_at:fmt(start-2*28800000)};
   master.push(r);
   for(const offset of [2,1,0]){
     if(offset===0 && [3,6,15,20].includes(b)||offset===1&&[15,17].includes(b))continue;
     const ms=start-offset*28800000;
     log.push({id:String(log.length+1),visit_key:r.visit_key,bed_no:String(b),shift_key:describe(slot(ms)).key,phase:[8,18].includes(b)?1:(b%3)+1,assessment_type:'每日',consciousness:b%2?'SAS':'客觀評估',saved_at:fmt(ms)});
   }
 }
 return true;
 }
 const active=()=>master.filter(r=>r.state_code==='ACTIVE');
 const find=id=>active().find(r=>r.active_key.toUpperCase()===id.toUpperCase());
 const store={
   async list(){return active().map(({id,bed_key,visit_key,started_at,state_code})=>({id,bed_key,visit_key,started_at,state_code}))},
   async closed(){return master.filter(r=>r.state_code==='CLOSED')},
   async find(id){return find(id)},
   async detail(id){return {...master.find(r=>r.id===id)}},
   async records(key){return log.filter(r=>r.visit_key===key)},
   async create(fields){
     if(find(fields.active_key)||active().some(r=>r.bed_key===fields.bed_key))fail('床位或病歷號已收案。');
     const id=String(master.length+100);master.push({...fields,id,tag:1});return id;
   },
   async change(a,fields){
     const r=master.find(row=>row.id===a.id);
     if(a.tag!==r.tag || active().some(row=>row.bed_key===fields.bed_key))fail('請重新整理。');
     Object.assign(r,fields,{tag:r.tag+1});
   }
 };
 const post=async(url,opt)=>{
   const {fields}=JSON.parse(opt.body);
   const id=String(log.length+1);
   log.push({...fields,id});
   return {ok:true,status:201,json:async()=>({id})};
 };
 return {store,post,seed};
}
const demo=memoryStore();
