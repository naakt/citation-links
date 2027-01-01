import {randomBytes, randomInt, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const digest = value => createHash('sha256').update(value).digest('hex');
const cookieName = '__Host-race-guest';
export function clearGuestCookie(res){res.setHeader("Set-Cookie",cookieName+"=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0");}
export const lifetime = 30 * 86400;
const titles = ['Archivist','Astronomer','Botanist','Cartographer','Curator','Explorer','Librarian','Naturalist','Scholar','Tracker'];
export function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(new Error('Rejected'), {status});
}

// No account, password, submitted alias, email or browser fingerprint.
// The random bearer token is stored only as a digest on the server.
export function identities(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA journal_size_limit=8388608;
    PRAGMA wal_autocheckpoint=1000;
    PRAGMA cache_size=-4096;
    CREATE TABLE IF NOT EXISTS players(
      name TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS player_expiry ON players(expires);
  `);
  function authenticate(req, now=Date.now()) {
    const field = req.headers.cookie?.split(/;\s*/).find(x => x.startsWith(cookieName+'='));
    const token = field?.slice(cookieName.length+1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return {};
    const row = db.prepare('SELECT name FROM players WHERE hash=? AND expires>?').get(digest(token),now);
    return {player:row?.name, token};
  }
  function identify(req,res,now=Date.now()) {
    let {player,token}=authenticate(req,now);
    if (!player) {
      requireThat(db.prepare('SELECT count(*) AS n FROM players').get().n<5000,503);
      token=randomBytes(32).toString('base64url');
      // 48 bits of random suffix, with an explicit collision check.
      for(let attempts=0;attempts<4;attempts++){
        const name=titles[randomInt(titles.length)]+'-'+randomBytes(6).toString('hex');
        const result=db.prepare('INSERT OR IGNORE INTO players VALUES (?,?,?)')
          .run(name,digest(token),now+lifetime*1000);
        if(result.changes===1){player=name; break;}
      }
      requireThat(player,503);
    }else{
      db.prepare('UPDATE players SET expires=? WHERE name=?').run(now+lifetime*1000,player);
    }
    res.setHeader('Set-Cookie',cookieName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+lifetime);
    return {player};
  }
  return {db,identify,authenticate};
}
