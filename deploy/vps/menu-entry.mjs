// Loaded by the shared landing page only when the online overlay advertises itself.
export function addOnlineEntry(returning){
  const menu=document.getElementById('menu');
  const choices=menu.querySelector('.menu-options');
  const explorer=document.getElementById('menu-explore');
  explorer.href='/online/explore.html';
  explorer.querySelector('strong').textContent='Explore Online papers';
  document.querySelector('#menu-leaderboard strong').textContent='Local scores and history';
  const onlineScores=document.createElement('a');
  onlineScores.href='/online/account.html#recent-scores';
  onlineScores.textContent='Online scores and settings';
  document.getElementById('leaderboard-back').after(onlineScores);
  const button=document.createElement('button');
  button.type='button';
  button.className='menu-choice menu-primary';
  const caption=document.createElement('span');
  const title=document.createElement('strong');
  caption.append(title);
  const arrow=document.createElement('span');
  arrow.className='menu-arrow';
  arrow.setAttribute('aria-hidden','true');
  arrow.textContent='→';
  button.append(caption,arrow);
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.hidden=true;
  choices.before(status);
  choices.prepend(button);
  document.getElementById('menu-play').classList.remove('menu-primary');
  let destination=null, revision=0, starting=false;

  async function request(path,body){
    const response=await fetch('/online/'+path,{
      credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin',
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    });
    if(!response.ok)throw Object.assign(new Error('Online play is unavailable.'),{status:response.status});
    return response.json();
  }
  async function resumeDestination(){
    const {mode}=await request('activity');
    return ['solo','custom','multiplayer'].includes(mode)?'/online/'+mode+'.html':null;
  }
  function label(){
    title.textContent=destination?'Resume race':'Play a 5-minute race';
    if(destination==='/online/multiplayer.html')title.textContent='Return to your room';
  }
  function message(text){
    status.textContent=text;
    status.hidden=!text;
  }
  async function refresh(){
    if(!returning||menu.hidden||starting)return;
    const token=++revision;
    try{
      const next=await resumeDestination();
      if(token===revision){destination=next;label();}
    }catch(error){
      if(token===revision&&error.status===401){destination=null;label();}
    }
  }
  button.onclick=async()=>{
    if(starting)return;
    starting=true;
    ++revision;
    button.disabled=true;
    message('');
    let navigating=false;
    try{
      if(destination){
        destination=await resumeDestination();
        if(destination){navigating=true;location.assign(destination);return;}
        label();
        message('Your previous game has ended. You can start a new race.');
      }else{
        await request('identity',{});
        returning=true;
        try{
          await request('race',{action:'start'});
          // Only a navigation hint. The destination verifies the cookie and reads live state.
          try{sessionStorage.setItem('online-quick-start','1');}catch{}
          navigating=true;
          location.assign('/online/solo.html');
          return;
        }catch(error){
          if(error.status!==409)throw error;
          destination=await resumeDestination();
          if(!destination)throw error;
          navigating=true;
          location.assign(destination);
          return;
        }
      }
    }catch(error){
      if(error.status===401){destination=null;label();}
      message(error.status===429?'Please wait a minute before trying again.':'Could not open your race. Try again or choose Online Play.');
    }finally{
      if(!navigating){starting=false;button.disabled=false;}
    }
  };
  label();
  const edition=document.querySelector('#brand-menu small');
  const localEdition=edition?.textContent, localTitle=document.title;
  function showMenuEdition(){
    if(edition)edition.textContent=menu.hidden?localEdition:'ONLINE';
    document.title=menu.hidden?localTitle:'Main menu · Research Race Online';
  }
  showMenuEdition();
  new MutationObserver(()=>{
    showMenuEdition();
    refresh();
  }).observe(menu,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pageshow',()=>{starting=false;button.disabled=false;refresh();});
  window.addEventListener('focus',refresh);
  refresh();
}
