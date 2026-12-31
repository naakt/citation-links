import {randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const cookieName = '__Host-race';
const lifetime = 7 * 86400;
export function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(new Error('Rejected'), {status});
}

export function accounts(file, allowSignup) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS players(
      name TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions(
      hash TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(name), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
  `);
  const attempts = new Map();
  let active = 0;
  function authenticate(req) {
    const field = req.headers.cookie?.split(/;\s*/).find(x => x.startsWith(cookieName+'='));
    if (!field) return {};
    const hash = digest(field.slice(cookieName.length+1));
    const row = db.prepare('SELECT player FROM sessions WHERE hash=? AND expires>?').get(hash,Date.now());
    return {player:row?.player,hash};
  }
  function issue(res, value, seconds) {
    res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds);
  }
  async function account(req,res,input) {
    const {action,name,password} = input;
    if (action === 'logout') {
      const session = authenticate(req);
      if (session.hash) db.prepare('DELETE FROM sessions WHERE hash=?').run(session.hash);
      issue(res,'',0);
      return {player:null};
    }
    requireThat(action==='login'||(action==='register' && allowSignup),403);
    requireThat(typeof name==='string' && /^[a-z0-9_]{3,24}$/.test(name));
    requireThat(typeof password==='string' && password.length>=15 && password.length<=128);
    // Only the internal Caddy proxy can supply the client address.
    const ip = req.headers['x-race-client'] || req.socket.remoteAddress;
    const now = Date.now();
    for (const [key,record] of attempts) if (now>=record.until) attempts.delete(key);
    requireThat(active<2 && attempts.size<4096,429);
    const bucket = attempts.get(ip) || {until:now+60000,count:0};
    attempts.set(ip,bucket);
    requireThat(++bucket.count<=12,429);
    const saved = db.prepare('SELECT salt,verifier FROM players WHERE name=?').get(name);
    const salt = saved?.salt ?? randomBytes(16).toString('hex');
    active++;
    let key;
    try {
      key = await derive(password,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024});
    } finally { active--; }
    if (action==='register') {
      const inserted=db.prepare('INSERT OR IGNORE INTO players VALUES (?,?,?)').run(name,salt,key);
      requireThat(inserted.changes===1,409);
    } else {
      requireThat(saved && timingSafeEqual(saved.verifier,key),401);
    }
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(now,authenticate(req).hash??'');
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),name,now+lifetime*1000);
    issue(res,token,lifetime);
    return {player:name};
  }
  return {db,account,authenticate};
}
