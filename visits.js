import {LookupError} from './store.js';
const invalid=()=>{throw new LookupError('收案資料與表單不一致，請核對清單。')};
export const noneLabel='以上皆不符合';
export function decodeCriteria(first, options){
  if(![0,1,'0','1'].includes(first.eligible)||typeof first.criteria!=='string')invalid();
  const value=first.criteria.trim();
  // In older records an empty value may also mean nobody assessed eligibility.
  if(!value)throw new LookupError('首筆沒有記錄收案條件，無法判斷是否曾勾選「以上皆不符合」。請先核對原紀錄。');
  const none=value===noneLabel;
  const labels=none?[]:value.split('｜').map(v=>v.trim());
  const selected=options.filter(o=>labels.includes(o.label));
  if(selected.length!==labels.length || new Set(labels).size!==labels.length)invalid();
  const qualified=selected.filter(o=>o.heart).length>=2 || selected.some(o=>!o.heart);
  if(Number(first.eligible)!==Number(qualified))invalid();
  return {none,selected,qualified};
}

