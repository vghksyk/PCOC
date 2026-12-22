import {validateBeds} from './ward.js';
export class LookupError extends Error {}
export const itemsUrl=(cfg,list=cfg.listId)=>'https://graph.microsoft.com/v1.0/sites/'+encodeURIComponent(cfg.siteId)+'/lists/'+encodeURIComponent(list)+'/items';
const basic='bed_key,visit_key,state_code,started_at';
const scores='visit_key,bed_no,shift_key,phase,assessment_type,consciousness,saved_at';
export function graphStore(cfg){
  const cases=itemsUrl(cfg,cfg.activeListId), assessments=itemsUrl(cfg);
  async function request(url,token,method='GET',body,tag){
    if(!token)throw new LookupError('請重新登入。');
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),20000);
    try{
      const headers={Authorization:'Bearer '+token,Accept:'application/json'};
      if(body)headers['Content-Type']='application/json';
      if(tag)headers['If-Match']=tag;
      const res=await fetch(url,{method,headers,body:body?JSON.stringify(body):undefined,signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error'});
      if(!res.ok){
        const hint=({400:'請核對欄位、索引及病歷號或床位是否重複。',401:'請重新登入。',403:'請核對兩張清單的權限。',404:'請核對清單或項目。',409:'此床或個案已收案。',412:'資料已變更，請重新整理。',429:'請稍候再重新整理。'})[res.status]||'請重新整理確認結果。';
        throw new LookupError('HTTP '+res.status+'　'+hint);
      }
      return await res.json();
    }catch(e){
      if(e instanceof LookupError)throw e;
      throw new LookupError(method==='GET'?'無法讀取資料，請重新整理。':'寫入結果不明，請先重新整理查核，勿直接重送。');
    }finally{clearTimeout(timer)}
  }
  async function rows(base,filter,columns,token){
    let next=base+'?$select=id,fields&$expand=fields($select='+columns+')&$filter='+encodeURIComponent(filter);
    const out=[],seen=new Set(),dest=new URL(base);
    while(next){
      const page=new URL(next);
      if(page.origin!==dest.origin||decodeURIComponent(page.pathname)!==decodeURIComponent(dest.pathname)||page.username||page.password||seen.has(next)||seen.size>=100)throw new LookupError('分頁錯誤');
      seen.add(next);
      const data=await request(page.href,token);
      if(!Array.isArray(data?.value))throw new LookupError('讀取內容不完整');
      for(const item of data.value){
        if(!item.fields||!/^\d+$/.test(item.id))throw new LookupError('清單資料錯誤');
        out.push({...item.fields,id:item.id});
      }
      next=data['@odata.nextLink']??null;
      if(next!==null&&(!next||typeof next!=='string'))throw new LookupError('分頁內容不完整');
    }
    return out;
  }
  return {
    async list(t){return validateBeds(await rows(cases,"fields/state_code eq 'ACTIVE'",basic,t))},
    async closed(t){
      const entries=await rows(cases,"fields/state_code eq 'CLOSED'",basic+',closed_at,close_reason',t);
      if(entries.some(r=>r.state_code!=='CLOSED'||!Number.isFinite(Date.parse(r.closed_at))||!r.visit_key))throw new LookupError('結案紀錄不完整。');
      return entries;
    },
    async find(id,t){
      const records=await rows(cases,"fields/state_code eq 'ACTIVE'",basic+',active_key',t);
      if(records.some(r=>!r.active_key))throw new LookupError('收案主檔不完整。');
      return validateBeds(records).find(r=>String(r.active_key).toUpperCase()===id.toUpperCase());
    },
    async detail(id,t){
      if(!/^\d+$/.test(id))throw new LookupError('收案識別碼錯誤');
      const r=await request(cases+'/'+id+'?$expand=fields($select='+basic+',active_key,encounter_id,eligibility_criteria)',t);
      const tag=r.eTag||r['@odata.etag'];
      if(!tag||tag==='*'||String(r.id)!==String(id)||!r.fields?.active_key)throw new LookupError('請重查床位狀態。');
      return {...r.fields,tag,id};
    },
    async records(key,t){
      if(!/^[a-f0-9-]{36}$/i.test(key))throw new LookupError('收案識別碼無效');
      const data=await rows(assessments,"fields/visit_key eq '"+key+"'",scores,t);
      if(data.some(r=>r.visit_key!==key))throw new LookupError('紀錄不一致');
      return data;
    },
    async create(fields,t){
      const r=await request(cases,t,'POST',{fields});
      if(!/^\d+$/.test(r?.id))throw new LookupError('收案結果不明，請先重新整理核對。');
      return r.id;
    },
    async change(r,fields,t){
      if(!/^\d+$/.test(r.id)||!r.tag||r.tag==='*')throw new LookupError('請重新讀取。');
      await request(cases+'/'+r.id+'/fields',t,'PATCH',fields,r.tag);
    }
  };
}
