import {bindAppearance} from './preferences.mjs';
export const $=id=>document.getElementById(id);
bindAppearance($('theme'),$('layout'));
export async function api(path,body) {
  const response=await fetch('./'+path,{
    // Same-origin only. Explicit same-origin referrer policy preserves the
    // browser's Origin on POST despite the site's no-referrer default.
    mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  if(!response.ok)throw Object.assign(Error(({401:'Your browser identity expired. Refresh to continue.',409:body?.action==='join'?'Check the code. The room may be full, started or expired.':path==='race'?'Race changed. Refresh to continue.':'Request conflicts with current state.',
    429:'Please wait a minute before trying again.',503:'Server capacity reached. Try again shortly.'})[response.status] || 'Request failed. Check your details and retry.'),{status:response.status});
  return response.json();
}
export function report(error){$('message').textContent=error.message;}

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
