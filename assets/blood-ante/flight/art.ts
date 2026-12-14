export const art = String.raw`

// Pixel scenery is painted once per district, in separate depth planes.
const pi=Math.PI, sin=Math.sin, cos=Math.cos, mix=(a,b,k)=>a+(b-a)*k;
const clamp=x=>Math.max(0,Math.min(1,x));
function smooth(a,b,t){const k=clamp((t-a)/(b-a));return k*k*(3-2*k)}
function surface(w,h){
  const el=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  el.width=w;el.height=h;
  return el.getContext('2d',{alpha:true});
}
let seed=391;
function rand(n=1){seed=seed*16807%2147483647;return seed/2147483647*n}
const pick=a=>a[Math.floor(rand(a.length))];
let c;
function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h))}
function poly(col,...xy){
  c.fillStyle=col;c.beginPath();c.moveTo(xy[0],xy[1]);
  for(let i=2;i<xy.length;i+=2)c.lineTo(Math.round(xy[i]),Math.round(xy[i+1]));
  c.closePath();c.fill();
}
function line(x,y,X,Y,col,w=1){
  c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
}
function fade(y,h,...stops){
  const g=c.createLinearGradient(0,y,0,y+h);
  stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));return g;
}
function glow(x,y,r,col,k=1){
  c.save();c.translate(x,y);c.scale(1,k);
  const g=c.createRadialGradient(0,0,0,0,0,r);
  g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
  rect(-r,-r,r*2,r*2,g);c.restore();
}
function wire(x,y,X,Y,bend,col,w=1){
  c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo((x+X)/2,(y+Y)/2+bend,X,Y);c.stroke();
}
function grit(n,w,h,bright='#f4bc7730',dark='#02020755'){
  for(let i=0;i<n;i++)rect(rand(w),rand(h),1+rand(4),1+rand(1.5),rand()<.4?bright:dark);
}
function brick(x,y,w,h,unit,col){
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();rect(x,y,w,h,col);
  for(let j=0;j<h/unit;j++)for(let i=-1;i<w/(unit*2);i++){
    const a=x+(2*i+(j%2))*unit,b=y+j*unit;
    rect(a,b,unit*2-1,unit-1,pick(['#ffe49308','#140e1433','#98473014','#07061555']));
    if(rand()<.15)rect(a,b,unit*1.3,1,'#e98a561f');
  }
  c.restore();
}
function leaf(x,y,r,angle,col){
  c.save();c.translate(x,y);c.rotate(angle);
  poly(col,-r,0,-r*.2,-.52*r,r,-r*.18,.45*r,.4*r,-.32*r,.48*r);
  line(-r*1.3,0,.54*r,-.08*r,'#311817bd',Math.max(.5,r*.08));c.restore();
}
function pavement(){
  seed=79;c=surface(1280,568);
  rect(0,0,1280,568,'#0c0b10');
  for(let j=0;j<8;j++){
    const y=Math.floor(268*Math.pow(1.28,j-4))-106,h=Math.floor((y+106)*.28);
    for(let i=-6;i<=6;i++){
      const x=640+(i+.26+.5*(j%2))*h*2.07;
      const u=x+(x-640)*.28;
      poly(pick(['#4c3940','#503736','#513a36','#453338','#332931','#403138']),x+1,y+2,x+h*2-1,y+2,u+2.58*h-3,y+h,u+2,y+h);
      line(x+1,y+2,x+h*2-2,y+2,'#ba805c65',1.5);
      line(x+2,y+3,u+1,y+h,'#93604366',2);
      for(let k=0;k<36;k++)rect(x+rand(h*2),y+rand(h),rand(11),rand(4),pick(['#e7984f10','#05081326']));
    }
  }
  for(let i=0;i<52;i++){
    let x=rand(1280),y=rand(490);
    for(let j=0;j<8;j++){
      const a=x+rand(28)-11,b=y+rand(23)-6;
      line(x,y,a,b,'#070812b8',1+rand(2));if(rand()<.25)line(x,y,x-12,y+4,'#100c0fbd');x=a;y=b;
    }
  }
  const amber=c.createRadialGradient(620,180,20,620,206,480);
  amber.addColorStop(0,'#ed944561');amber.addColorStop(.45,'#c560242e');amber.addColorStop(1,'#040615bd');
  rect(0,0,1280,568,amber);
  for(let j=0;j<3;j++){
    const px=[350,904,704][j],py=[131,273,22][j];
    for(let i=-45;i<45;i+=2){
      const width=(1-i*i/2100)*(108+25*sin(i*.12)+rand(24));
      rect(px-width+sin(i*.17)*20,py+i,width*2,3,'#10151eec');
      rect(px+sin(i*.13)*17-rand(18),py+i,rand(49),1,pick(['#ee914c85','#ffd39852','#8a67604a']));
      if(i%6===0)rect(px-width+15,py+i,rand(52),1,'#7b8a9766');
    }
  }
  // Slotted drain and chipped concrete lip.
  c.save();c.translate(326,282);c.transform(1,.05,-.34,.83,0,0);
  rect(0,0,153,118,'#08090e');rect(5,5,143,108,'#392e2d');
  for(let j=0;j<2;j++)for(let i=0;i<10;i++){
    rect(11+13.6*i,13+j*50,8,40,'#090911');rect(11+13.6*i,53+j*50,9,2,'#895e46');
  }
  c.restore();
  for(let i=0;i<250;i++){
    let x=rand(1280),y=rand(472),s=rand()**4*14+1;
    rect(x-1,y+2,s*1.45,s*.69,'#140b0b98');rect(x,y,s,s*.74,'#392e32');
    rect(x,y,s*.91,s*.34,pick(['#7f5b47','#644a43','#bd8153','#524642']));
  }
  for(let i=0;i<58;i++)leaf(rand(1280),rand(444),3+rand(15),rand(6),pick(['#6c3723','#af5723','#873e1d','#312123']));
  grit(29000,1280,568,'#ffdaa719','#120b1355');
  for(let i=0;i<6;i++)poly('#0a0c1880',249+i*80,-20,278+i*80,-20,53+i*116,568,8+i*116,568);
  rect(0,0,1280,145,fade(0,145,'#060a15d9','#140d1700'));
  return c.canvas;
}
function skyline(id){
  const hues=[['#0b1020','#425068','#b57354'],['#080d1d','#305069','#d49365'],['#1c1424','#783d38','#ed8234'],['#0a1521','#283745','#814237']][id];
  rect(0,0,1280,432,fade(0,350,...hues));
  for(let i=0;i<115;i++)rect(rand(1280),rand(130),1,1,'#e8eeff6a');
  glow(828,92,135,'#ffe3a532');glow(828,92,56,'#fff08c48');
  for(let y=-21;y<=21;y++){
    const s=Math.round(Math.sqrt(441-y*y));rect(828-s,y+92,s*2,1,'#ffdeb1');
  }
  for(let i=0;i<110;i++)rect(rand(1280),rand(150),rand(120),rand(5),'#07091520');
  for(let layer=0;layer<3;layer++){
    const col=[['#343344','#252536','#101526'],['#364554','#1e3143','#121e2e'],['#613137','#422434','#271922'],['#263444','#172332','#0d1420']][id][layer];
    for(let x=-30;x<1280;){
      const w=18+rand(40+layer*12),y=118+layer*60+rand(84)-rand()**5*108;
      rect(x,y,w,452-y,col);rect(x+4,y-6,w*.49,7,col);rect(x+w-6,y,6,452-y,'#05051046');
      if(rand()<.4){rect(x+7,y-26,1,26,col);rect(x+7,y-26,2,2,'#f75440')}
      for(let j=0;j<19;j++)for(let k=0;k<(w-10)/7;k++){
        if(rand()<.57)continue;
        rect(x+4+k*7,y+6+j*9,rand()<.3?5:3,3,pick(['#ffc37294','#89acb080','#ff874a69','#070a2259','#04082066']));
      }
      x+=w+rand(6);
    }
    if(layer!==2)rect(0,0,1280,432,fade(75,230,'#ffdbbb00',id===2?'#ff73404a':'#cca3a036'));
  }
}
function tank(x,y,s){
  c.save();c.translate(x,y);c.scale(s,s);
  for(let a of [0,60])rect(a,36,5,62,'#111320');
  line(2,43,62,93,'#13121e',3);line(62,43,2,93,'#13121e',3);
  rect(-4,0,73,50,'#2b252a');
  for(let i=0;i<13;i++)rect(-4+i*5.5,0,4,50,i<4?'#49312b':'#181823');
  for(let a of [2,22,43])rect(-6,a,77,3,'#090c17');
  for(let i=0;i<12;i++)rect(-9+i*3,-2-i*1.5,81-6*i,2,'#0b101e');
  rect(30,-27,3,10,'#101523');c.restore();
}
function lamp(x,y,height){
  const dark='#0b0c14';
  rect(x,y,5,height,dark);rect(x+5,y,1,height,'#65403a');rect(x-4,y+height-39,13,39,dark);
  rect(x-43,y,45,4,dark);line(x-27,y+2,x,y+27,dark,3);
  rect(x-58,y+1,32,8,dark);rect(x-55,y+9,26,3,'#ffecae');
  poly('#f9873720',x-54,y+12,x-30,y+12,x+54,y+height,x-154,y+height);
  glow(x-42,y+15,95,'#ff67246a');glow(x-42,y+12,38,'#ffb240b0',.57);
  glow(x-48,y+height,120,'#f5803475',.16);
}
function sign(x,y,txt,color,w=31){
  const h=txt.length*w+14;
  rect(x-8,y-7,6,h+25,'#100c14');rect(x-12,y+6,19,5,'#0b0c18');rect(x-14,y+h-14,20,5,'#110e13');
  rect(x-3,y-3,w+10,h+7,'#1a111b');rect(x,y,w+4,h,color);rect(x+2,y+2,w,h-4,'#270f18');
  glow(x+w*.5,y+h*.5,65,color+'4a',1.4);
  c.save();c.fillStyle=color;c.shadowColor=color;c.shadowBlur=6;c.font='bold '+Math.floor(w*.83)+'px SimSun,serif';c.textAlign='center';
  [...txt].forEach((ch,i)=>c.fillText(ch,x+w*.55,y+w*(i+.98)+3));c.restore();
}
function house(x,y,w,h,lit){
  brick(x,y,w,h,7,lit?'#412627':'#24212a');
  rect(x,y,9,h,'#120f17');rect(x+w-12,y,12,h,'#16121b');rect(x+w-11,y,2,h,'#59403b');
  for(let j=0;j<h-35;j+=65){
    const v=y+j;
    rect(x-4,v,w+8,6,'#10111a');rect(x-3,v,w+7,1,'#6e4a43');
    for(let i=18;i<w-36;i+=45){
      const u=x+i;
      rect(u,v+15,31,37,'#11121c');const on=rand()<.33;
      if(on)glow(u+14,v+34,48,'#e15d2442');
      for(let a=0;a<2;a++)for(let b=0;b<2;b++)
        rect(u+3+a*13,v+18+b*15,11,13,on?pick(['#ffbb68','#ed7a39','#b45330']):pick(['#302834','#1c212d','#131522']));
      rect(u-2,v+50,36,4,'#141019');
      if(rand()<.3){rect(u+4,v+40,28,15,'#5d4641');for(let a=0;a<4;a++)rect(u+6,v+43+a*3,23,1,'#231923')}
    }
    if(rand()<.34){rect(x,v+53,w,5,'#090b10');rect(x,v+36,w,2,'#0e1116');for(let k=0;k<w;k+=8)rect(x+k,v+37,2,17,'#11121a')}
  }
  rect(x+6,y,3,h,'#60403c');rect(x-9,y-4,w+18,8,'#0c0e15');
}
function car(x,y){
  c.save();c.translate(x,y);rect(-9,24,165,7,'#070710');
  rect(0,1,146,22,'#11121a');rect(27,-13,91,17,'#181628');rect(37,-22,71,12,'#201e2a');
  poly('#151728',19,1,37,-22,108,-22,130,1);
  poly('#434656',25,-1,41,-19,64,-19,64,-1);poly('#272c3d',69,-1,69,-19,104,-19,121,-1);
  rect(37,-23,71,2,'#a46b4c');rect(0,1,145,2,'#8a523f');
  rect(0,5,16,6,'#ed5327');glow(5,6,17,'#ff341783');rect(130,4,16,5,'#bc8250');
  for(let i of [19,103]){rect(i,12,23,19,'#080a11');rect(i+4,13,15,20,'#080a11');rect(i+6,16,11,11,'#31313b')}
  c.restore();
}
function wet(y,id){
  rect(0,y,1280,432-y,fade(y,110,'#161320','#38252b','#17141f'));
  for(let x=0;x<1280;x+=48){
    const col=pick(['#ce4b2870','#fa8a3580','#765b5260','#418ea374','#080e1cad']);
    for(let j=0;j<28;j++)rect(x+rand(24)-10,y+rand(154),rand(38),rand(3),col);
  }
  for(let j=0;j<9;j++)rect(0,y+j*j*2,1280,1,'#090b1466');
  grit(1600,1280,432,'#ff914b13','#070c163d');
}

`;
