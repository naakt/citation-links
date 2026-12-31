import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,chmodSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// Native SQLite online backup includes committed WAL data without copying
// live WAL/SHM files or stopping a race. No network or new API endpoint.
export async function snapshot(file,destination){
  if(existsSync(destination))throw Error('Destination already exists');
  const db=new DatabaseSync(file,{readOnly:true});
  try{await backup(db,destination,{rate:64});}
  finally{db.close();}
  chmodSync(destination,0o600);
  // Normalize the private copy to DELETE journal mode. The source remains
  // WAL; a portable backup must be one file and leave no WAL/SHM sidecars.
  const check=new DatabaseSync(destination);
  try{
    if(check.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')throw Error('Backup journal conversion failed');
    if(check.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Backup quick_check failed');
    if(check.prepare('PRAGMA foreign_key_check').get())throw Error('Backup foreign keys invalid');
  }finally{check.close();}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  // CLI runs only within the existing non-root API container.
  const path=mkdtempSync('/state/.snapshot-');
  try{
    const destination=join(path,'online.sqlite');
    await snapshot('/state/online.sqlite',destination);
    console.log(destination);
  }catch(error){
    rmSync(path,{recursive:true,force:true});
    console.error('Snapshot failed',error.code??'internal');
    process.exitCode=1;
  }
}
