'use strict';
const tbody=(id)=>document.getElementById(id);
function cell(row,value){const td=document.createElement('td');td.textContent=String(value??'—');row.appendChild(td);return td;}
function paperCell(row,paper){const td=document.createElement('td');const doi=typeof paper.doi==='string'?paper.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,''):'';if(/^10\.\d{4,9}\/[\w.()/:;+-]+$/i.test(doi)){
 const a=document.createElement('a');a.href='https://doi.org/'+encodeURI(doi);a.rel='noopener noreferrer';a.textContent=paper.title;td.appendChild(a);
}else td.textContent=paper.title;row.appendChild(td);}
function render(id,records,columns,formatter){const target=tbody(id);target.replaceChildren();if(!Array.isArray(records)||!records.length){const tr=document.createElement('tr');const td=cell(tr,'No qualifying public data yet.');td.colSpan=columns;td.className='empty';target.appendChild(tr);return;}records.forEach((p,i)=>{const tr=document.createElement('tr');formatter(tr,p,i);target.appendChild(tr);});}
function time(ms){if(!Number.isFinite(ms))return '—';const s=Math.max(0,Math.floor(ms/1000));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
async function load(){try{
 const response=await fetch('./data/stats.json',{cache:'no-cache'});if(!response.ok)throw Error('Snapshot unavailable');const data=await response.json();if(data.schemaVersion!==1)throw Error('Unexpected snapshot version');
 document.getElementById('updated').textContent=`Last published: ${new Date(data.generatedAt).toLocaleString()} · Public minimum: ${data.minimumRooms} rooms per paper`;
 render('leaders',data.leaderboard,5,(r,p,i)=>{cell(r,i+1);cell(r,p.player);cell(r,p.wins);cell(r,p.finishes);cell(r,time(p.bestMs));});
 render('popular',data.popularTargets,4,(r,p,i)=>{cell(r,i+1);paperCell(r,p);cell(r,p.year);cell(r,p.races);});
 render('hardest',data.hardestTargets,6,(r,p,i)=>{cell(r,i+1);paperCell(r,p);cell(r,p.races);cell(r,p.attempts);cell(r,`${p.completionRate}%`);cell(r,p.avgFinishHops);});
 }catch(e){document.getElementById('updated').textContent=`Statistics unavailable: ${e.message}`;for(const [id,n] of [['leaders',5],['popular',4],['hardest',6]])render(id,[],n,()=>{});}}
load();
