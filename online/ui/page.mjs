import {bindAppearance} from './preferences.mjs';
export const $=id=>document.getElementById(id);
bindAppearance($('theme'),$('layout'));
export async function api(path,body) {
  const response=await fetch('./'+path,{
    // Same-origin only. Explicit same-origin referrer policy preserves the
    // browser's Origin on POST despite the site's no-referrer default.
    keepalive:body?.action==='quit'||body?.action==='leave',
    mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  if(!response.ok){
    const conflict=body?.action==='join'?'Check the code. The room may be full, started or expired.':
      path==='race'?'Race changed. Refresh to continue.':'Request conflicts with current state.';
    const messages={
      401:'Your browser identity expired. Refresh to continue.',
      409:conflict,
      429:'Please wait a minute before trying again.',
      503:'Server capacity reached. Try again shortly.'
    };
    const error=new Error(messages[response.status] || 'Request failed. Check your details and retry.');
    error.status=response.status;
    throw error;
  }
  return response.json();
}
export function report(error){($('message')??$('explore-status')).textContent=error.message;}

async function identify() {
  await api('identity',{});
  const {player}=await api('me');
  if(!player)throw Error('Enable first-party cookies to play online.');
  $('welcome').textContent='Playing as '+player;
  return player;
}
if(location.pathname==='/online/' && location.hash==='#how-to-play')location.replace('./how-to-play.html');
export const identity=identify();
identity.catch(report);

const quickStart=$('quick-start');
if(quickStart){
  const feedback=$('quick-status');
  identity.then(()=>{quickStart.disabled=false;}).catch(report);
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
        const {room,waiting,race}=await api('race',{action:'state'});
        if(!room&&!waiting&&race?.status!=='running')return;
        const resume=document.createElement('a');
        resume.href=room||waiting?'./multiplayer.html':race.mode==='custom'?'./custom.html':'./solo.html';
        resume.textContent='Return to your current game';
        feedback.replaceChildren('You already have a game or room open. ',resume);
      }catch(problem){feedback.textContent=problem.message;}
    }
  };
  window.addEventListener('pageshow',event=>{
    if(event.persisted){quickStart.disabled=false;feedback.textContent='';}
  });
}
