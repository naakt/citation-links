const byId=id=>document.getElementById(id);
const steps=[
  ['welcome','Your player name','This browser gets a random name. Open it to see your online scores, progress and settings.'],
  ['solo','Play on your own','Open Solo Race for a five-minute ranked race or the daily challenge. Reach the destination paper by following citations.'],
  ['guide-link','Try a citation hop','Your paper cites Urban tree cover, the destination. Choose Follow citation below to take a practice hop.'],
  ['guide-link','Destination reached','One hop took you from Measuring city forests to Urban tree cover. In a live race you can review your hops and route graph.'],
  ['multi','Race with other players','Open Multiplayer Room to find an anonymous opponent, create a private room or join a friend with a room code.'],
  ['private','Use a private room','Create a room and share its code, or enter a code from a friend. The host can start the group race once another player joins.'],
  ['custom','Design a custom race','Choose a challenge, time limit and hints. Custom races are unranked.'],
  ['view-picker','Choose how to see citations','Explore papers, hubs and paths without a timer. Choose a race view such as Subway Transit or Knowledge Graph to try it in a custom race.']
];
const dialog=byId('guide'),spotlight=byId('guide-spotlight');
let index=0,frame=0,priorFocus;
function place(){
  if(!dialog.open)return;
  const anchor=byId(steps[index][0]);
  let target=anchor.getBoundingClientRect();
  const gap=12;
  dialog.style.maxHeight=Math.max(80,innerHeight-target.height-gap*4)+'px';
  const height=dialog.offsetHeight,width=dialog.offsetWidth;
  if(target.bottom+height+gap*2>innerHeight && target.top<height+gap*2){
    window.scrollBy({top:target.top-gap,behavior:'instant'});
    target=anchor.getBoundingClientRect();
  }
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  spotlight.style.top=(target.top-3)+'px';
  spotlight.style.left=(target.left-3)+'px';
  spotlight.style.width=(target.width+6)+'px';
  spotlight.style.height=(target.height+6)+'px';
  const above=target.top-gap-height,below=target.bottom+gap;
  dialog.style.top=clamp(below+height<=innerHeight-gap || above<gap?below:above,gap,innerHeight-height-gap)+'px';
  dialog.style.left=clamp(target.left+(target.width-width)/2,gap,innerWidth-width-gap)+'px';
}
function schedule(){if(!dialog.open)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(place);}
function showStep(){
  const [id,title,copy]=steps[index];
  const sample=id==='guide-link';
  byId('guide-example').hidden=!sample;
  byId('multi').open=id==='private';
  byId('sample-current').textContent=index===3?'Urban tree cover':'Measuring city forests';
  byId('guide-link').textContent=index===3?'1 hop · Destination reached':'Follow citation → Urban tree cover';
  byId('guide-count').textContent='Step '+(index+1)+' of '+steps.length;
  byId('guide-heading').textContent=title;
  byId('guide-copy').textContent=copy;
  byId('guide-back').disabled=index===0;
  byId('guide-next').textContent=index===steps.length-1?'Finish':index===2?'Follow citation':'Next';
  byId(id).scrollIntoView({block:'center',behavior:'instant'});
  place();
}
export function openGuide(){
  if(dialog.open)return;
  priorFocus=document.activeElement;
  index=0;
  byId('account').open=false;
  for(const name of ['solo','multi','custom'])byId(name).open=false;
  document.body.classList.add('walking');
  spotlight.hidden=false;
  dialog.showModal();
  showStep();
  byId('guide-next').focus({preventScroll:true});
}
byId('guide-back').onclick=()=>{if(index>0){index--;showStep();}};
byId('guide-next').onclick=()=>{if(index===steps.length-1)dialog.close();else{index++;showStep();}};
byId('guide-exit').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{
  spotlight.hidden=true;
  document.body.classList.remove('walking');
  byId('guide-example').hidden=true;
  byId('multi').open=false;
  if(location.hash==='#how-to-play')history.replaceState(null,'',location.pathname+location.search);
  (priorFocus===document.body?byId('guide-start'):priorFocus)?.focus();
});
window.addEventListener('resize',schedule);
window.addEventListener('scroll',schedule,{passive:true});
