export const districts = String.raw`

function block(id){
  const ink='#0a0c15';
  if(id===0){
    for(let i=0;i<7;i++){
      const y=[66,4,112,184,242,54,83][i];
      house(i*203,y,192,339-y,i===2||i===5);
      rect(i*203+16,269,161,70,ink);rect(i*203+21,275,117,63,'#28202a');
      for(let j=0;j<15;j++)rect(i*203+22,278+j*4,116,2,'#161621');
      for(let j=0;j<10;j++)rect(i*203+12+j*17,256,17,17,j%2?'#793329':'#442129');
      rect(i*203+15,254,164,3,'#b36841');
    }
    wet(338,id);sign(370,66,'旅店','#ff643e',38);sign(997,139,'典當','#ff7135',33);
    sign(565,211,'茶','#ffa84d',25);
    for(const x of [234,632,1090])lamp(x,124,223);
    car(290,324);car(750,316);
    for(let i=0;i<3;i++)wire(164,21+i*9,1128,34+i*5,175+i*18,ink,2);
  }
  if(id===1){
    for(let i=0;i<8;i++){
      const x=i*180,y=[222,158,237,282,247,208,288,240][i];
      house(x,y,173,450-y,false);
      if(i%3===1)tank(x+65,y-87,.93);
      if(i%2===0)for(let j=0;j<3;j++){
        rect(x+24+j*23,y-42-j*5,16,44+j*5,ink);rect(x+19+j*23,y-45-j*5,25,6,'#2c2932');
      }
    }
    for(const x of [415,901]){
      line(x,59,x-25,277,ink,3);line(x,59,x+25,277,ink,3);
      for(let j=0;j<12;j++){
        const y=64+j*18,r=2*j;
        line(x-r,y,x+r+2,y+18,ink,2);line(x+r,y,x-r-2,y+18,ink,2);rect(x-r,y,r*2,2,ink);
        if(j%3===0)rect(x-r-9,y,2*r+18,3,ink);
      }
      rect(x-1,39,3,80,ink);rect(x-2,37,5,4,'#ff3828');glow(x,39,13,'#ff241599');
    }
    wire(80,92,415,78,99,ink,1);wire(415,78,901,118,153,ink,2);wire(901,118,1280,80,98,ink,1);
    tank(986,103,1.35);
  }
  if(id===2){
    for(let i=0;i<6;i++){
      const x=122+i*197,y=[157,49,128,108,32,145][i];
      for(let j=0;j<18;j++){
        const w=13+Math.floor(j/2);
        rect(x-w,y+j*14,2*w,15,j%6<2?'#582b30':'#281826');
        rect(x-w,y+j*14,6,15,'#a64b2d99');rect(x+w-10,y+j*14,10,15,'#120e1ac4');
      }
      rect(x-19,y-4,38,7,ink);rect(x-16,y-6,31,2,'#ff683e');glow(x,y-6,56,'#ff541b66');
      for(let j=0;j<13;j++)glow(x+j*11,y-18-j*6,22+j*3,'#251425a6');
    }
    for(let x=0;x<1280;x+=172){
      brick(x,243,172,190,6,'#301d22');poly('#1c1321',x-6,245,x+155,189,x+169,189,x+169,245);
      for(let k=0;k<6;k++)for(let j=0;j<3;j++)
        rect(x+13+k*24,255+j*22,19,19,pick(['#ff8a36','#ffb658','#69292a','#cd4722']));
      glow(x+82,290,100,'#ff641c68');
    }
    for(let j=0;j<2;j++){
      let y=175+j*146;
      rect(0,y,1280,14,ink);rect(0,y+1,1280,2,'#a0482e');
      for(let i=0;i<1280;i+=46){
        rect(i,y,5,15,'#35212a');rect(i,y-21,2,21,ink);
        line(i,y+14,i+24,y+34,ink,4);line(i+24,y+34,i+46,y+14,ink,4);
      }
      rect(0,y-20,1280,2,ink);rect(0,y-12,1280,1,ink);
    }
    for(const x of [321,851]){
      rect(x,119,16,313,ink);rect(x+23,119,17,313,ink);rect(x,116,39,3,'#e86830');
      for(let j=0;j<27;j++)rect(x-5,125+j*10,50,2,ink);
    }
    rect(0,345,1280,87,'#1c121b');
    for(let i=0;i<2;i++){
      const a=354+i*39;
      rect(0,a,1280,29,fade(a,29,'#a74420','#4e2730','#170f18'));
      for(let x=0;x<1280;x+=91){rect(x,a-3,14,35,ink);rect(x+3,a-3,3,31,'#974326')}
    }
  }
  if(id===3){
    for(let i=0;i<8;i++){
      const x=i*163;house(x,-46,157,403,true);
      rect(x+14,213,124,142,ink);
      for(let k=0;k<5;k++){
        rect(x+19+k*22,225,19,112,'#3b1c20');rect(x+21+k*22,230,16,54,'#a13c28');
        for(let m=0;m<5;m++)rect(x+21+k*22,232+m*12,16,2,ink);
      }
      rect(x+4,191,153,21,'#17101b');rect(x,189,161,3,'#af4c2f');
      for(let j=0;j<17;j++)rect(x+5+9*j,195,7,6,'#4d2223');
      for(let x1 of [x+18,x+119]){
        rect(x1+6,210,2,59,ink);rect(x1,219,16,31,'#f44123');rect(x1-3,225,22,19,'#ed351b');
        rect(x1+3,221,5,25,'#ffa84b');glow(x1+8,235,68,'#ff341e87');
      }
    }
    wet(354,id);
    sign(294,74,'酒館','#ff5941',34);sign(915,116,'藥局','#48ccbd',30);
    for(let i=0;i<4;i++)wire(0,-133-i*7,1250,-48-i*9,361+i*30,ink,2);
    for(const x of [221,307,813,852,880]){
      const y=rand(12)+323;
      rect(x,y,39,36,'#321e1e');rect(x+2,y+1,34,2,'#ab5432');rect(x+3,y+9,32,2,ink);
      line(x+3,y+3,x+36,y+32,'#673128',4);
    }
  }
  rect(0,0,1280,432,fade(0,432,'#05071b00','#09051128','#08071278'));
}
const districts=[];
function district(id){
  if(districts[id])return districts[id];
  seed=185+id*76;
  const layers=[0,1,2].map((i)=>{
    c=surface(1280,432);
    if(i===0)skyline(id);
    if(i===1)block(id);
    if(i===2){
      if(id===1){
        for(const x of [147,764,1149]){
          rect(x,62,10,370,'#090d1a');rect(x-20,95,50,5,'#0c101c');rect(x-17,82,3,12,'#0c101c');
        }
        for(let i=0;i<3;i++){
          wire(147,84+i*9,764,93+i*7,146+i*16,'#0c101b',2);
          wire(764,93+i*7,1149,76+i*6,132+i*12,'#0c101b',2);
        }
        rect(0,370,1280,62,'#0b0c19');rect(0,357,1280,11,'#282430');rect(0,357,1280,2,'#625453');
        tank(286,215,1.52);
      } else {
        const y=id===2?348:396;
        for(let a=0;a<1280;a+=61)rect(a,y-24,6,95,'#090812');
        rect(0,y-20,1280,6,'#090812');rect(0,y+7,1280,4,'#090812');
        rect(0,y+29,1280,55,'#090a10');
        for(let a of [179,743,1202]){
          rect(a,0,14,432,'#0b0911');rect(a,0,2,432,'#683829');rect(a-16,23,49,7,'#100f18');
          for(let b=0;b<4;b++)rect(a-3,b*86+9,20,5,'#1e151a');
        }
      }
    }
    return c.canvas;
  });
  return districts[id]=layers;
}
function panorama(id,u,t){
  const layers=district((id+4)%4);c=ctx;
  for(let i=0;i<3;i++){
    const x=(W-1280)/2-(u-.5)*[61,270,448][i];
    c.drawImage(layers[i],Math.round(x),0);
    if(id===2&&i===0)glow(W*.6,295,330,'#ff5a263d');
  }
  if(id===2){
    for(let j=0;j<56;j++){
      const f=(t*.28+j*.47)%1;
      let x=(j*147+186*f)%W,y=401-f*315;
      rect(x,y,2,2,'#ffb044');glow(x,y,6,'#ff421b85');
    }
  }
  for(let j=0;j<90;j++){
    const x=(j*213.4+t*(55+j%19))%W, y=(j*117+(id===2?-1:1)*t*256+432*20000)%432;
    line(x,y,x+3,y+(id===2?-5:10),'#d5e3ff22');
  }
}
function scenery(id,u,t){
  // A close wooden post wipes the old scenery away behind the travelling sheet.
  if(u<.86){panorama(id,u,t);return}
  const x=Math.floor(mix(W+55,-55,(u-.86)/.14));
  if(x>0)panorama(id,u,t);
  if(x<W){
    ctx.save();ctx.beginPath();ctx.rect(x,0,W-x,432);ctx.clip();
    panorama((id+1)%4,u-1,t);ctx.restore();
  }
  c=ctx;
  rect(x-34,0,72,432,'#090913');rect(x-35,0,5,432,'#352329');rect(x+15,0,8,432,'#17111b');
  for(let y=4;y<432;y+=140){rect(x-37,y,79,18,'#150e17');rect(x-36,y,78,2,'#332329')}
}

`;
