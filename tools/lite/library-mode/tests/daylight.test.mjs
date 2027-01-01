import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LibraryClock,daylight,windowBays,panePoint,throughArch,traceLight,scholarLight} from '../../../../lite/play/library-mode/daylight.mjs';
import {LightField} from '../../../../lite/play/library-mode/shafts.mjs';
import {glassMesh} from '../../../../lite/play/library-mode/glass.mjs';
import {makeLayout} from '../../../../lite/play/library-mode/levels.mjs';
import {validateLevels} from '../../../../lite/play/library-mode/content.mjs';

const levels=validateLevels(JSON.parse(readFileSync(new URL('../../../../lite/play/library-mode/levels.json',import.meta.url))));

test('active time, midnight, local civil time and fixed reduced-motion preview',()=>{
  const clock=new LibraryClock();
  assert.equal(clock.label,'08:30');
  clock.advance(30);
  assert.equal(clock.label,'09:30');
  clock.advance(15*30);
  assert.equal(clock.label,'00:30');
  clock.advance(720);
  assert.equal(clock.label,'00:30');
  clock.mode='local';
  clock.advance(0,new Date(2026,1,1,19,45,17));
  assert.equal(clock.label,'19:45');
  clock.setMinutes(1439);
  clock.advance(120);
  assert.equal(clock.label,'23:59');
  const still=new LibraryClock(true);
  assert.equal(still.mode,'fixed');
  assert.equal(still.advance(7200),8.5);
});

test('sun crosses east to west, fades at the horizon and gives way to cool moonlight',()=>{
  for(let m=0;m<1440;m+=5){
    const sky=daylight(m/60);
    assert.ok(Math.abs(Math.hypot(...sky.direction)-1)<1e-6);
    assert.ok(sky.direction[1]<0&&sky.power>=0&&sky.power<=1);
  }
  assert.ok(daylight(8).direction[0]<0&&daylight(16).direction[0]>0);
  assert.ok(daylight(12).direction[1]<daylight(8).direction[1]);
  assert.ok(daylight(8).tint[2]<daylight(12).tint[2]);
  assert.equal(daylight(6).power,0);
  assert.equal(daylight(18).power,0);
  assert.ok(daylight(23).power>0&&daylight(23).power<daylight(9).power);
  assert.ok(daylight(23).tint[0]<daylight(23).tint[2]);
});

test('sun samples stop at shelving, floors and walls including parallel slab boundaries',()=>{
  const point=[2,5,-4],direction=[0,-.6,.8],size=[16,16];
  assert.deepEqual(traceLight(point,direction,size,[[2,4,0,1,3]]),{end:5,plane:2});
  assert.equal(traceLight(point,direction,size,[[3,4,0,1,3]]).end,5/.6);
  assert.equal(traceLight(point,direction,size,[[1,4,0,1,1]]).end,5/.6);
  assert.equal(traceLight(point,[0,-.2,.98],size,[]).plane,2);
  assert.equal(throughArch(.02,.1),false);
  assert.equal(throughArch(.5,.2),true);
});

test('a scholar in a stained-glass shaft receives light until a stack blocks it',()=>{
  const level=levels[0],sun=daylight(8.5),bays=windowBays(level);
  const bay=bays.find(b=>b.axis===0&&b.side===1&&b.center<0);
  const origin=panePoint(bay,.5,.5),reach=(1.26-origin[1])/sun.direction[1];
  const pos=origin.map((v,i)=>v+reach*sun.direction[i]);
  const field={level,sun,bays,boxes:[]};
  assert.ok(scholarLight(pos,field)>.8);
  const x=(origin[0]+pos[0])/2;
  field.boxes.push([x-.5,x+.5,-15,15,7]);
  assert.equal(scholarLight(pos,field),0);
});

test('all seven rooms cast bounded finite beams and shaft dust at every quality',()=>{
  for(const level of levels){
    const layout=makeLayout(level),bays=windowBays(level);
    assert.equal(glassMesh(bays).length,bays.length*6*5);
    assert.ok(bays.every(b=>b.height>3));
    let lastSize=0;
    for(const detail of ['low','medium','high']){
      const field=new LightField(level,layout.obstacles,detail);
      const size=field.beams.byteLength+field.motes.byteLength+field.patches.byteLength;
      assert.ok(size>lastSize&&size<2*1024*1024);
      lastSize=size;
      for(const hour of [8.5,12,16,22]){
        assert.ok(field.update(hour));
        assert.equal(field.update(hour),false);
        assert.ok(field.beamCount>0&&field.beamCount%6===0);
        assert.equal(field.beamCount,field.moteCount*3);
        assert.ok(field.patchCount<=field.beamCount);
        for(const [array,length] of [[field.beams,field.beamCount*7],[field.motes,field.moteCount*7],[field.patches,field.patchCount*5]]){
          assert.ok(length<=array.length);
          assert.ok(array.subarray(0,length).every(Number.isFinite));
        }
      }
      field.update(18);
      assert.equal(field.beamCount+field.patchCount+field.moteCount,0);
    }
  }
});
