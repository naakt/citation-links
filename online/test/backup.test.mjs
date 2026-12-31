import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,statSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {identities} from '../identity.mjs';
import {initRaces,raceRequest,current} from '../races.mjs';
import {snapshot} from '../backup.mjs';

test('live WAL snapshot restores committed guest and race consistently, refuses overwrite',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'citation-backup-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'online.sqlite'),destination=join(dir,'snapshot.sqlite');
  const {db}=identities(file);
  t.after(()=>db.close());
  initRaces(db);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('fixture','hash',9999999999999);
  raceRequest(db,'fixture',{action:'start'},1000);
  const race=current(db,'fixture',1000);
  await snapshot(file,destination);
  assert.equal(statSync(destination).mode&0o777,0o600);
  assert.equal(existsSync(destination+'-wal'),false);
  assert.equal(existsSync(destination+'-shm'),false);
  const copy=new DatabaseSync(destination,{readOnly:true});
  try{
    assert.equal(copy.prepare('SELECT name FROM players').get().name,'fixture');
    assert.equal(current(copy,'fixture',1000).id,race.id);
    assert.equal(copy.prepare('PRAGMA quick_check').get().quick_check,'ok');
    assert.equal(copy.prepare('PRAGMA journal_mode').get().journal_mode,'delete');
  }finally{copy.close();}
  await assert.rejects(snapshot(file,destination),/already exists/);
});
