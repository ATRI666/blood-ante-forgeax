import {expect,it} from 'vitest';
import {trumpSlot,trumpDealPose,trumpNeedsRelayout,wantedTrumpKeys,gainedTrumps,trumpDeckPoint,DECK_POS} from '../table-trumps.ts';

it('mirrors and retires target cards',()=>{
  const a=trumpSlot('player'),b=trumpSlot('boss');
  expect(a.pos[2]).toBe(-b.pos[2]);
  expect(b.angle).toBeCloseTo(Math.PI-a.angle);
  expect(trumpNeedsRelayout(a.pos,a.angle,a)).toBe(false);
  expect(trumpNeedsRelayout(b.pos,b.angle,a)).toBe(true);
  expect([...wantedTrumpKeys({player:['go24'],boss:[]})]).toEqual(['trump-player-table-0']);
  expect(wantedTrumpKeys({player:[],boss:[]}).size).toBe(0);
});
it('flies on an elevated arc and settles exactly',()=>{
  const a=trumpSlot('player'),pose=(t:number)=>trumpDealPose(t,DECK_POS,a.pos,a.angle);
  expect(pose(-1).pos).toEqual(DECK_POS);
  expect(pose(.25).pos[1]).toBeGreaterThan(1.15);
  expect(pose(1).scale).toBeCloseTo(1.05);
  a.pos.forEach((x,i)=>expect(pose(1).pos[i]).toBeCloseTo(x));
});
it('tracks duplicate draws without replaying reordered hands',()=>{
  expect(gainedTrumps(['go24','go27'],['go27','go24','go24'])).toEqual(['go24']);
  expect(gainedTrumps(['go27'],[])).toEqual([]);
  expect(trumpDeckPoint('boss',1)[2]).toBe(-1.48);
  expect(trumpDeckPoint('player',1.8)[0]).toBe(-1.28);
});
