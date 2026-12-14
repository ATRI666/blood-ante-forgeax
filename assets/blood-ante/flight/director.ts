export const director = String.raw`
const html=doc.documentElement,meter=shell.querySelector('.flight-meter'),button=shell.querySelector('button');
const reduced=win.matchMedia('(prefers-reduced-motion:reduce)').matches;
let canvas=shell.querySelector('canvas'),worker=null,url=null,send,menu,waiting=0;
let maxProgress=-1,delivered=false,ended=false,entered=false;
const aspect=()=>shell.clientWidth/Math.max(1,shell.clientHeight);
function onSize(){send({aspect:aspect()})}
function onVisibility(){send({hidden:doc.hidden})}
function land(){
  if(delivered)return;
  delivered=true;
  html.removeAttribute('data-ba-flight');
  doc.dispatchEvent(new win.Event('ba-paper-landed'));
  if(menu&&!reduced)menu.animate([{opacity:0},{opacity:1}],{duration:610,easing:'ease-out'});
}
function blockInput(e){
  if(e.target===button)return;
  if(e.type==='keydown' && !e.metaKey && !e.ctrlKey && ['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)){
    e.stopImmediatePropagation();e.preventDefault();
  }
}

function releaseWorker(){
  if(worker){worker.terminate();worker=null}
  if(url){win.URL.revokeObjectURL(url);url=null}
}
function end(){
  if(ended)return;
  ended=true;win.cancelAnimationFrame(waiting);
  win.removeEventListener('resize',onSize);win.removeEventListener('keydown',blockInput,true);
  doc.removeEventListener('visibilitychange',onVisibility);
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
    if(menu)send({finish:true});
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
      send=msg=>worker.postMessage(msg);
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
  doc.body.append(shell);shell.style.background='transparent';button.hidden=true;
  const deadline=win.performance.now()+10000;
  function check(now){
    if(ended)return;
    menu=doc.querySelector('#game-ui .ba-title');
    if(!menu){
      if(now>deadline){end();return}
      waiting=win.requestAnimationFrame(check);return;
    }
    if(reduced){end();return}
    meter.style.opacity='0';
    send({finish:true});
  }
  waiting=win.requestAnimationFrame(check);
}
function progress(state){
  const n=Math.max(0,Math.min(100,Math.floor(state.progress.percent||0)));
  if(n!==maxProgress){
    maxProgress=n;meter.setAttribute('aria-valuenow',String(n));
    meter.querySelector('i').style.width=n+'%';meter.querySelector('output').textContent=n+'%';
  }
  button.hidden=!state.slow||entered;
  if(state.phase==='entered')arrive();
  if(['failed','destroyed','disabled'].includes(state.phase))end();
}

button.onclick=()=>screen.reload();
html.setAttribute('data-ba-flight','');
win.addEventListener('resize',onSize);win.addEventListener('keydown',blockInput,true);
doc.addEventListener('visibilitychange',onVisibility);
begin();
const off=screen.subscribe(progress);
return ()=>{off();if(!entered)end()};
`;
