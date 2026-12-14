import {expect, it, vi} from 'vitest';
import {syringeFrame, syringeTiming, syringeCues} from '../syringe-motion.ts';
import {fixture} from './item-action-fixture.ts';

const from = [.78,.02,-.2] as const;

it('推药过程中活塞与液面相接，靠近前端的液面不漂移', () => {
  let last = 0;
  for(let i=0;i<=100;i++){
    const f = syringeFrame(i/25, from);
    expect(f.push).toBeGreaterThanOrEqual(last);
    expect(f.liquidZ+.0558*f.liquidScale).toBeCloseTo(f.stopZ-.004,7);
    expect(f.liquidZ-.0558*f.liquidScale).toBeCloseTo(-.139,7);
    expect(f.liquidScale).toBeGreaterThan(0);
    last=f.push;
  }
  expect(last).toBe(1);
  const contact = syringeFrame(2,from);
  expect(contact.seam[0]).toBeCloseTo(contact.site[0],5);
  expect(contact.seam[1]).toBeCloseTo(contact.site[1]-.009,5);
  expect(syringeFrame(3.24,from).seam[1]).toBeGreaterThan(contact.site[1]+.1);
});

it('从不同槽位拿取时骨节数量稳定，减少动态效果保留推药进度',()=>{
  const count=syringeFrame(0,from).blocks.length;
  for(const x of [.78,2.46])for(const z of [-.2,.36])for(let i=0;i<=40;i++){
    const t=i/10, f=syringeFrame(t,[x,.02,z],true);
    expect(f.blocks.length).toBe(count);
    expect(f.blocks.every(b=>[...b.pos,...b.scale,...b.quat].every(Number.isFinite))).toBe(true);
    expect(f.push).toBe(syringeFrame(t,from).push);
    expect(Math.hypot(...f.q)).toBeCloseTo(1,6);
  }
});

it('暂停冻结动作，跨帧只播一次音效，完成或取消都恢复常规手模并清理资源',()=>{
  const {actions,host,assets,nodes,start}=fixture();
  start();
  expect(actions.pendingRecovery).toBe(true);
  actions.update(.5);
  actions.sync(true,1,0,()=>false);
  actions.update(6);
  expect(host.syringeCue).not.toHaveBeenCalled();
  actions.sync(false,1,0,()=>false);
  actions.update(syringeTiming.commit-.49);
  expect(actions.pendingRecovery).toBe(false);
  expect(actions.busy).toBe(true);
  actions.update(2);
  expect(actions.busy).toBe(false);
  expect(vi.mocked(host.syringeCue).mock.calls.flat()).toEqual(syringeCues.map(c=>c[1]));
  expect(host.handMotion).not.toHaveBeenCalled();
  expect(nodes.size).toBe(0);
  start();
  actions.update(.3);
  actions.cancel();
  actions.dispose();
  expect(vi.mocked(host.actionHands).mock.calls.flat()).toEqual([true,false,true,false]);
  expect(nodes.size).toBe(0);
  expect(assets.release).toHaveBeenCalledTimes(assets.create.mock.calls.length);
});
