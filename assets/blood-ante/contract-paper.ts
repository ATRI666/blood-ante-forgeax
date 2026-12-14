// The loading host runs before the game bundle. This self-contained painter is
// inlined by the build plugin and called directly by the in-world prop.
export function paintContract(
  c: OffscreenCanvasRenderingContext2D, back: boolean, clip: boolean,
  edges: Array<[number,number]>,
) {
  const pen={
    seed:490,
    rand(n=1){this.seed=this.seed*16807%2147483647;return this.seed/2147483647*n},
    rect(x:number,y:number,w:number,h:number,col:string|CanvasGradient){
      c.fillStyle=col;c.fillRect(Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h));
    }
  };
  const rand=pen.rand.bind(pen),rect=pen.rect;
  const pi=Math.PI;
  const g=c.createLinearGradient(0,0,256,384);
  g.addColorStop(0,'#ba874f');g.addColorStop(.28,'#eed099');g.addColorStop(.56,'#e3b877');g.addColorStop(1,'#ba8143');
  rect(0,0,256,384,g);
  for(let i=0;i<7100;i++)rect(rand(256),rand(384),1+rand(4),1+rand(1.5),rand()<.4?'#ffeac13f':'#72371421');
  for(let i=0;i<63;i++){
    const x=rand(256),y=rand(384),r=rand(32);
    const stain=c.createRadialGradient(x,y,0,x,y,r);
    stain.addColorStop(0,'#88461a29');stain.addColorStop(1,'#88461a00');
    rect(x-r,y-r,2*r,2*r,stain);
  }
  for(let i=0;i<18;i++){
    const x=rand(272)-10;rect(x,0,rand(1.8),384,'#edc98935');
  }
  c.save();
  if(back){c.translate(256,0);c.scale(-1,1);c.globalAlpha=.21}
  const ink='#401e12';
  for(let d of [10,15]){
    c.lineWidth=d===10?2:1;c.strokeStyle='#714528';c.strokeRect(d,d,274,384-2*d);
  }
  for(let y of [18,348]){rect(18,y,15,15,ink);rect(20,y+2,11,11,'#d0a364');rect(23,y+5,5,5,ink)}
  c.font='bold 46px SimSun,serif';c.fillStyle=ink;c.fillText('血 契',65,73);rect(31,88,225,3,ink);
  const rows=['今有赴約之人 謹以血立契','門啟之時 即為入局之始','案上所押 皆為己身之血','既落此印 不得反悔','勝者得以前行 敗者償還','此約一式兩份 各執其半','窮途末路 亦須赴約'];
  c.font='bold 14px SimSun,serif';
  for(let i=0;i<rows.length;i++)c.fillText(rows[i]!,33,118+i*23);
  for(let i=0;i<4;i++)for(let j=0;j<7;j++){
    if(rand()<.16)continue;
    for(let k=0;k<6;k++)rect(31+j*16+rand(9),278+i*15+rand(8),1+rand(5),1+rand(3),'#58351d');
  }
  c.strokeStyle=c.fillStyle='#991d10';
  for(let r of [63,56]){c.beginPath();c.lineWidth=r>59?6:3;c.arc(251,292,r,0,pi*2);c.stroke()}
  c.font='bold 53px SimSun,serif';c.fillText('印',208,312);
  for(let i=0;i<82;i++)rect(174+rand(82),223+rand(134),rand(3),rand(4),'#aa2614a3');
  c.restore();
  for(let y of [126,256]){
    rect(0,y,256,2,'#71432135');rect(0,y+2,256,2,'#fff0b22e');
  }
  // Each 3-pixel strip also describes the cut edge of the physical mesh.
  for(let i=0;i<384;i+=3){
    const right=247+Math.floor(rand(9)),left=rand()<.19?Math.ceil(rand(3)):0;
    edges.push([left,right]);
    if(clip){
      c.clearRect(right,i,256-right,3);
      c.clearRect(0,i,left,3);
    }
  }
}
