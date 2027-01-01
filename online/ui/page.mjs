import {bindAppearance} from './preferences.mjs';
import {$,api,report} from './api.mjs';

// Only the tab that just started a race can skip the second identity handshake.
async function identify() {
  let quickArrival=false;
  if(location.pathname==='/online/solo.html'){
    try{
      quickArrival=sessionStorage.getItem('online-quick-start')==='1';
      sessionStorage.removeItem('online-quick-start');
    }catch{}
  }
  if(quickArrival){
    try{
      const state=await api('race',{action:'state'});
      return {player:state.player,state};
    }catch(error){if(error.status!==401)throw error;}
  }
  await api('identity',{});
  const {player}=await api('me');
  if(!player)throw Error('Enable first-party cookies to play online.');
  return {player,state:null};
}
export function activityLink(mode){
  return ['solo','custom','multiplayer'].includes(mode)?'./'+mode+'.html':null;
}
function bindResume(session){
  const resumeActivity=$('resume-activity');
  if(resumeActivity){
    let revision=0,clock;
    async function refresh(){
      const token=++revision;
      try{
        await session;
        const state=await api('activity',undefined,false);
        if(token!==revision)return;
        clearInterval(clock);
        const href=activityLink(state.mode);
        resumeActivity.hidden=!href;
        if(href){
          resumeActivity.href=href;
          if(state.mode==='multiplayer')resumeActivity.textContent='Return to your room';
          else{
            const end=performance.now()+state.remaining;
            function tick(){
              const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
              resumeActivity.textContent='Resume race · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
              if(!seconds){clearInterval(clock);resumeActivity.hidden=true;}
            }
            clock=setInterval(tick,1000);tick();
          }
        }
      }catch{if(token===revision){clearInterval(clock);resumeActivity.hidden=true;}}
    }
    refresh();
    window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  }
}

function bindQuickStart(session){
  const quickStart=$('quick-start');
  if(quickStart){
    const feedback=$('quick-status');
    session.then(()=>{quickStart.disabled=false;}).catch(report);
    quickStart.onclick=async()=>{
      quickStart.disabled=true;
      feedback.textContent='Starting solo race…';
      try{
        await api('race',{action:'start'});
        location.assign('./solo.html');
      }catch(error){
        quickStart.disabled=false;
        feedback.textContent=error.message;
        if(error.status!==409)return;
        try{
          const href=activityLink((await api('activity')).mode);
          if(!href)return;
          const resume=document.createElement('a');
          resume.href=href;
          resume.textContent='Return to your current game';
          feedback.replaceChildren('You already have a game or room open. ',resume);
        }catch(problem){feedback.textContent=problem.message;}
      }
    };
    window.addEventListener('pageshow',event=>{
      if(event.persisted){quickStart.disabled=false;feedback.textContent='';}
    });
  }
}

export function startPage(){
  bindAppearance($('theme'),$('layout'));
  const session=identify().then(result=>{
    $('welcome').textContent='Scores & settings · '+result.player;
    return result;
  });
  session.catch(report);
  bindResume(session);
  bindQuickStart(session);
  return session;
}
