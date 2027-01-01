// Off-host restoration rehearsal. Never modifies the live players directory.
import {createReadStream,copyFileSync,constants,mkdirSync,chmodSync,lstatSync,existsSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
async function hash(file){
  const digest=createHash('sha256');for await(const chunk of createReadStream(file))digest.update(chunk);return digest.digest('hex');
}
export async function stageRestore(source,destination,expected){
  if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Expected trusted SHA-256');
  if(!lstatSync(source).isFile()||lstatSync(source).isSymbolicLink()||['-wal','-shm','-journal'].some(s=>existsSync(source+s)))throw Error('Use standalone verified snapshot');
  if(await hash(source)!==expected)throw Error('Snapshot SHA-256 mismatch');
  // Caller supplies a NEW private staging directory on an isolated workstation.
  // Never reuse an existing destination, even if it is empty.
  mkdirSync(destination,{mode:0o700});
  const file=join(destination,'online.sqlite');
  try{
    copyFileSync(source,file,constants.COPYFILE_EXCL);chmodSync(file,0o600);
    if(await hash(file)!==expected)throw Error('Staged snapshot mismatch');
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      if(db.prepare('PRAGMA quick_check').all().some(r=>r.quick_check!=='ok')||db.prepare('PRAGMA foreign_key_check').get())throw Error('SQLite integrity failure');
      if(db.prepare('PRAGMA journal_mode').get().journal_mode!=='delete')throw Error('Not a portable SQLite snapshot');
      const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
      if(!['players','races','rooms','members','waiting','results','progress'].every(t=>tables.has(t))||!db.prepare('PRAGMA table_info(results)').all().some(c=>c.name==='ranked'))throw Error('Incompatible current anonymous schema');
    }finally{db.close();}
    return file;
  }catch(error){rmSync(destination,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  if(process.argv.length!==5)throw Error('Usage: node restore-check.mjs SNAPSHOT NEW_STAGE_DIR TRUSTED_SHA256');
  try{await stageRestore(resolve(process.argv[2]),resolve(process.argv[3]),process.argv[4]);console.log('Verified compatible staged restore; live state unchanged.');}
  catch(error){console.error('Restore rehearsal failed:',error.message);process.exitCode=1;}
}
