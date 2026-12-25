/**
 * SERVER-ONLY REFERENCE; NOT USED OR DEPLOYED BY RESEARCH RACE LITE.
 *
 * The caller must implement a real authentication adapter, an independently
 * verified immutable dataset loader, and atomic durable session transactions.
 * No HTTP handler, account store, credential, cookie or client import exists.
 */
import {randomUUID,createHash} from 'node:crypto';
import {COST_VERSION,DURATIONS,graphModel,validModifier,modifiedChallenge,shortest,newRace,move,backtrack,useLinkHint,expire,completedRaceCost} from '../../../public-dashboard/play/core.mjs';
import {MAX_EVIDENCE_HOPS} from '../../../public-dashboard/play/race-evidence.mjs';

const PUBLIC_VERSION=/^(arxiv|computer)-[0-9a-f]{24}$/;
const CHALLENGE=/^c-[0-9a-f]{20}$/;
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const startFields=['version','challenge','duration','modifier','targetHint','predictedHops'];

/**
 * authenticate(context): verify a real server-side session or token through
 * the configured identity provider. Return {subject} only on successful
 * authentication; never trust a subject, role or "authenticated" flag from
 * a submitted request body.
 * loadTrustedSnapshot(version): return {bytes: Uint8Array, sha256} from a trusted
 * server manifest and storage, never request-provided bytes or digests.
 * repository.create(session): atomically insert (reject existing ID).
 * repository.transact(id, callback): lock row, call callback(session), atomically
 * persist returned {session,result}, then return result; abort on throw. All
 * instances must use the same durable transaction authority.
 *
 * No adapter is implemented for a real deployment; fail closed if absent.
 */
export function createRankedVerifier({authenticate,loadTrustedSnapshot,repository,now=Date.now}={}){
  if(typeof authenticate!=='function'||typeof loadTrustedSnapshot!=='function'||typeof repository?.create!=='function'||
    typeof repository?.transact!=='function'||typeof now!=='function')throw Error('Ranked verifier requires trusted server adapters');
  async function subject(context){
    let identity;try{identity=await authenticate(context);}catch{throw Error('Authentication required');}
    if(typeof identity?.subject!=='string'||identity.subject.length<1||identity.subject.length>128||/[\x00-\x1f\x7f]/.test(identity.subject))throw Error('Authentication required');
    return identity.subject;
  }
  const verifiedModels=new Map();
  async function modelFor(version){
    if(verifiedModels.has(version))return verifiedModels.get(version);
    const snapshot=await loadTrustedSnapshot(version),bytes=snapshot?.bytes,hash=snapshot?.sha256;
    if(!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>10*1024*1024||
      typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash)||!version.endsWith(hash.slice(0,24))||
      createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Pinned public snapshot unavailable');
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),model=graphModel(data);
    if(!version.startsWith(data.corpus+'-'))throw Error('Pinned public snapshot unavailable');
    if(verifiedModels.size>=4)verifiedModels.delete(verifiedModels.keys().next().value);
    verifiedModels.set(version,model);return model;
  }
  function time(){
    const t=now();if(!Number.isSafeInteger(t)||t<0)throw Error('Server clock unavailable');
    return t;
  }
  function resultFor(session,at){
    const r=session.race,cost=completedRaceCost(r);
    return {sessionId:session.id,sequence:session.sequence,status:r.status,current:r.current,
      hops:r.moves.length,manualHints:r.manualHints,rescueUsed:r.rescueUsed,
      remainingMs:Math.max(0,r.deadline-at),cost:cost??null};
  }
  async function start(context,config){
    const owner=await subject(context);
    if(!exact(config,startFields)||typeof config.version!=='string'||!PUBLIC_VERSION.test(config.version)||
      typeof config.challenge!=='string'||!CHALLENGE.test(config.challenge)||!DURATIONS.includes(config.duration)||
      !validModifier(config.modifier)||typeof config.targetHint!=='boolean'||(config.modifier==='hardcore'&&config.targetHint)||
      !(config.predictedHops===null||Number.isSafeInteger(config.predictedHops)))throw Error('Invalid ranked configuration');
    const model=await modelFor(config.version),challenge=model.challenges.get(config.challenge);
    const checked=modifiedChallenge(model,challenge,config.modifier);
    if(!checked||(config.modifier!=='historical'&&shortest(model,checked.start,checked.target,checked.direction)!==checked.minHops))throw Error('Invalid ranked challenge');
    const at=time(),race=newRace(model,challenge,config.duration,at,config.targetHint,true,config.predictedHops,config.modifier);
    const session={id:randomUUID(),owner,version:config.version,costVersion:COST_VERSION,sequence:0,lastAt:at,race};
    await repository.create(session);
    return resultFor(session,at);
  }
  /** One authenticated action at a time; no posted elapsed time or result. */
  async function step(context,request){
    const owner=await subject(context);
    if(!request||!['move','backtrack','hint'].includes(request.action)||
      !exact(request,request.action==='move'?['sessionId','sequence','action','destination']:['sessionId','sequence','action'])||
      typeof request.sessionId!=='string'||!ID.test(request.sessionId)||!Number.isSafeInteger(request.sequence)||request.sequence<1||
      (request.action==='move'&&(typeof request.destination!=='string'||request.destination.length<1||request.destination.length>128)))throw Error('Invalid ranked action');
    return repository.transact(request.sessionId,async session=>{
      // Generic rejection avoids revealing other users' session existence.
      if(!session||session.owner!==owner)throw Error('Ranked session unavailable');
      if(session.race.status!=='running'||session.costVersion!==COST_VERSION||request.sequence!==session.sequence+1)throw Error('Stale or completed ranked session');
      const model=await modelFor(session.version),at=time();
      if(at<session.lastAt)throw Error('Server clock moved backwards');
      let race=expire(session.race,at);
      if(race.status==='running'){
        if(race.moves.length>=MAX_EVIDENCE_HOPS)throw Error('Ranked route limit reached');
        const prior=race;
        if(request.action==='move')race=move(model,race,request.destination,at);
        else if(request.action==='backtrack')race=backtrack(model,race,at);
        else race=useLinkHint(model,race,at);
        if(race===prior)throw Error('Ranked action not permitted');
      }
      const updated={...session,race,sequence:request.sequence,lastAt:at};
      // Completion and score are committed with this same transaction. A
      // retried final step cannot award a second result; it is stale.
      return {session:updated,result:resultFor(updated,at)};
    });
  }
  return Object.freeze({start,step});
}
