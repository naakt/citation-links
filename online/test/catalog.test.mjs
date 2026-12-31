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

test('configured edition supports custom rules, route projection and private progression in the same version',async t=>{
  const {spawnSync}=await import('node:child_process');
  const {fileURLToPath}=await import('node:url');
  const file=fixture(t,data=>{data.challenges[0].id='c-12345678901234567890';data.papers.forEach(p=>{p.year=2018;p.authors='Synthetic QA';});});
  const script=`
    import assert from 'node:assert/strict';
    import {identities} from './online/identity.mjs';
    import {initRaces,raceRequest,version,catalog,leaderboard} from './online/races.mjs';
    import {progressView} from './online/progress.mjs';
    const {db}=identities(':memory:');initRaces(db);
    db.prepare('INSERT INTO players VALUES (?,?,?)').run('guest','hash',9999999999999);
    const c=catalog.options('standard').challenges[0];
    const settings={duration:300,maxHops:2,modifier:'standard',challenge:c.id,targetHint:false,linkHints:true,predictedHops:2,view:'graph'};
    let {race}=raceRequest(db,'guest',{action:'start',settings},1000);
    assert.equal(race.catalogVersion,version);assert.equal(race.targetId,null);
    assert.equal(race.route.target,null);assert.equal(race.ranked,false);
    for(const [i,destination] of ['W2','W3'].entries())race=raceRequest(db,'guest',{action:'move',id:race.id,sequence:race.sequence,destination},2000+i*1000).race;
    assert.equal(race.status,'complete');assert.deepEqual(race.route.trail,['W1','W2','W3']);
    assert.equal(race.cost.predictionPenalty,0);assert.equal(leaderboard(db).length,0);
    assert.ok(progressView(db,'guest',version).career.xp>0);db.close();
  `;
  const child=spawnSync(process.execPath,['--max-old-space-size=128','--input-type=module','-e',script],
    {cwd:fileURLToPath(new URL('../..',import.meta.url)),env:{...process.env,CITATION_CATALOG:file},encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);
});
