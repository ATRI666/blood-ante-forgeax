import {expect,it,vi} from 'vitest';
import {Visibility,VisibilityStateValue} from '@forgeax/engine/render';
import type {EntityHandle} from '@forgeax/engine/ecs';
import {magnifierFrame,magnifierTiming,privateReading} from '../magnifier-motion.ts';
import {fixture} from './item-action-fixture.ts';

const from = [.78,.02,-.2] as const;

it('全清晰时长恰好为 700 ms，收镜帧不再显示结果',()=>{
  const {commit,release,end}=magnifierTiming;
  expect(release-commit).toBeCloseTo(.7,9);
  for(const reduced of [true,false]){
    const pose=(t:number)=>magnifierFrame(t,from,reduced);
    expect(pose(commit-.01).focus).toBeLessThan(1);
    expect(pose(commit)).toMatchObject({reading:true,focus:1,shade:1});
    expect(pose(commit+.699)).toMatchObject({reading:true,focus:1});
    expect(pose(release).reading).toBe(false);
    expect(pose(end)).toMatchObject({reading:false,shade:0,settle:0});
  }
});

it.each(['live','blank'] as const)('玩家镜片自动展示 %s，暂停冻结，恢复后自动收镜',reading=>{
  const {actions,world,host,assets,nodes}=fixture();
  actions.start('player','magnifier',1 as EntityHandle,[.78,1,.92],1,0,reading);
  const visible=()=> (world.set.mock.calls as unknown[][]).filter(c=>c[1]===Visibility).at(-1)?.[2];
  expect(visible()).toEqual({state:VisibilityStateValue.hidden});
  actions.update(1.4);
  expect(visible()).toEqual({state:VisibilityStateValue.inherited});
  expect(host.lensEffect).toHaveBeenLastCalledWith(1,1);
  actions.sync(true,1,0,()=>false);
  actions.update(20);
  actions.sync(false,1,0,()=>false);
  actions.update(.699);
  expect(visible()).toEqual({state:VisibilityStateValue.inherited});
  actions.update(.002);
  expect(visible()).toEqual({state:VisibilityStateValue.hidden});
  actions.update(.7);
  expect(host.lensEffect).toHaveBeenLastCalledWith(0,0);
  expect(host.focus).toHaveBeenCalledOnce();
  expect(host.rest).toHaveBeenCalledOnce();
  expect(host.actionHands).toHaveBeenLastCalledWith(false);
  expect(actions.busy).toBe(false);
  actions.dispose();
  expect(nodes.size).toBe(0);
  expect(assets.release).toHaveBeenCalledTimes(assets.create.mock.calls.length);
});

it('Boss 举镜时，即便已有玩家读数也不会创建结果或触发玩家运镜',()=>{
  const {actions,host,world}=fixture();
  expect(privateReading('boss','live')).toBeNull();
  expect(privateReading('boss','blank')).toBeNull();
  actions.start('boss','magnifier',1 as EntityHandle,[.78,1,-.92],1,0,'live');
  actions.update(1.5);
  expect((world.set.mock.calls as unknown[][]).some(c=>c[1]===Visibility)).toBe(false);
  expect(host.focus).not.toHaveBeenCalled();
  expect(host.actionHands).not.toHaveBeenCalled();
  expect(host.handMotion).not.toHaveBeenCalled();
  expect(host.lensEffect).not.toHaveBeenCalled();
  actions.dispose();
});

it('掉帧跨过对焦点时仍完整显示 700 ms',()=>{
  const {actions,world,host}=fixture();
  actions.start('player','magnifier',1 as EntityHandle,[.78,1,.92],1,0,'live');
  actions.update(1.27);
  actions.update(.5);
  expect(host.lensEffect).toHaveBeenLastCalledWith(1,1);
  actions.update(.699);
  const states=()=> (world.set.mock.calls as unknown[][]).filter(c=>c[1]===Visibility).at(-1)?.[2];
  expect(states()).toEqual({state:VisibilityStateValue.inherited});
  actions.update(.001);
  expect(states()).toEqual({state:VisibilityStateValue.hidden});
  actions.dispose();
});

it('中途取消会清除暗角、恢复前景双手，不会延迟触发第二次读数',()=>{
  const {actions,host,nodes}=fixture();
  actions.start('player','magnifier',1 as EntityHandle,[.78,1,.92],1,0,'blank');
  actions.update(1.6);
  actions.cancel();
  actions.update(6);
  expect(vi.mocked(host.lensEffect).mock.calls).toEqual([[1,1],[0,0]]);
  expect(host.actionHands).toHaveBeenLastCalledWith(false);
  expect(nodes.size).toBe(0);
});
