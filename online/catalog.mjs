// Only the bounded, immutable race edition is materialized in memory.
// The much larger indexed scholarly catalogue stays on the attached SSD.
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {graphModel,shortest} from '../public-dashboard/play/core.mjs';

export function loadCatalog(file) {
  const stat=statSync(file);
  if(!stat.isFile()||stat.size<4096||stat.size>4*1024**3)throw Error('Invalid catalogue file size');
  const db=new DatabaseSync(file,{readOnly:true,enableForeignKeyConstraints:true});
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA cache_size=-4096;');
    if(db.prepare('PRAGMA user_version').get().user_version!==1)throw Error('Unsupported catalogue schema');
    // Do not read an unchecked large blob; reject multiple editions.
    const editions=db.prepare('SELECT version,sha256,length(CAST(payload AS BLOB)) AS bytes FROM edition LIMIT 2').all();
    if(editions.length!==1)throw Error('Expected exactly one catalogue edition');
    const {version,sha256,bytes}=editions[0];
    if(!/^computer-[a-f0-9]{24}$/.test(version)||!(/^[a-f0-9]{64}$/.test(sha256))||
       !Number.isSafeInteger(bytes)||bytes<1||bytes>8*1024**2)throw Error('Invalid catalogue edition metadata');
    const {payload}=db.prepare('SELECT payload FROM edition WHERE version=?').get(version);
    const digest=createHash('sha256').update(payload).digest('hex');
    if(digest!==sha256||version!=='computer-'+digest.slice(0,24))throw Error('Catalogue edition digest mismatch');
    const data=JSON.parse(payload);
    if(data.corpus!=='computer'||data.papers?.length>5000||data.edges?.length>35000||
       new Set(data.challenges?.map(c=>c.target)).size>8)throw Error('Catalogue edition exceeds race limits');
    const model=graphModel(data);
    for(const id of model.papers.keys()){
      const degree=new Set([...model.outgoing.get(id),...model.incoming.get(id)]).size;
      if(degree>128)throw Error('Catalogue edition exceeds degree limit');
    }
    for(const c of model.challenges.values()){
      if(c.direction!=='both'||c.minHops<2||c.minHops>12||shortest(model,c.start,c.target,c.direction)!==c.minHops)
        throw Error('Invalid catalogue challenge');
    }
    return {version,model};
  }finally{db.close();}
}
