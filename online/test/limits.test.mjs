import test from 'node:test';
import assert from 'node:assert/strict';
import {limiter} from '../limits.mjs';
test('rate windows and bounded admission map',()=>{
  const take=limiter({maxKeys:2,windowMs:1000});
  assert.equal(take('a',2,0),true);
  assert.equal(take('a',2,1),true);
  assert.equal(take('a',2,2),false);
  assert.equal(take('b',2,2),true);
  assert.equal(take('c',2,2),false);
  assert.equal(take('c',2,1002),true);
});
