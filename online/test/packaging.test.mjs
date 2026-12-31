import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('every explicit shared browser module copied into the API image is allowed by its build context',()=>{
  const docker=readFileSync(new URL('../Dockerfile',import.meta.url),'utf8');
  const ignore=readFileSync(new URL('../Dockerfile.dockerignore',import.meta.url),'utf8').split(/\r?\n/);
  const copies=docker.split(/\r?\n/).filter(line=>line.startsWith('COPY public-dashboard/play/')).flatMap(line=>line.split(/\s+/).slice(1,-1));
  assert.ok(copies.includes('public-dashboard/play/core.mjs'));
  for(const path of copies.filter(p=>p.endsWith('.mjs')))assert.ok(ignore.includes('!'+path),path+' is missing from Docker build context');
});
