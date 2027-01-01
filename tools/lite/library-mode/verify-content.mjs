// CI / offline validator. The browser independently verifies the selected pack bytes.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateManifest,validateLevels} from '../../../lite/play/library-mode/content.mjs';
import {buildCatalog,prepareLibrary} from '../../../lite/play/library-mode/engine.mjs';
import {makeLayout} from '../../../lite/play/library-mode/levels.mjs';
const read=file=>readFileSync(new URL('../../../lite/play/library-mode/'+file,import.meta.url));
const manifest=validateManifest(JSON.parse(read('content-manifest.json')));
function checked(entry){
 const bytes=read(entry.file);
 if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Content digest or size mismatch: '+entry.id);
 return JSON.parse(bytes);
}
const levels=validateLevels(checked(manifest.levels));
for(const level of levels){const geometry=makeLayout(level),prepared=prepareLibrary(level,geometry);console.log(level.key+': '+prepared.eligible.length+' reachable physical slots')}
for(const entry of manifest.catalogues){
 const data=checked(entry);if(!/^[a-f0-9]{64}$/.test(data.sourceSha256??''))throw Error('Missing reviewed source hash: '+entry.id);const catalog=buildCatalog(data,{verifyAll:true});
 console.log(entry.id+': '+catalog.papers.length+' papers; '+catalog.challenges.length+' verified shortest paths');
}
