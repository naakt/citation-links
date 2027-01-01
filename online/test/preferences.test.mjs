import test from 'node:test';
import assert from 'node:assert/strict';
import {THEME_KEY,LAYOUT_KEY,normalizeTheme,normalizeLayout,readPreference,savePreference} from '../ui/preferences.mjs';
test('appearance shares Lite theme but isolates online layout; storage denial is safe',()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  assert.equal(readPreference(storage,THEME_KEY,normalizeTheme),'system');
  savePreference(storage,THEME_KEY,'dark',normalizeTheme);
  savePreference(storage,LAYOUT_KEY,'mobile',normalizeLayout);
  assert.equal(readPreference(storage,THEME_KEY,normalizeTheme),'dark');
  assert.equal(readPreference(storage,LAYOUT_KEY,normalizeLayout),'mobile');
  assert.equal(readPreference(null,THEME_KEY,normalizeTheme),'system');
  assert.equal(savePreference(null,LAYOUT_KEY,'desktop',normalizeLayout),false);
  assert.equal(normalizeTheme('unsafe'),'system');
});
