// SceneManager.updateBoss, BOSS2_HEAD_TWITCH_KEYS. Keep the cosmetic
// cooldown stream separate from the deck, including when replaying a seed.
const twitchKeys = [
  [0,0], [.08,9], [.11,9], [.16,-6], [.19,-6], [.24,8], [.27,8], [.34,0],
] as const;

export function twitchRoll(progress: number): number {
  if (progress >= .34) {
    const settle = Math.min(1,(progress-.34)/.66);
    return Math.sin(settle*Math.PI*3)*3*(1-settle)*Math.PI/180;
  }
  for (let i=1;i<twitchKeys.length;i++) {
    const [end,b] = twitchKeys[i]!;
    if (progress>end) continue;
    const [start,a] = twitchKeys[i-1]!;
    const t = (progress-start)/(end-start);
    return (a+(b-a)*t*t*(3-2*t))*Math.PI/180;
  }
  return 0;
}

export function secondChapterHead() {
  let seed=0x4b454550;
  function delay() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return 2.6+.8*seed/4294967296;
  }
  let remaining=delay(), life=0;
  return {
    reset(){life=0;remaining=delay();},
    update(dt:number, afflicted:boolean, canTwitch:boolean){
      if(!afflicted || !canTwitch) life=0;
      else if(life>0) life=Math.max(0,life-dt);
      else if((remaining-=dt)<=0) {
        life=.58;
        remaining=delay();
      }
      return afflicted ? .7+(life>0?twitchRoll(1-life/.58):0) : 0;
    },
  };
}

type Action='hit'|'stand';
type V=[number,number,number];
export const suspendedHeadClearance=.55;

// Rz(pi) reverses the screen-space sides of the two upper arms.
export function pressArm(action:Action,hanging:boolean):'L'|'R' {
  return (action==='hit')===hanging ? 'L' : 'R';
}

// Share one root transform between the visible button and its glove target.
// The caps face the player in air and clear the central face and the cards.
export function bossKeyFrame(action:Action,weight:number) {
  const sign=action==='hit'?1:-1;
  const t=Math.max(0,Math.min(1,weight));
  const u=t*t*(3-2*t);
  const pos:V=[sign*(.32*.82+(.94-.32*.82)*u),1.0605+.82*u,-2.12-.44*u];
  const pitch=.2+.32*u, yaw=Math.PI*(1-u);
  return {pos,pitch,yaw};
}

export function airContact(action:Action,weight:number,capY:number):V {
  const {pos,pitch,yaw}=bossKeyFrame(action,weight);
  // Contact the far half of the key. The measured effector is inside the glove.
  const dy=capY+.14,dz=-.085;
  const forward=.82*(dy*Math.sin(pitch)+dz*Math.cos(pitch));
  return [
    pos[0]+Math.sin(yaw)*forward,
    pos[1]+.82*(dy*Math.cos(pitch)-dz*Math.sin(pitch)),
    pos[2]+Math.cos(yaw)*forward,
  ];
}
