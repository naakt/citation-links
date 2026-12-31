// Fixed-window, bounded in-memory admission control. Caddy overwrites the
// client-address header; the API port must never be published.
export function limiter({windowMs=60000,maxKeys=4096}={}){
  const entries=new Map();
  let nextSweep=0;
  return (key,max,now=Date.now())=>{
    if(now>=nextSweep){
      for(const [k,v] of entries)if(v.until<=now)entries.delete(k);
      nextSweep=now+windowMs;
    }
    let entry=entries.get(key);
    if(!entry || entry.until<=now){
      if(!entry && entries.size>=maxKeys)return false;
      entry={until:now+windowMs,count:0};
      entries.set(key,entry);
    }
    return ++entry.count<=max;
  };
}
