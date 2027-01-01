// Original, procedural art direction. No borrowed character or cover assets.
const family=(name,leather,ink,metal)=>Object.freeze({name,leather,ink,metal});
export const BINDINGS=Object.freeze([
 family('Gilt-tooled oxblood calf','#673331','#3b2425','#c6a56b'),
 family('Blind-tooled walnut leather','#65432e','#38291f','#9d7951'),
 family('Verdigris morocco','#334f45','#1e342f','#b4a779'),
 family('Midnight leather and brass','#303d52','#1a2636','#c7aa72'),
 family('Speckled golden calf','#99774b','#5b4431','#e0c185'),
 family('Blackened leather and silver','#3d3638','#242129','#b9b4a4'),
 family('Burgundy goatskin','#643a49','#3b2637','#c2a16b'),
 family('Olive panel binding','#626044','#353c2d','#bfa66b')
]);
export const ORNAMENTS=Object.freeze(['Raised bands','Cambridge-inspired panels','Compass rose','Botanical tooling','Brass clasp','Star medallion']);
export const CLASSICS=Object.freeze([
 {title:'Beowulf',author:'Anonymous · Old English',period:'Early medieval epic'},
 {title:'Sir Gawain and the Green Knight',author:'Anonymous · Middle English',period:'Medieval romance'},
 {title:'Pearl',author:'Anonymous · Middle English',period:'Medieval poem'},
 {title:'The Canterbury Tales',author:'Geoffrey Chaucer',period:'Late medieval tales'},
 {title:'Shakespeare’s First Folio',author:'William Shakespeare',period:'1623 collected plays'},
 {title:'Micrographia',author:'Robert Hooke',period:'1665 natural philosophy'},
 {title:'The Faerie Queene',author:'Edmund Spenser',period:'1590–1596 epic poem'},
 {title:'Paradise Lost',author:'John Milton',period:'1667 epic poem'}
].map(Object.freeze));
export const FICTIONALS=Object.freeze([
 'The Lantern Index','Atlas of the Unwritten Stars','The Ashen Bestiary','A Compendium of Forgotten Signs',
 'Treatise on Moonlit Gardens','Catalogus Noctis','The Gilded Observatory','The Clockwork Herbarium',
 'The Keeper’s Register','The Geometry of Shadows','Herbs of the Winter Court','The Ninefold Codex',
 'The Silver Astrolabe','The Book of Silent Rivers','A Catalogue of Imaginary Beasts','The Sable Almanac'
]);
export function artHash(id){let n=(Number(id)>>>0)^0x85ebca6b;n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return (n^(n>>>16))>>>0;}
export function bookArt(uid){const n=artHash(uid),material=n%8,ornament=(n>>>8)%6;return {material,ornament,index:ornament*8+material,binding:BINDINGS[material],pattern:ORNAMENTS[ornament]}}
export function decorativeTitle(uid){const n=artHash(uid+5651);return n%5===0?{...CLASSICS[(n>>>9)%CLASSICS.length],kind:'classic'}:{title:FICTIONALS[(n>>>9)%FICTIONALS.length],author:'Imagined archive',period:'Original fictional title',kind:'fictional'}}
export const CHARACTER_STYLES=Object.freeze([
 Object.freeze({name:'Mira',role:'Librarian',description:'Keeper of the sealed stacks · Oxblood hood and ember keys',coat:'#783c43',shadow:'#472b35',trim:'#c6a66f',skin:'#976648',hair:'#332622',shirt:'#d4b992',belt:'#4b3029',type:'curator'}),
 Object.freeze({name:'Theo',role:'Archivist',description:'Reader of the night sky · Indigo robes and a star atlas',coat:'#424c68',shadow:'#293245',trim:'#c2a575',skin:'#c8a07b',hair:'#b8b2a1',shirt:'#d2c4a4',belt:'#523d2e',type:'archivist'}),
 Object.freeze({name:'Sofia',role:'Researcher',description:'Scholar of the wilds · Raven quill and a verdigris herbarium',coat:'#4e6653',shadow:'#304638',trim:'#bab183',skin:'#d0a080',hair:'#57372a',shirt:'#ddc39c',belt:'#68452f',type:'naturalist'}),
 Object.freeze({name:'Player',role:'Visiting scholar',description:'Slate travelling coat, leather satchel and brass fastenings',coat:'#52636b',shadow:'#35454c',trim:'#be9e72',skin:'#bd9474',hair:'#493a30',shirt:'#cdbb98',belt:'#80573a',type:'player'})
]);
