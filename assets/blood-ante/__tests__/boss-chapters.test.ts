import {describe,expect,it} from 'vitest';
import {positionEnemy} from '../table-cinema.ts';
import {airContact,bossKeyFrame,pressArm,secondChapterHead,suspendedHeadClearance,twitchRoll} from '../boss-chapters.ts';

describe('第二层盯视',()=>{
  it('同原版的三次急促偏转与衰减',()=>{
    for(const [t,deg] of [[0,0],[.08,9],[.11,9],[.16,-6],[.19,-6],[.24,8],[.27,8],[.34,0],[1,0]] as const){
      expect(twitchRoll(t)).toBeCloseTo(deg*Math.PI/180,8);
    }
    expect(twitchRoll(.45)).toBeCloseTo(2.5*Math.PI/180);
  });
  it('歪头在特写和减少动态时保留，退出该章节后清零',()=>{
    const a=secondChapterHead();
    for(let i=0;i<300;i++) expect(a.update(1/30,true,false)).toBe(.7);
    expect(a.update(.1,false,true)).toBe(0);
    a.reset();
    expect(a.update(0,true,true)).toBe(.7);
  });
  it('等待时间由场景时钟驱动，受击打断抽动',()=>{
    const a=secondChapterHead();
    let first=0;
    for(let i=1;i<=400;i++)if(a.update(.01,true,true)!==.7){first=i;break;}
    expect(first).toBeGreaterThan(260);
    expect(first).toBeLessThanOrEqual(342);
    const hold=a.update(0,true,true);
    expect(hold).not.toBe(.7);
    expect(a.update(0,true,true)).toBe(hold);
    expect(a.update(.01,true,false)).toBe(.7);
    expect(a.update(.1,true,true)).toBe(.7);
  });
});

describe('倒吊按键',()=>{
  it('桌面保持原对白位置，倒吊时让开右手，窄屏放在按键下方',()=>{
    const view={innerWidth:1280,innerHeight:720};
    const box={ownerDocument:{defaultView:view},hidden:false,offsetWidth:350,offsetHeight:48,style:{}} as unknown as HTMLElement;
    positionEnemy(box,640,254,true);
    expect(box.style.left).toBe('724px');
    expect(box.style.top).toBe('230px');
    positionEnemy(box,640,254,true,true);
    expect(parseFloat(box.style.left)).toBeGreaterThan(810);
    expect(box.style.top).toBe('230px');
    view.innerWidth=800;
    positionEnemy(box,400,254,true,true);
    expect(parseFloat(box.style.top)).toBeGreaterThan(300);
    expect(parseFloat(box.style.left)+box.offsetWidth).toBeLessThanOrEqual(784);
  });
  it('头骨沿父级前方移出胸口',()=>{
    expect(suspendedHeadClearance).toBe(.55);
    // Face is forward of the thickest part of the coat in bind space.
    expect(suspendedHeadClearance).toBeGreaterThan(26*2.6/168);
  });
  for(const action of ['hit','stand'] as const){
    const sign=action==='hit'?1:-1;
    it(action+' 保持原有桌面位置，倒吊时改用屏幕同侧手臂',()=>{
      const flat=bossKeyFrame(action,0);
      expect(flat.pos).toEqual([sign*.32*.82,1.0605,-2.12]);
      expect(flat.pitch).toBe(.2);
      expect(flat.yaw).toBe(Math.PI);
      expect(pressArm(action,true)).toBe(sign===1?'L':'R');
      expect(pressArm(action,false)).not.toBe(pressArm(action,true));
      const air=bossKeyFrame(action,1);
      expect(air.pos[0]*sign).toBeGreaterThan(.65);
      expect(air.yaw).toBe(0);
      const pressed=airContact(action,1,.026);
      const released=airContact(action,1,.044);
      expect(pressed[0]).toBeCloseTo(air.pos[0]);
      expect(pressed[1]).toBeLessThan(released[1]);
      expect(pressed[2]).toBeLessThan(released[2]);
    });
  }
});
