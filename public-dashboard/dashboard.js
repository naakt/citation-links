'use strict';
const tbody=(id)=>document.getElementById(id);
function cell(row,value){const td=document.createElement('td');td.textContent=String(value??'—');row.appendChild(td);return td;}
function paperCell(row,paper){const td=document.createElement('td');const doi=typeof paper.doi==='string'?paper.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,''):'';if(/^10\.\d{4,9}\/[\w.()/:;+-]+$/i.test(doi)&&!doi.split('/').some(part=>part==='.'||part==='..')){
 const a=document.createElement('a');a.href='https://doi.org/'+encodeURI(doi);a.rel='noopener noreferrer';a.textContent=paper.title;td.appendChild(a);
}else td.textContent=paper.title;row.appendChild(td);}
function render(id,records,columns,formatter){const target=tbody(id);target.replaceChildren();if(!Array.isArray(records)||!records.length){const tr=document.createElement('tr');const td=cell(tr,'No qualifying public data yet.');td.colSpan=columns;td.className='empty';target.appendChild(tr);return;}records.forEach((p,i)=>{const tr=document.createElement('tr');formatter(tr,p,i);target.appendChild(tr);});}
function time(ms){if(!Number.isFinite(ms))return '—';const s=Math.max(0,Math.floor(ms/1000));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
// The publication gate limits this snapshot to 256 KiB and 100 rows per table.
async function readStats(response){
 const limit=256*1024;if(!response.body?.getReader)throw Error('Snapshot unreadable');
 const reader=response.body.getReader(),bytes=new Uint8Array(limit);let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(size+value.length>limit)throw Error('Snapshot exceeds size limit');bytes.set(value,size);size+=value.length;}}
 catch(error){try{await reader.cancel();}catch{}throw error;}finally{reader.releaseLock();}
 let data;try{data=JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));}catch{throw Error('Snapshot unreadable');}
 if(data?.schemaVersion!==1||!['leaderboard','popularTargets','hardestTargets'].every(key=>Array.isArray(data[key])&&data[key].length<=100&&data[key].every(p=>p&&typeof p==='object'&&!Array.isArray(p))))throw Error('Unexpected snapshot shape');
 return data;
}
async function load(){try{
 const response=await fetch('./data/stats.json',{cache:'no-cache'});if(!response.ok)throw Error('Snapshot unavailable');const data=await readStats(response);
 document.getElementById('updated').textContent=`Last published: ${new Date(data.generatedAt).toLocaleString()} · Public minimum: ${data.minimumRooms} rooms per paper`;
 render('leaders',data.leaderboard,5,(r,p,i)=>{cell(r,i+1);cell(r,p.player);cell(r,p.wins);cell(r,p.finishes);cell(r,time(p.bestMs));});
 render('popular',data.popularTargets,4,(r,p,i)=>{cell(r,i+1);paperCell(r,p);cell(r,p.year);cell(r,p.races);});
 render('hardest',data.hardestTargets,6,(r,p,i)=>{cell(r,i+1);paperCell(r,p);cell(r,p.races);cell(r,p.attempts);cell(r,`${p.completionRate}%`);cell(r,p.avgFinishHops);});
 }catch(e){document.getElementById('updated').textContent=`Statistics unavailable: ${e.message}`;for(const [id,n] of [['leaders',5],['popular',4],['hardest',6]])render(id,[],n,()=>{});}}
load();
