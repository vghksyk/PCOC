import {decodeCriteria} from './visits.js';
export function eligibilityForm(){
  const el=id=>document.getElementById(id),time=el('encounterDateTime');
  const controls=el('eligibilityStatic'), none=el('noneStatic');
  const options=[...controls.querySelectorAll('[data-eg]')].map(box=>({
    box, heart:box.dataset.eg==='0', label:box.parentElement.querySelector('span').textContent.trim()
  }));
  let baseline="";
  function showEligibility(){
    const snapshot=window.eligibilitySnapshot();
    const title=el('eligibilityTitle'),hint=el('eligibilityHint');
    title.style.color=snapshot.qualified?'var(--accent)':none.checked?'var(--danger)':'var(--warn)';
    if(none.checked){
      title.textContent='不符合收案條件';
      hint.textContent='目前八大條件皆不符合。';
    }else if(snapshot.qualified){
      title.textContent='✓ 符合收案條件';
      hint.textContent=snapshot.heart_count>=2?'心衰竭條件已符合至少 2 項。':'第（二）至（八）項已有符合條件。';
    }else{
      title.textContent=snapshot.heart_count?'尚未符合收案條件':'尚未判定收案資格';
      hint.textContent=snapshot.heart_count?'心衰竭需至少 2 項，或確認第（二）至（八）項。':'請點選符合的條件，若皆不符合請勾選「以上皆不符合」。';
    }
  }
  function setFields(editable, profile=null){
    time.disabled=!editable;
    time.hidden=!!profile;
    el('fixedTime').hidden=!profile;
    el('fixedTime').textContent=profile?profile.local.replace('T','　'):'';
    time.value=profile?.local||'';
    time.min='';
    none.disabled=!editable;
    none.checked=false;
    for(const {box} of options){box.checked=false;box.disabled=!editable}
    controls.querySelectorAll('details').forEach(d=>d.open=false);
    el('criteriaNote').hidden=true;
    el('criteriaNote').textContent='';
    controls.hidden=!!profile;
    if(profile){
      const data=decodeCriteria(profile,options);
      none.checked=data.none;
      data.selected.forEach(({box})=>box.checked=true);
      baseline=window.eligibilitySnapshot().criteria;
      el('criteriaNote').textContent='沿用首次收案條件（已鎖定）\n'+baseline.split('｜').map(t=>'• '+t).join('\n');
      el('criteriaNote').hidden=false;
    }
    showEligibility();
  }

  controls.addEventListener('change',e=>{
    if(e.target===none){
      if(none.checked)options.forEach(({box})=>box.checked=false);
    }else none.checked=false;
    showEligibility();
  });
  return {setFields,baseline:()=>baseline};
}
