import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('every explicit shared browser module copied into the API image is allowed by its build context',()=>{
  const docker=readFileSync(new URL('../Dockerfile',import.meta.url),'utf8');
  const ignore=readFileSync(new URL('../Dockerfile.dockerignore',import.meta.url),'utf8').split(/\r?\n/);
  const copies=docker.split(/\r?\n/).filter(line=>line.startsWith('COPY shared/play/')).flatMap(line=>line.split(/\s+/).slice(1,-1));
  assert.ok(copies.includes('shared/play/core.mjs'));
  for(const path of copies.filter(p=>p.endsWith('.mjs')))assert.ok(ignore.includes('!'+path),path+' is missing from Docker build context');
});

test('shared modules resolve their static imports within shared source',async()=>{
  // Parse module requests with Node's own parser without evaluating browser code.
  const {execFileSync}=await import('node:child_process');
  execFileSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',`
    import {SourceTextModule} from 'node:vm';
    import {readdirSync,readFileSync,statSync} from 'node:fs';
    import assert from 'node:assert/strict';
    import {resolve,dirname,relative,isAbsolute} from 'node:path';
    const root=resolve('shared');
    for(const name of readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.mjs'))){
      const file=resolve(root,name);
      for(const {specifier} of new SourceTextModule(readFileSync(file,'utf8')).moduleRequests){
        const dependency=resolve(dirname(file),specifier);
        const path=relative(root,dependency);
        assert.ok(specifier.startsWith('.') && !path.startsWith('..') && !isAbsolute(path) &&
          statSync(dependency).isFile(), name+' imports '+specifier);
      }
    }
  `],{cwd:new URL('../../',import.meta.url)});
});

test('importing the browser client and page helpers performs no guest or DOM work',async()=>{
  const {api}=await import('../ui/api.mjs');
  const {startPage}=await import('../ui/page.mjs');
  assert.equal(typeof api,'function');
  assert.equal(typeof startPage,'function');
});
