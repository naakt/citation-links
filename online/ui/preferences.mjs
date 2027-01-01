export const THEME_KEY='research-race-lite-theme-v1';
export const LAYOUT_KEY='research-race-online-layout-v1';
export const normalizeTheme=value=>['light','dark','system'].includes(value)?value:'system';
export const normalizeLayout=value=>['mobile','desktop','auto'].includes(value)?value:'auto';
export function readPreference(storage,key,normalize){try{return normalize(storage.getItem(key));}catch{return normalize(null);}}
export function savePreference(storage,key,value,normalize){try{storage.setItem(key,normalize(value));return true;}catch{return false;}}

export function bindAppearance(themeControl, layoutControl) {
  let storage;
  try { storage = window.localStorage; } catch {}
  const root = document.documentElement;
  function apply(theme, layout) {
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    if (layout === 'auto') delete root.dataset.layout;
    else root.dataset.layout = layout;
    if (themeControl) themeControl.value = theme;
    if (layoutControl) layoutControl.value = layout;
  }
  function load() {
    apply(readPreference(storage, THEME_KEY, normalizeTheme), readPreference(storage, LAYOUT_KEY, normalizeLayout));
  }
  if (themeControl && layoutControl) {
    themeControl.onchange = () => {
      savePreference(storage, THEME_KEY, themeControl.value, normalizeTheme);
      apply(themeControl.value, layoutControl.value);
    };
    layoutControl.onchange = () => {
      savePreference(storage, LAYOUT_KEY, layoutControl.value, normalizeLayout);
      apply(themeControl.value, layoutControl.value);
    };
  }
  window.addEventListener('storage', event => {
    if ([null, THEME_KEY, LAYOUT_KEY].includes(event.key)) load();
  });
  load();
  if(themeControl && layoutControl){
    themeControl.disabled=false;
    layoutControl.disabled=false;
  }
}
