import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadCatalog} from '../catalog.mjs';

function fixture(t,modify=()=>{}){
  const dir=mkdtempSync(join(tmpdir(),'catalog-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'fixture.sqlite');
  const db=new DatabaseSync(file);
  const data={schemaVersion:1,corpus:'computer',
    papers:[1,2,3].map(n=>({id:'W'+n,title:'Paper '+n})),
    edges:[['W1','W2'],['W2','W3']],
    challenges:[{id:'c-test',start:'W1',target:'W3',direction:'both',minHops:2}]};
  modify(data);
  const payload=JSON.stringify(data),digest=createHash('sha256').update(payload).digest('hex');
  db.exec('PRAGMA user_version=1; CREATE TABLE edition(version TEXT,sha256 TEXT,payload TEXT)');
  db.prepare('INSERT INTO edition VALUES (?,?,?)').run('computer-'+digest.slice(0,24),digest,payload);
  db.close();
  return file;
}
test('load only bounded digest-pinned edition and reject tampering',t=>{
  const file=fixture(t);
  const {version,model}=loadCatalog(file);
  assert.match(version,/^computer-[a-f0-9]{24}$/);
  assert.equal(model.papers.size,3);
  const db=new DatabaseSync(file);
  db.exec("UPDATE edition SET sha256='wrong'");db.close();
  assert.throws(()=>loadCatalog(file));
});
test('reject incorrect shortest route and oversized degree',t=>{
  assert.throws(()=>loadCatalog(fixture(t,data=>data.challenges[0].minHops=1)));
  assert.throws(()=>loadCatalog(fixture(t,data=>{
    for(let i=4;i<140;i++){data.papers.push({id:'W'+i,title:'P'+i});data.edges.push(['W1','W'+i]);}
  })));
});
