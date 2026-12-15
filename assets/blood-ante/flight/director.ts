export const director = String.raw`
const html=doc.documentElement,meter=shell.querySelector('.flight-meter'),button=shell.querySelector('button');
const prompt=shell.querySelector('[data-return-prompt]');
let awaitingClick=returning||!!music,slow=false;
const touch=win.matchMedia('(pointer:coarse)').matches;
const reduced=win.matchMedia('(prefers-reduced-motion:reduce)').matches;
let canvas=shell.querySelector('canvas'),worker=null,url=null,send,menu,waiting=0;
let landingTimeout=0;
let maxProgress=-1,delivered=false,ended=false,entered=false;
const aspect=()=>shell.clientWidth/Math.max(1,shell.clientHeight);
function onSize(){send({aspect:aspect()})}
function onVisibility(){send({hidden:doc.hidden||html.hasAttribute?.('data-ba-platform-paused')})}
function land(){
  if(delivered)return;
  delivered=true;
  html.removeAttribute('data-ba-flight');
  doc.dispatchEvent(new win.Event('ba-paper-landed'));
  if(menu&&!reduced)menu.animate([{opacity:0},{opacity:1}],{duration:610,easing:'ease-out'});
}
function updateMeter(){
  meter.hidden=returning ? awaitingClick||entered||maxProgress>=100 : entered&&awaitingClick;
  button.hidden=(returning&&awaitingClick)||!slow||entered;
}
function continueFlight(){
  if(!menu||awaitingClick||ended)return;
  if(reduced){end();return}
  // A suspended OffscreenCanvas must never trap the player at 100%.
  if(win.setTimeout&&!landingTimeout)landingTimeout=win.setTimeout(end,10500);
  meter.style.opacity='0';
  send(touch?{finish:true,mobile:true}:{finish:true});
}
function enterGame(event){
  if(!awaitingClick||ended||event?.target===button)return;
  awaitingClick=false;
  html.removeAttribute('data-ba-return');
  shell.removeAttribute('data-audio-prompt');
  prompt.classList.remove('visible');
  updateMeter();
  continueFlight();
}
function blockInput(e){
  if(e.target===button)return;
  if(e.type==='keydown' && !e.metaKey && !e.ctrlKey && ['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)){
    e.stopImmediatePropagation();e.preventDefault();
    if(!e.repeat&&(e.key==='Enter'||e.key===' '))enterGame();
  }
}

function releaseWorker(){
  if(worker){worker.terminate();worker=null}
  if(url){win.URL.revokeObjectURL(url);url=null}
}
function end(){
  if(ended)return;
  if(landingTimeout)win.clearTimeout(landingTimeout);
  ended=true;win.cancelAnimationFrame(waiting);
  html.removeAttribute('data-ba-return');
  shell.removeEventListener('click',enterGame);
  win.removeEventListener('resize',onSize);win.removeEventListener('keydown',blockInput,true);
  doc.removeEventListener('visibilitychange',onVisibility);
  doc.removeEventListener('ba-platform-change',onVisibility);
  if(worker)releaseWorker();else send?.({stop:true});
  land();shell.remove();
}
function reply(message){
  if(ended)return;
  if(message.scene)shell.dataset.scene=message.scene;
  if(message.approach!==undefined && !delivered)
    doc.dispatchEvent(new win.CustomEvent('ba-flight-approach',{detail:message.approach}));
  if(message.landed)land();
  if(message.done)end();
}
function local(){
  if(ended)return;
  releaseWorker();
  // A transferred canvas cannot be reclaimed after a worker startup error.
  const spare=canvas.cloneNode(false);canvas.replaceWith(spare);canvas=spare;
  shell.dataset.mode='local';
  try{
    send=paintFlight(canvas,aspect(),reduced,reply);
    continueFlight();
  }catch(err){end();throw err}
}
function begin(){
  if(!reduced&&win.Worker&&win.OffscreenCanvas&&canvas.transferControlToOffscreen){
    try{
      // Keep the paper moving while engine compilation blocks the UI thread.
      const source='const paint='+paintFlight.toString()+';let input;onmessage=({data})=>{if(data.canvas)input=paint(data.canvas,data.aspect,false,msg=>postMessage(msg));else input(data)};';
      url=win.URL.createObjectURL(new win.Blob([source],{type:'text/javascript'}));
      worker=new win.Worker(url,{name:'Blood Ante · Paper'});
      worker.onmessage=e=>reply(e.data);
      worker.onerror=e=>{e.preventDefault();local()};
      send=msg=>worker?.postMessage(msg);
      const surface=canvas.transferControlToOffscreen();
      worker.postMessage({canvas:surface,aspect:aspect()},[surface]);
      shell.dataset.mode='worker';
      return;
    }catch{ /* Unsupported transfers use the same renderer in the UI. */ }
  }
  local();
}
function arrive(){
  if(entered||ended)return;
  entered=true;
  updateMeter();
  doc.body.append(shell);shell.style.background='transparent';button.hidden=true;
  const startedAt=win.performance.now();
  const deadline=startedAt+10000;
  function check(now){
    if(ended)return;
    // Keep the paper film opaque through the mobile WebGL first draw.
    // Bound the wait even if a suspended worker misses its ready event.
    if(html.hasAttribute?.('data-ba-preview')&&now<startedAt+30000){
      waiting=win.requestAnimationFrame(check);return;
    }
    menu=doc.querySelector('#game-ui .ba-title');
    if(!menu){
      if(now>deadline){end();return}
      waiting=win.requestAnimationFrame(check);return;
    }
    // Keep the audio prompt until playback or a gesture. Otherwise the
    // first tap can be Start, which immediately fades the opening track.
    continueFlight();
  }
  waiting=win.requestAnimationFrame(check);
}
function progress(state){
  const n=Math.max(0,Math.min(100,Math.floor(state.progress.percent||0)));
  if(n!==maxProgress){
    maxProgress=n;meter.setAttribute('aria-valuenow',String(n));
    meter.querySelector('i').style.width=n+'%';meter.querySelector('output').textContent=n+'%';
  }
  slow=state.slow;
  updateMeter();
  if(state.phase==='entered')arrive();
  if(['failed','destroyed','disabled'].includes(state.phase)){music?.dispose();end()}
}

button.onclick=()=>screen.reload();
html.setAttribute('data-ba-flight','');
win.addEventListener('resize',onSize);win.addEventListener('keydown',blockInput,true);
doc.addEventListener('visibilitychange',onVisibility);
doc.addEventListener('ba-platform-change',onVisibility);
if(awaitingClick){
  if(returning)html.setAttribute('data-ba-return','');
  else {
    // A real click also releases the cover if a device still refuses audio.
    // The music gesture listener retries playback before this click bubbles.
    shell.setAttribute('data-audio-prompt','');
    prompt.textContent='点击任意处开启声音并继续';
    music.ready.then(()=>enterGame());
  }
  prompt.hidden=false;
  void prompt.offsetWidth;
  prompt.classList.add('visible');
  shell.addEventListener('click',enterGame);
}
updateMeter();
begin();
if(html.hasAttribute?.('data-ba-platform-paused'))onVisibility();
const off=screen.subscribe(progress);
return ()=>{off();if(!entered){music?.dispose();end()}};
`;
