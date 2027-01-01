import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {graphModel,linked} from '../../../../shared/play/core.mjs';
import {buildCatalog,LibraryGame} from '../../../../lite/play/library-mode/engine.mjs';
import {makeLayout} from '../../../../lite/play/library-mode/levels.mjs';
import {validateLevels} from '../../../../lite/play/library-mode/content.mjs';

const read=path=>JSON.parse(readFileSync(new URL('../../../../'+path,import.meta.url)));
test('every selectable paper and its relationship agree with the standard Lite race',()=>{
  const model=graphModel(read('shared/play/datasets/arxiv-2d6e219db979a52684123227.json'));
  const catalog=buildCatalog(read('lite/play/library-mode/catalog.json'));
  const [level]=validateLevels(read('lite/play/library-mode/levels.json'));
  const layout=makeLayout(level);
  assert.equal(model.papers.size,catalog.papers.length);
  for(const direction of ['both','references']){
    const game=new LibraryGame(level,layout,catalog,catalog.challenges.find(c=>c.direction===direction));
    for(const {id,index} of catalog.papers){
      game.current=index;
      const choices=game.legal().map(i=>[catalog.papers[i].id,game.relation(i)]);
      const expected=linked(model,id,direction).map(({paper,relation})=>[paper.id,relation]);
      assert.deepEqual(new Map(choices),new Map(expected),direction+' '+id);
    }
  }
});
