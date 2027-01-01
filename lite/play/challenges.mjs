import {readThemePreference,dailyChallenge,shareFragment} from '../../shared/play/core.mjs';
import {fetchExplorationManifest,fetchExplorationGraph,shortestCitationPath} from '../../shared/play/explore-core.mjs';
import {challengeIndex,findChallenges,readSet,setFragment,setSize} from './challenge-sets.mjs';

const $=id=>document.getElementById(id);
function element(tag,text,style){
  const item=document.createElement(tag);
  item.textContent=text;
  if(style)item.className=style;
  return item;
}
try{
  const theme=readThemePreference(localStorage);
  if(theme!=='system')document.documentElement.dataset.theme=theme;
}catch{/* The system theme works without local storage. */}

async function init(){
  const set=readSet(location.hash);
  const manifest=await fetchExplorationManifest();
  const entry=set?manifest.find(e=>e.id===set.version):manifest.find(e=>e.active&&e.corpus==='arxiv');
  if(!entry)throw Error('This collection is unavailable. Try a current race.');
  const model=await fetchExplorationGraph(entry);
  const index=challengeIndex(model);
  const byId=new Map(index.map(row=>[row.challenge.id,row]));
  const review=id=>'./'+shareFragment(entry.id,id,300);
  const selected=new Set();
  const limit=8;
  let page=0,revision=0;
  function refreshSelection(){
    revision++;
    $('fallback').hidden=true;
    $('link-text').value='';
    $('count').textContent=selected.size+' of '+setSize+' selected';
    $('share-set').disabled=selected.size!==setSize;
    $('selection').replaceChildren();
    for(const id of selected){
      const row=byId.get(id);
      const li=element('li',row.start+' → '+row.target+' ');
      const remove=element('button','Remove','secondary');
      remove.type='button';
      remove.setAttribute('aria-label','Remove '+row.target);
      remove.onclick=()=>{
        selected.delete(id);
        refreshSelection();
        ($('selection').querySelector('button')||$('topic')).focus();
      };
      li.append(remove);
      $('selection').append(li);
    }
    for(const button of $('puzzles').querySelectorAll('[data-add]')){
      const added=selected.has(button.dataset.add);
      button.textContent=added?'In set · Remove':'Add to set';
      button.setAttribute('aria-pressed',String(added));
      button.disabled=!added&&selected.size===setSize;
    }
  }

  function card({challenge,start,target,openings}){
    const block=element('article','','panel');
    const direction=challenge.direction==='both'?'Both ways':'References only';
    block.append(element('p',challenge.minHops+' hops · '+direction+' · '+openings+(openings===1?' opening':' openings'),'muted small'));
    for(const [label,title] of [['Start',start],['Destination',target]]){
      const heading=element('h3',title);
      heading.prepend(element('span',label));
      block.append(heading);
    }
    const actions=element('div','','actions');
    const link=element('a','Review race ↗','primary');
    link.href=review(challenge.id);
    link.target='_blank';
    link.rel='noopener';
    link.setAttribute('aria-label','Review race to '+target+' in a new tab');
    actions.append(link);
    if(!set){
      const add=element('button','Add to set','secondary');
      add.type='button';
      add.dataset.add=challenge.id;
      add.onclick=()=>{
        if(selected.has(challenge.id))selected.delete(challenge.id);
        else if(selected.size<setSize)selected.add(challenge.id);
        refreshSelection();
      };
      actions.append(add);
    }
    block.append(actions);
    if(set){
      const reveal=element('details','');
      reveal.append(element('summary','Reveal one shortest route'));
      reveal.ontoggle=()=>{
        if(!reveal.open||reveal.querySelector('ol'))return;
        const path=shortestCitationPath(model,challenge.start,challenge.target,challenge.direction);
        const list=element('ol','');
        for(const id of path)list.append(element('li',model.papers.get(id).title));
        reveal.append(list);
      };
      block.append(reveal);
    }
    return block;
  }

  function render(){
    const matches=set?set.ids.map(id=>byId.get(id)):findChallenges(index,$('topic').value,$('direction').value,$('openings').value);
    if(matches.some(row=>!row))throw Error('A race is missing from this set. Ask for the complete link.');
    const pages=Math.ceil(matches.length/limit);
    $('matches').textContent=matches.length?matches.length+' of '+index.length+' races':'No matches. Try fewer words or clear the filters.';
    $('puzzles').replaceChildren(...matches.slice(page*limit,(page+1)*limit).map(card));
    $('pages').hidden=pages<=1;
    $('prev').disabled=page===0;
    $('next').disabled=page+1>=pages;
    $('page').textContent=(page+1)+' of '+pages;
    refreshSelection();
  }

  if(set){
    document.title='Shared races — Research Race Lite';
    $('page-title').textContent='Three races to try';
    $('matches-title').textContent='Play first, then compare routes';
    $('new-set').hidden=false;
  }else{
    const today=new Date();
    const daily=dailyChallenge(entry.id,[...model.challenges.values()],today);
    const row=byId.get(daily.id);
    $('daily-title').textContent='Daily race · '+today.toISOString().slice(0,10)+' UTC';
    $('daily-papers').textContent=row.start+' → '+row.target;
    $('daily-race').href=review(daily.id);
    for(const id of ['daily','filters','builder'])$(id).hidden=false;
    for(const id of ['topic','direction','openings'])$(id).oninput=()=>{page=0;render();};
    $('reset').onclick=()=>{
      for(const id of ['topic','direction','openings'])$(id).value='';
      page=0;
      render();
      $('topic').focus();
    };
    for(const [id,delta] of [['prev',-1],['next',1]])$(id).onclick=()=>{
      page+=delta;
      render();
      $('matches-title').focus();
    };
    $('share-set').onclick=async()=>{
      const current=revision;
      const link=new URL(location.href);
      link.search='';
      link.hash=setFragment(entry.id,[...selected]);
      try{
        await navigator.clipboard.writeText(link.href);
        if(current===revision)$('count').textContent='Set link copied';
      }catch{
        if(current!==revision)return;
        $('link-text').value=link.href;
        $('fallback').hidden=false;
        $('link-text').select();
      }
    };
  }
  render();
  $('load-status').hidden=true;
  $('results-panel').hidden=false;
}
window.addEventListener('hashchange',()=>location.reload());
init().catch(error=>{
  $('load-status').classList.remove('book-loading');
  $('load-status').textContent=error.message;
  $('recover').hidden=false;
});
