import { describe, it, expect } from 'vitest';
import { tableCamera } from '../table-camera.ts';
import { tableBloodCloseup } from '../table-blood-closeup.ts';
import { recoveryFill, visionEndMs } from '../player-recovery.ts';
import { BossPoseController } from '../BossPose.ts';
import type { GameSnapshot } from '../original/game/GameEngine.ts';

function setup(levelIndex = 0) {
  const camera = tableCamera({ set: () => ({ unwrap() {} }) } as never, {} as never, {
    chapterIndex: levelIndex, bloodFocus: () => [1,2,3], bossHeadFocus: () => null,
  });
  const pose = new BossPoseController();
  let empty = false;
  const rack = { sync() {}, drained: () => empty };
  const cut = tableBloodCloseup({
    camera, pose, levelIndex: () => levelIndex,
    racks: { player: rack, boss: rack },
    snapshot: () => ({boss:{hp:1},player:{hp:1}} as GameSnapshot),
  });
  function advance(frames: number) {
    for (let i=0; i<frames; i++) {
      cut.update(.01);
      camera.update(.01);
      if (!cut.bossPoseHold) pose.update(.01);
    }
  }
  function hit(hpAfter = 1) {
    pose.triggerHit({ level:0, hpAfter, damage:1, maxHp:2, controlled:levelIndex===1, suspended:levelIndex===2 });
  }
  return { camera, pose, cut, advance, hit, empty: () => {empty=true;} };
}

describe('execution camera and recovery gates', () => {
  it('keeps the first-person camera low until focus returns, then rises before draining', () => {
    const {camera,cut,advance,empty}=setup();
    camera.snap('execute');
    expect(cut.play('player',1,1)).toBe(true);
    cut.update(0);
    advance(10);
    expect(cut.playerElapsedMs).toBe(100);
    expect(camera.shot).toBe('execute');
    expect(cut.beforeShot('table')).toBe(false);
    advance(10);
    expect(camera.shot).toBe('playerDown');
    advance(40);
    expect(camera.position).toEqual([.18,.52,3.62]);
    expect(recoveryFill(cut.playerElapsedMs!)).toBeCloseTo(3.8);
    cut.update(0);
    expect(cut.playerElapsedMs).toBe(600);
    advance(150);
    expect(cut.playerElapsedMs).toBe(visionEndMs);
    expect(camera.shot).toBe('playerDown');
    expect(cut.beforeShot('bulletTray')).toBe(false);
    advance(15);
    expect(camera.shot).toBe('playerSitUp');
    advance(80);
    expect(camera.position[1]).toBeGreaterThan(.90);
    expect(camera.position[1]).toBeLessThan(.96);
    expect(recoveryFill(cut.playerElapsedMs!)).toBeCloseTo(1.9);
    advance(80);
    expect(camera.position[1]).toBeCloseTo(1.34);
    expect(recoveryFill(cut.playerElapsedMs!)).toBe(0);
    advance(20);
    expect(camera.shot).toBe('table');
    advance(170);
    expect(camera.shot).toBe('bloodPlayer');
    expect(cut.playerElapsedMs).toBeNull();
    advance(74);
    expect(cut.draining).toBe(false);
    advance(1);
    expect(cut.draining).toBe(true);
    empty(); advance(26);
    expect(cut.active).toBe(false);
    expect(camera.shot).toBe('table');
  });

  it('does not accumulate first-cut delay or let a pending result jump ahead of the rise',()=>{
    const {cut,camera,empty,advance}=setup();
    expect(cut.play('player',2,0)).toBe(false);
    expect(cut.play('player',1,1,true)).toBe(false);
    expect(cut.playerElapsedMs).toBeNull();
    cut.play('player',0,1); cut.update(0);
    cut.update(.29);
    expect(camera.shot).toBe('playerDown');
    cut.setResolutionShot('death',1.6);
    advance(196);
    expect(camera.shot).toBe('playerSitUp');
    empty(); advance(450);
    expect(camera.shot).toBe('death');
    expect(cut.active).toBe(false);
  });
  it('uses active delta for delay, cubic push, cancellation and return', () => {
    const {camera:c}=setup();
    c.playExecution(false,false);
    c.update(.7); expect(c.pushDistance).toBe(0);
    c.update(.15); expect(c.cameraBlend).toBeCloseTo(1);
    c.update(.9); expect(c.pushDistance).toBeCloseTo(.12);
    c.update(0); expect(c.pushDistance).toBeCloseTo(.12);
    c.update(1.05); expect(c.pushDistance).toBeCloseTo(.24);
    c.setShot('bloodBoss',.55); c.update(.275);
    expect(c.pushDistance).toBeCloseTo(.12);
    c.resetShot(.7); c.update(.7); expect(c.pushDistance).toBeCloseTo(0);
    c.playExecution(false,false); c.update(.2); c.cancelExecution(.85); c.update(4);
    expect(c.pushDistance).toBe(0);
    for (const reduced of [true,false]) {
      c.playExecution(!reduced,reduced); c.update(3); expect(c.pushDistance).toBe(0);
    }
  });
  it.each([0,1,2])('waits for hit, actual liquid, stable return and chapter-specific pose at index %i', level => {
    const {camera:c,pose,cut,advance,hit,empty}=setup(level);
    c.playExecution(false,false);
    cut.play('boss',1,1);
    advance(5); expect(cut.bossPoseHold).toBe(false);
    hit(); cut.update(0);
    const observed = new Set<string>();
    for(let i=0; i<800 && !cut.bossPoseHold; i++){observed.add(pose.state());advance(1);}
    expect(observed.has(level===2?'struggle':'launch')).toBe(true);
    expect(pose.state()).toBe(level===2?'still':'plant');
    expect(c.shot).toBe('bloodBoss');
    const progress=pose.stateProgress();
    advance(74);expect(cut.draining).toBe(false);
    advance(1);expect(cut.draining).toBe(true);
    advance(900);expect(pose.stateProgress()).toBe(progress);
    expect(c.shot).toBe('bloodBoss');
    empty();advance(25);expect(c.shot).toBe('bloodBoss');
    advance(1);expect(c.shot).toBe('table');
    advance(69);
    // Repeated 1/70 additions can leave blend a few ulps below 1.
    expect(c.cameraBlend).toBeCloseTo(1, 12);
    if (!c.settled) advance(1);
    expect(c.settled).toBe(true);expect(cut.bossPoseHold).toBe(true);
    advance(1);
    if(level===2){
      expect(c.shot).toBe('bossHead');advance(54);
      expect(c.cameraBlend).toBeCloseTo(1, 12);
      if (!c.settled) advance(1);
      expect(c.settled).toBe(true);
      advance(22);expect(cut.bossPoseHold).toBe(true);advance(1);
    }
    expect(cut.bossPoseHold).toBe(false);
    advance(900);expect(pose.state()).toBe('idle');expect(c.shot).toBe('table');
    expect(cut.active).toBe(false);
  });
  it('defers fatal resolution, bypasses blank and reduced-motion closeups',()=>{
    const {cut,hit,advance,empty,camera,pose}=setup();
    expect(cut.play('boss',2,0)).toBe(false);
    expect(cut.play('boss',1,1,true)).toBe(false);
    hit(0);cut.play('boss',0,1);cut.setResolutionShot('victory',1.4);
    advance(500);expect(pose.state()).toBe('deadProne');expect(camera.shot).toBe('bloodBoss');
    empty();advance(28);expect(camera.shot).toBe('victory');
    expect(cut.bossPoseHold).toBe(false);
  });
});
