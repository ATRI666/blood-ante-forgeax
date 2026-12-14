export const paper = String.raw`

function parchment(back){
  const sheet=surface(256,384);
  paintContract(sheet,back,true,[]);
  return sheet.getImageData(0,0,256,384).data;
}
const front=parchment(false),back=parchment(true);
const cloth=surface(380,380), image=cloth.createImageData(380,380), pixels=image.data;
const depthBuffer=new Float32Array(380*380);
const nx=14,ny=20;
const nodes=Array.from({length:(nx+1)*(ny+1)},()=>new Float32Array(6));
function face(A,B,C,warmth){
  const ax=A[0],ay=A[1],dx=B[0]-ax,dy=B[1]-ay,ex=C[0]-ax,ey=C[1]-ay;
  const det=dx*ey-ex*dy;
  if(Math.abs(det)<.02)return;
  const side=det>0?front:back;
  const x0=Math.max(0,Math.floor(Math.min(ax,B[0],C[0]))),x1=Math.min(379,Math.ceil(Math.max(ax,B[0],C[0])));
  const y0=Math.max(0,Math.floor(Math.min(ay,B[1],C[1]))),y1=Math.min(379,Math.ceil(Math.max(ay,B[1],C[1])));
  for(let y=y0;y<=y1;y++){
    for(let x=x0;x<=x1;x++){
      const b=((x-ax)*ey-(y-ay)*ex)/det,d=(dx*(y-ay)-dy*(x-ax))/det,a=1-b-d;
      if(a<-.002||b<-.002||d<-.002)continue;
      const dest=y*380+x,z=a*A[2]+b*B[2]+d*C[2];
      if(z<=depthBuffer[dest])continue;
      const u=Math.max(0,Math.min(255,Math.round(a*A[3]+b*B[3]+d*C[3])));
      const v=Math.max(0,Math.min(383,Math.round(a*A[4]+b*B[4]+d*C[4])));
      const src=(v*256+u)*4;if(!side[src+3])continue;
      const light=a*A[5]+b*B[5]+d*C[5];
      pixels[dest*4]=side[src]*light;
      pixels[dest*4+1]=side[src+1]*light*(1-.08*warmth);
      pixels[dest*4+2]=side[src+2]*light*(1-.24*warmth);
      pixels[dest*4+3]=255;depthBuffer[dest]=z;
    }
  }
}
function sheet(t,land){
  const lift=smooth(1.08,2.98,t),wind=smooth(.53,1.52,t);
  const approach=smooth(0,.87,land),pass=smooth(.69,1.57,land),turn=smooth(1.32,2.54,land);
  const press=smooth(2.24,2.84,land);
  const air=t-2.8, pulse=sin(air*1.8+.6), billow=sin(air*2.46);
  const fold=wind*(1-smooth(2.14,2.97,land));
  const arc=smooth(.92,2.48,t);
  const roll=mix(mix(-.31,-.42+.46*sin(air*1.91)+.17*sin(air*3.41),arc)+sin(pi*lift)*.44,
    -.4+.53*pass+.92*sin(pi*turn)-.15*turn,approach);
  const yaw=arc*(1-approach)*(.49*sin(air*1.39)+.27*billow+2.94*Math.pow(.5+.5*sin(air*1.34-1.1),5))
    +approach*(.29*sin(land*4.7)+2*pi*turn);
  const pitch=mix(mix(.94,.34+.65*cos(air*1.68)+.23*billow,lift),.28+.51*sin(4*land),approach);
  const rise=sin(pi*lift);
  let cx=mix(-6,Math.min(62,W*.1)*sin(air*1.14)-16,lift)-14*rise;
  let cy=mix(6,19*sin(air*2.38)+21*cos(air*1.41),lift)-44*rise;
  // The sheet leads the camera through the opening, then swings to camera right.
  const size=mix(mix(257,138+18*pulse-9*billow,lift)+15*rise,89+36*turn,approach);
  cx=mix(cx,45-52*pass+107*turn+23*sin(pi*turn),approach);
  cy=mix(cy,-24+39*pass-41*turn-20*sin(pi*turn),approach);
  const wallX=83,wallY=-17;
  const X=W/2+mix(cx,wallX,press),Y=216+mix(cy,wallY,press);
  const ca=cos(yaw),sa=sin(yaw),cb=cos(pitch),sb=sin(pitch),cr=cos(roll),sr=sin(roll);
  const gust=t*6.3;
  for(let j=0;j<=ny;j++){
    const v=j/ny-.5;
    // Integrate the tangent across each strip to preserve length through a curl.
    let sx=0,sz=0;
    for(let i=0;i<=nx;i++){
      const u=i/nx-.5, p=nodes[j*(nx+1)+i];
      const bend=fold*(.63*sin(6*u+gust+1.8*v)+.34*cos(6*v-t*4)+.39*u);
      if(i){sx+=cos(bend)/nx;sz+=sin(bend)/nx}
      const px=(sx-.5)*.68*size;
      const py=(v+.024*fold*cos(5*u-6*v+gust))*size;
      const pz=size*(.68*sz+fold*.055*sin(v*6+u*1.7+t*4.75));
      const by=cb*py-sb*pz,bz=sb*py+cb*pz;
      const bx=px*ca+bz*sa,z=bz*ca-px*sa;
      const k=670/(670-z);
      let x=(cr*bx-sr*by)*k,y=(sr*bx+cr*by)*k;
      // Project the final four corners in the corridor's actual 58 degree lens.
      const dz=-.711+u*.196*cos(.022)+v*.286*sin(.022);
      const dy=-.10+u*.196*sin(.022)-v*.286*cos(.022);
      const right=.601*cos(.496)+dz*sin(.496),forward=.601*sin(.496)-dz*cos(.496);
      const scale=216/Math.tan(29*pi/180)/(forward*cos(.158)-dy*sin(.158));
      const lx=right*scale-wallX,ly=-(dy*cos(.158)+forward*sin(.158))*scale-wallY;
      // Pin the upper-right corner first. A diagonal contact wave closes
      // the rest of the sheet; only the trailing edge can lift again.
      const lag=(.5-u)*.19+(v+.5)*.25;
      const contact=smooth(2.03+lag,2.59+lag,land);
      const kick=clamp((land-2.82)/.42);
      const flutter=sin(2*pi*kick)**2*(1-.57*kick)*Math.pow(lag/.44,4);
      p[0]=190+mix(x,lx+wallX-(X-W/2),contact)-6*flutter;
      p[1]=190+mix(y,ly+wallY-(Y-216),contact)-3.6*flutter;
      p[2]=mix(z,0,contact)+flutter*6;p[3]=(u+.5)*255;p[4]=(v+.5)*383;
      p[5]=mix(.97+.11*cos(v*5+u*3)+.19*sin(bend)-.14*Math.abs(sa)-.12*sb+.05*billow,.77,contact)+.08*flutter;
    }
  }
  pixels.fill(0);depthBuffer.fill(-Infinity);
  const warmth=smooth(1.4,2.94,land);
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const h=j*(nx+1)+i;
    face(nodes[h],nodes[h+1],nodes[h+nx+1],warmth);
    face(nodes[h+1],nodes[h+nx+2],nodes[h+nx+1],warmth);
  }
  cloth.putImageData(image,0,0);
  ctx.save();
  ctx.shadowColor='rgba(13,3,1,'+mix(.9,.58,lift)+')';ctx.shadowOffsetX=-mix(6,2,lift);
  ctx.shadowOffsetY=mix(3+rise*12,0,press);ctx.shadowBlur=mix(3+lift*9+rise*14,1,press);
  ctx.drawImage(cloth.canvas,Math.round(X-190),Math.round(Y-190));
  ctx.restore();
}

`;
