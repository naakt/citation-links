/** Bounded, versioned data shared by the race and the read-only explorers. */
import {VERSION_RE,graphModel,readBounded} from './core.mjs';

function validateEntry(e){
  if(typeof e?.id!=='string'||typeof e.corpus!=='string'||typeof e.sha256!=='string'||!VERSION_RE.test(e.id)||e.file!=='datasets/'+e.id+'.json'||!e.id.startsWith(e.corpus+'-')||
    !/^[a-f0-9]{64}$/.test(e.sha256)||!e.id.endsWith(e.sha256.slice(0,24))||
    !Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>10*1024*1024||
    typeof e.active!=='boolean'||typeof e.title!=='string'||e.title.length>100||
    !Number.isInteger(e.paperCount)||e.paperCount<3||e.paperCount>10000||
    !Number.isInteger(e.edgeCount)||e.edgeCount<2||e.edgeCount>100000||
    !Number.isInteger(e.challengeCount)||e.challengeCount<1||e.challengeCount>500)
    throw Error('Invalid public dataset entry.');
}

export function validatePublicManifest(m){
  if(m?.schemaVersion!==1||!Array.isArray(m.datasets)||!m.datasets.length||m.datasets.length>60)
    throw Error('Catalogue manifest is unavailable or invalid.');
  const ids=new Set();let total=0;
  for(const e of m.datasets){
    validateEntry(e);
    if(ids.has(e.id))throw Error('Duplicate public dataset entry.');
    total+=e.bytes;ids.add(e.id);
    if(total>50*1024*1024)throw Error('Catalogue exceeds the retained dataset budget.');
  }
  if(!m.datasets.some(e=>e.active))throw Error('No active public collection.');
  return m.datasets;
}
export async function readPublicManifest(response){
  if(!response.ok)throw Error('Catalogue could not be downloaded.');
  const bytes=await readBounded(response,65536);
  return validatePublicManifest(JSON.parse(new TextDecoder().decode(bytes)));
}

export async function fetchPublicManifest(signal){
  return readPublicManifest(await fetch('./manifest.json',{cache:'no-cache',signal}));
}

export async function fetchPublicGraph(entry,signal){
  // Only accept a manifest-shaped entry, including historical pinned graphs.
  validateEntry(entry);
  const r=await fetch('./'+entry.file,{cache:'force-cache',signal});
  if(!r.ok)throw Error('Dataset could not be downloaded.');
  const bytes=await readBounded(r,entry.bytes);
  if(bytes.byteLength!==entry.bytes)throw Error('Dataset size differs from manifest.');
  if(!globalThis.crypto?.subtle)throw Error('Use HTTPS or localhost to verify the dataset.');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==entry.sha256)throw Error('Dataset checksum did not match; retry after publication finishes.');
  const model=graphModel(JSON.parse(new TextDecoder().decode(bytes)));
  if(model.data.corpus!==entry.corpus||model.papers.size!==entry.paperCount||model.data.edges.length!==entry.edgeCount||
    model.challenges.size!==entry.challengeCount)throw Error('Dataset contents do not match manifest.');
  return model;
}
