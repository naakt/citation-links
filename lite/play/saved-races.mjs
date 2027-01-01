import {historyCapacity,MAX_RECORDS,MAX_CHARS,projectEvidenceAsync} from './evidence-store.mjs';
import {readProgression,careerProgress} from '../../shared/play/progression.mjs';
import {readAchievements,achievementProgress} from '../../shared/play/achievements.mjs';

export function capacityText(state,raw){
  if(!state||state.unreadable)return 'Saved history unavailable. Export your local data before trying to recover.';
  const size=historyCapacity(state.rows.length,raw?.length??0);
  const label=size.full?'History full. ':size.near?'History nearly full. ':'';
  const warning=size.near?' Export and remove a finish in Settings → Local data & privacy.':'';
  return label+size.count+' of '+MAX_RECORDS+' finishes · '+Math.ceil(size.chars/MAX_CHARS*100)+'% of the text limit used.'+warning;
}

export function saveReceipt(outcome){
  if(outcome.reset)return 'Not saved. Local data was reset or changed during the race. Copy this result to keep it.';
  if(outcome.skipped)return 'Not saved. Automatic saving is off. Copy this result to keep it.';
  if(outcome.result.ok)return 'Race saved in this browser.';
  switch(outcome.result.reason){
    case 'duplicate':return 'This finish is already saved.';
    case 'full':return 'Not saved. The history limit was reached. Copy this result, then export or remove older finishes in Settings.';
    case 'unreadable':return 'Not saved. Existing history could not be read. Copy this result and export your data before resetting.';
    default:return 'Not saved. Copy this result and check Local data & privacy in Settings.';
  }
}

function rewards(store){
  const xp=careerProgress(readProgression(store)).xp;
  const badges=achievementProgress(readAchievements(store)).filter(a=>a.unlocked);
  return {xp,badges};
}
export async function removalPreview(snapshot,index){
  const {state,models,result}=snapshot;
  const rows=state.rows.filter((_,i)=>i!==index);
  const remaining=await projectEvidenceAsync({...state,rows},models);
  const before=rewards(result.storage),after=rewards(remaining.storage);
  const lost=before.badges.filter(a=>!after.badges.some(b=>a.id===b.id)).map(a=>a.title);
  return 'XP '+before.xp+' → '+after.xp+'. '+(lost.length?'Badges lost — '+lost.join(', ')+'.':'No badges lost.')+
    ' Scores and timing ghosts will be recalculated. Separate cursor recordings stay on this device.';
}

// Keep at most one selection list, built only when the player opens it.
export function historyManager({getSnapshot,remove,onError}){
  const panel=document.getElementById('manage-finishes');
  const list=document.getElementById('saved-finish');
  const button=document.getElementById('remove-finish');
  let rendered=null,busy=false;
  function refresh(){
    const snapshot=getSnapshot();
    if(snapshot===rendered&&panel.open)return;
    rendered=null;
    list.replaceChildren();
    button.disabled=true;
    if(!panel.open||!snapshot?.state.rows.length)return;
    rendered=snapshot;
    const rows=snapshot.state.rows;
    for(let i=rows.length-1;i>=0;i--){
      const e=rows[i].evidence,model=snapshot.models.get(e.version);
      const target=model?.challenges.get(e.challenge)?.target;
      const title=model?.papers.get(target)?.title??'Unknown destination';
      const time=new Date(e.startedAt).toLocaleString();
      list.add(new Option('#'+(i+1)+' · '+time+' · '+e.moves.length+' hops · '+title,String(i)));
    }
    button.disabled=busy;
  }
  panel.addEventListener('toggle',refresh);
  button.addEventListener('click',async()=>{
    if(busy||!rendered||list.selectedIndex<0)return;
    const snapshot=rendered,index=Number(list.value),title=list.selectedOptions[0].text;
    busy=true;
    button.disabled=list.disabled=true;
    try{
      const impact=await removalPreview(snapshot,index);
      if(!panel.open||panel.closest('[hidden]'))return;
      if(snapshot!==getSnapshot())throw Error('History changed. Review the selection again.');
      if(confirm('Permanently remove '+title+'?\n\n'+impact+'\n\nRaces already in progress will no longer save.')){
        await remove(snapshot,index);
      }
    }catch(error){onError(error.message);}
    finally{
      busy=false;
      list.disabled=false;
      button.disabled=!rendered;
    }
  });
  return {refresh};
}
