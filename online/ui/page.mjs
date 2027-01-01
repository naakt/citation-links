import {bindAppearance} from './preferences.mjs';
export const $=id=>document.getElementById(id);
bindAppearance($('theme'),$('layout'));
let foregroundRequests=0;
export async function api(path,body,foreground=true){
  const indicator=foreground&&$('page-loading');
  if(indicator){foregroundRequests++;indicator.hidden=false;}
  try{return await request(path,body);}
  finally{if(indicator&&--foregroundRequests===0)indicator.hidden=true;}
}
async function request(path,body) {
  const response=await fetch('./'+path,{
    // Same-origin only. Explicit same-origin referrer policy preserves the
    // browser's Origin on POST despite the site's no-referrer default.
    keepalive:body?.action==='quit'||body?.action==='leave',
    mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  if(!response.ok){
    const conflict=body?.action==='join'?'Check the code. The room may have started or closed.':
      path==='race'?'Race changed. Refresh to continue.':'Request conflicts with current state.';
    const messages={
      401:'Your browser identity expired. Refresh to continue.',
      409:conflict,
      429:'Please wait a minute before trying again.',
      503:'Server capacity reached. Try again shortly.'
    };
    const error=new Error(messages[response.status] || 'Request failed. Check your details and retry.');
    error.status=response.status;
    if(path==='race'&&body?.action==='join'&&response.status===429){
      const detail=await response.json().catch(()=>null);
      if(detail?.code==='room_full'){
        error.code=detail.code;
        error.message=detail.message||'This multiplayer room is full.';
      }
    }
    throw error;
  }
  return response.json();
}
export function report(error){($('message')??$('explore-status')).textContent=error.message;}

// Only the tab that just started a race can skip the second identity handshake.
export let arrivalState=null;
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
      arrivalState=await api('race',{action:'state'});
      $('welcome').textContent='Scores & settings · '+arrivalState.player;
      return arrivalState.player;
    }catch(error){if(error.status!==401)throw error;}
  }
  await api('identity',{});
  const {player}=await api('me');
  if(!player)throw Error('Enable first-party cookies to play online.');
  $('welcome').textContent='Scores & settings · '+player;
  return player;
}
if(location.pathname==='/online/' && location.hash==='#how-to-play')location.replace('./how-to-play.html');
export const identity=identify();
identity.catch(report);

function activityLink(mode){
  return ['solo','custom','multiplayer'].includes(mode)?'./'+mode+'.html':null;
}
const resumeActivity=$('resume-activity');
if(resumeActivity){
  let revision=0,clock;
  async function refresh(){
    const token=++revision;
    try{
      await identity;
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
