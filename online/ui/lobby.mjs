import {startPage} from './page.mjs';

if(location.hash==='#how-to-play')location.replace('./how-to-play.html');
else startPage();
