export const renderer = String.raw`
const ctx=canvas.getContext('2d',{alpha:true});
const ground=pavement(),flightStart=2.75,duration=3.45;
let W=768,t=0,last=0,frame=0,finish=Infinity,landed=false,scene='';
let pendingSize=true, hidden=false, stopped=false;
function resize(){
  W=Math.min(1024,Math.max(150,Math.round(432*aspect)));
  canvas.width=W;canvas.height=432;ctx.imageSmoothingEnabled=false;pendingSize=false;
}
function render(t,landing,shot){
  if(pendingSize)resize();
  const age=Math.max(0,Math.min(t,finish-.001)-flightStart),leg=Math.floor(age/duration),u=age/duration-leg,id=leg%4;
  const lift=smooth(1.36,3.04,t);
  const edge=W+92-(W+184)*smooth(-.06,.67,landing);
  ctx.clearRect(0,0,W,432);ctx.save();
  if(edge>-90){
    ctx.save();
    ctx.translate(0,Math.floor(-333*(1-lift)));
    if(lift>0){
      if(landing>=-.14*duration)panorama(id,u,t);
      else scenery(id,u,t);
    }
    ctx.restore();c=ctx;
    if(lift<1){
      const y=Math.round(352*lift-27*(1-lift)),h=Math.round(568-473*lift);
      ctx.drawImage(ground,Math.round((W-1280)/2-28*lift),y,1280,h);
      rect(0,y,W,Math.min(50,h),fade(y,Math.min(50,h),'#100e19cd','#100e1900'));
      for(let j=0;j<17;j++){
        const k=smooth(.38+j%4*.21,2.85+j%3*.3,t),x=W*.5-416+j*47+390*k;
        leaf(x,96+(j*89)%314+108*lift-314*k,6+j%9,j+11*k,j%2?'#a9542a':'#522b20');
      }
    }
    ctx.globalAlpha=.88;
    rect(0,302,W,130,fade(302,130,'#05040b00','#05040be8'));
    const shade=ctx.createRadialGradient(W/2,206,84,W/2,206,Math.max(W*.57,295));
    shade.addColorStop(0,'#11081900');shade.addColorStop(.65,'#07041146');shade.addColorStop(1,'#04030bd9');rect(0,0,W,432,shade);
  }
  ctx.restore();c=ctx;
  // The near corner of the last building passes the lens. Only the area
  // beyond its edge is cut out, exposing the actual 3D porch and open door.
  if(landing>=0){
    ctx.clearRect(Math.max(0,Math.floor(edge)),0,W,432);
    if(edge>-90){
      rect(edge-54,0,101,432,'#100e16');
      seed=716;
      brick(Math.floor(edge)-47,-7,80,446,29,'#3a2220');
      rect(edge+31,0,7,432,'#613727');rect(edge+39,0,8,432,'#221516');
      rect(edge-41,0,16,432,'#110f19');rect(edge-38,0,5,432,'#69362b');
      for(let j=0;j<4;j++)rect(edge-44,j*119+36,24,14,'#140e13');
    }
    emit({approach:shot});
  }
  ctx.save();ctx.globalAlpha=(1-smooth(.51,2.13,landing))*.8;
  for(let j=0;j<68;j++){
    const x=(j*413.47+W*20000-t*(30+j%79))%W,y=216+sin(t*.81+j*22)*201;
    rect(x,y,j%4===0?2:1,1,j%3?'#ffd48691':'#f1bd9ad4');
  }
  ctx.restore();
  if(shot<3.39)sheet(t,shot);

  const name=reduced?'still':landing>=0?'arrival':t<flightStart?'ground':['street','roof','mill','lane'][id];
  if(scene!==name){scene=name;emit({scene})}
}
function tick(now){
  if(stopped)return;
  const dt=last?Math.max(0,(now-last)*.001):0;
  if(!hidden&&(dt>=.016||!last||pendingSize)){
    last=now;t+=Math.min(.065,dt);
    const landing=Number.isFinite(finish)?t-finish:-1;
    // Let the open doorway come into view before accelerating through it.
    const shot=landing-.48*smooth(0,1.3,landing);
    if(!reduced||pendingSize)render(reduced?0:t,landing,shot);
    if(shot>=3.24&&!landed){landed=true;emit({landed:true})}
    if(shot>=3.42){emit({done:true});return}
  }
  if(!stopped)frame=requestAnimationFrame(tick);
}
tick(performance.now());
return function input(msg){
  if(msg.aspect){aspect=msg.aspect;pendingSize=true}
  if(msg.hidden!==undefined){hidden=msg.hidden;last=0}
  if(msg.finish&&!Number.isFinite(finish)){
    // A wipe already shows the next district, so let that shot play out.
    // On a phone start the doorway wipe promptly, but let an active district wipe finish.
    const phase=Math.max(0,t-flightStart)%duration;
    finish=msg.mobile?Math.max(flightStart,t)+(phase>=duration*.86?duration-phase+.04:.001):flightStart+Math.max(1,Math.ceil((t-flightStart)/duration+.14))*duration;
  }
  if(msg.stop){stopped=true;cancelAnimationFrame(frame)}
};
`;
