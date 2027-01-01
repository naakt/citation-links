import {startPage} from './page.mjs';
startPage();
const steps = [...document.querySelectorAll('.guide-steps li')];
const start = document.querySelector('#guide-start');
const actions = document.querySelector('#guide-actions');
const next = document.querySelector('#guide-next');
const back = document.querySelector('#guide-back');
let index = 0;
function showStep(position) {
  index = position;
  steps.forEach((step, i) => { step.hidden = i !== index; });
  steps[index].setAttribute('tabindex', '-1');
  steps[index].focus();
  back.disabled = index === 0;
  next.textContent = index === steps.length - 1 ? 'Finish' : 'Next';
}
function closeGuide() {
  actions.hidden = true;
  start.hidden = false;
  steps.forEach(step => { step.hidden = false; });
  start.focus();
}
start.onclick = () => { start.hidden = true; actions.hidden = false; showStep(0); };
back.onclick = () => showStep(index - 1);
next.onclick = () => index === steps.length - 1 ? closeGuide() : showStep(index + 1);
document.querySelector('#guide-exit').onclick = closeGuide;
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !actions.hidden) closeGuide(); });
const practice = document.querySelector('#practice-hop');
practice.onclick = () => {
  document.querySelector('#practice-result').textContent = 'Urban Tree Cover · Destination reached in one hop.';
};

start.hidden = false;
practice.hidden = false;
