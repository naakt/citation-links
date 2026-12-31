import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';

test('registration, protected session, logout, login, mismatched origins and closed signup',async t=>{
  const origin='https://game.example.org';
  const user={name:'fixture',password:crypto.randomUUID()};
  for(const signup of [false,true]){
    const app=createApp({file:':memory:',origin,signup});
    await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
    t.after(()=>app.close());
    const base='http://127.0.0.1:'+app.address().port+'/online/';
    let cookie='';
    const post=(body,from=origin)=>fetch(base+'account',{method:'POST',headers:{origin:from,cookie,'content-type':'application/json'},body:JSON.stringify(body)});
    const me=()=>fetch(base+'me',{headers:{cookie}}).then(r=>r.json());
    const register={action:'register',...user};
    assert.equal((await post(register,'https://other.invalid')).status,403);
    const result=await post(register);
    if(!signup){assert.equal(result.status,403);continue;}
    assert.equal(result.status,200);
    const header=result.headers.get('set-cookie');
    assert.match(header,/Secure; HttpOnly; SameSite=Strict/);
    cookie=header.split(';')[0];
    assert.equal((await me()).player,user.name);
    await post({action:'logout'});
    assert.equal((await me()).player,null);
    assert.equal((await post({...user,action:'login',password:crypto.randomUUID()})).status,401);
    assert.equal((await post({...user,action:'login'})).status,200);
    assert.equal((await me()).player,null);
  }
});
