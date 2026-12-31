export const THEME_KEY='research-race-lite-theme-v1';
export const LAYOUT_KEY='research-race-online-layout-v1';
export const normalizeTheme=value=>['light','dark','system'].includes(value)?value:'system';
export const normalizeLayout=value=>['mobile','desktop','auto'].includes(value)?value:'auto';
export function readPreference(storage,key,normalize){try{return normalize(storage.getItem(key));}catch{return normalize(null);}}
export function savePreference(storage,key,value,normalize){try{storage.setItem(key,normalize(value));return true;}catch{return false;}}
