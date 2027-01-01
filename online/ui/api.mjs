export const $=id=>document.getElementById(id);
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
