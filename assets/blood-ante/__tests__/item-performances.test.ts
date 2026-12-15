import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {ChildOf,Transform} from '@forgeax/engine/scene';
import {CARD_T,cardSlot,TABLE_TOP} from '../table-cards.ts';
import type {EntityHandle} from '@forgeax/engine/ecs';
import {fixture} from './item-action-fixture.ts';
import {GameEngine,ITEM_IDS,type GameEvent} from '../original/game/GameEngine.ts';
import {ITEM_ACTION_SPECS} from '../item-action-config.ts';

beforeEach(()=>{
  vi.stubGlobal('OffscreenCanvas',class {
    getContext(){return {fillRect(){},strokeRect(){},fillText(){},getImageData(){return {data:new Uint8Array(4)}}};}
  });
});
afterEach(()=>vi.unstubAllGlobals());

for(const actor of ['player','boss'] as const) {
  for(const stolen of [false,true]){
    it(actor+(stolen?' 偷取':' 使用')+'借据时，整张纸盖住牌面，结束或取消时移除',()=>{
      for(const cancel of [false,true]){
        const {actions,world,nodes}=fixture();
        const model=1 as EntityHandle, victim=9 as EntityHandle;
        const sign=actor==='player'?1:-1;
        actions.start(actor,stolen?'gloves':'iou',model,[.78,1,sign*.92],1,2,null,
          {debt:'gain',next:stolen?{item:'iou',model:victim,from:[.78,1,-sign*.92]}:undefined});
        if(stolen) actions.update(ITEM_ACTION_SPECS.gloves.timings.end);
        expect(actions.presentation?.item).toBe('iou');
        // The paper mesh is parented to the animated sheet with the ink strokes.
        const reparent=[...world.set.mock.calls].reverse().find(([id,c])=>c===ChildOf && id!==model && id!==victim);
        const sheet=reparent![2].parent;
        const top=cardSlot(actor,0,3).pos[1]+CARD_T/2;
        let time=0;
        for(const t of [.2,.7,1.3,2.1,2.8,3.54]){
          actions.update(t-time);
          time=t;
          const frame=[...world.set.mock.calls].reverse().find(([id,c])=>id===sheet && c===Transform);
          const pos=frame![2].pos as number[];
          expect(TABLE_TOP+pos[1]!).toBeGreaterThan(top+.002);
          expect(nodes.has(sheet as number)).toBe(true);
          if(cancel && t===2.1) break;
        }
        if(cancel) actions.cancel();
        else actions.update(ITEM_ACTION_SPECS.iou.timings.end-time+.001);
        expect(nodes.size).toBe(0);
        expect(actions.busy).toBe(false);
      }
    });
  }
  for(const item of ITEM_IDS){
    it(actor+' uses '+item+' and releases its presentation once',()=>{
      const {actions,host,assets,nodes}=fixture();
      actions.start(actor,item,1 as EntityHandle,[.78,1,actor==='boss'?-.92:.92],1,2,'blank',
        {debt:'gain',discarded:'live',next:item==='gloves'?{item:'hammer',model:9 as EntityHandle,from:[2.46,1,1.48]}:undefined});
      const {contact,end}=ITEM_ACTION_SPECS[item].timings;
      actions.update(contact);
      if(actor==='boss'){
        expect(host.bossFocus).toHaveBeenCalledTimes(item==='handcuffs'?2:1);
        expect(host.handMotion).not.toHaveBeenCalled();
        expect(host.actionHands).not.toHaveBeenCalled();
        const p=actions.bossPose!;
        expect(p.reach).toBeCloseTo(1);
        expect([...p.grip,...p.support].every(Number.isFinite)).toBe(true);
        expect(p.grip[2]).toBeLessThan(-1.6);
      }else{
        expect(host.focus).toHaveBeenCalledOnce();
        expect(actions.bossPose).toBeUndefined();
      }
      actions.sync(true,1,2,()=>true);
      actions.update(20);
      expect(actions.presentation?.time).toBe(contact);
      actions.sync(false,1,2,()=>true);
      actions.update(end);
      if(item==='gloves'){
        expect(actions.presentation?.item).toBe('hammer');
        expect(host.rest).not.toHaveBeenCalled();
      }
      actions.update(5);
      expect(actions.busy).toBe(false);
      expect(host.commit).toHaveBeenCalledTimes(item==='gloves'?2:1);
      expect(host.rest).toHaveBeenCalledOnce();
      if(item==='handcuffs') expect(nodes.size).toBeGreaterThan(0);
      actions.sync(false,1,2,()=>false);
      if(item==='handcuffs'){
        actions.update(.23);
        expect(nodes.size).toBeGreaterThan(0);
        actions.update(.33);
        expect(nodes.size).toBe(0);
      }
      actions.dispose();
      expect(nodes.size).toBe(0);
      expect(assets.release).toHaveBeenCalledTimes(assets.create.mock.calls.length);
    });
  }
}

it('重锤黑场随时钟暂停，取消时还原，已知和未知状态共用同一演出',()=>{
  for(const reading of [null,'blank','live'] as const){
    const {actions,host}=fixture();
    actions.start('player','hammer',1 as EntityHandle,[.78,1,.92],1,0,reading);
    actions.update(1.95);
    actions.cancel();
    expect(vi.mocked(host.flip!).mock.calls).toEqual([[1.95],[0]]);
  }
});

it('手套借用道具时，事件只附带实际目标和允许公开的结果',()=>{
  for(const chamber of ['live','blank'] as const) for(const target of ['hammer','aegis'] as const){
    const engine=new GameEngine();
    const events:GameEvent[]=[];
    const p=engine as unknown as Record<string,any>;
    p.phase='targeting';
    p.pendingShot='player';
    p.inputLocked=false;
    p.player.items=['gloves'];
    p.boss.items=[target];
    p.cylinder.chambers=[chamber];
    p.cylinder.cursor=0;
    engine.subscribe(e=>{if(e.type==='itemUsed')events.push(e);});
    engine.setItemPresentationGate(()=>new Promise(()=>{}));
    expect(engine.useItem('gloves',target)).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({item:'gloves',stolen:target});
    if(target==='hammer'){
      expect(events[0]).not.toHaveProperty('discarded');
      expect(JSON.stringify(events[0])).not.toMatch(/空膛|实弹|live|blank/);
      expect(engine.getSnapshot().cylinder.revealed).toBeNull();
      expect(p.cylinder.current).not.toBe(chamber);
    }else expect(events[0]).toMatchObject({discarded:chamber});
  }
});

it('致命借据等待演出结束才触发结局',async()=>{
  const engine=new GameEngine();
  const p=engine as unknown as Record<string,any>;
  p.phase='targeting';
  p.pendingShot='player';
  p.inputLocked=false;
  p.player.items=['iou'];
  p.boss.hp=4; p.player.hp=1;
  p.rng=()=>0;
  let finish!:()=>void;
  engine.setItemPresentationGate(()=>new Promise<void>(resolve=>{finish=resolve;}));
  expect(engine.useItem('iou')).toBe(true);
  expect(engine.getSnapshot().phase).toBe('targeting');
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(engine.getSnapshot().phase).toBe('gameOver');
});
