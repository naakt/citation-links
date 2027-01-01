import test from 'node:test';
import assert from 'node:assert/strict';
import {loadStages} from './load-client.mjs';
test('disposable soak stage controls cannot exceed certified 20 clients',()=>{
  assert.deepEqual(loadStages(),[5,10,20]);
  assert.deepEqual(loadStages('20'),[20]);
  for(const s of ['0','21','20,20','10,5','5,10,15,20','20;echo x','2.1',''])assert.throws(()=>loadStages(s));
});
