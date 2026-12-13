import {expect,it} from 'vitest';
import {visibleCardCount,cardSlot,cardSyncAction,dealOrigin,deckPileHeight,deckTopYaw} from '../table-cards.ts';

it('limits the table and keeps the fourth card clear of item slots',()=>{
  expect(visibleCardCount(12)).toBe(8);
  expect(visibleCardCount(0)).toBe(0);
  expect(cardSlot('player',3,4).pos[0]+.15).toBeCloseTo(.45);
  expect(cardSlot('boss',0,1).angle).toBeCloseTo(Math.PI);
});
it('stacks backs and offsets the deal origin',()=>{
  expect(dealOrigin(2)[1]).toBeCloseTo(1.168);
  expect(deckPileHeight(11)).toBeCloseTo(.1485);
  expect(deckTopYaw(Math.PI/1.2)).toBeCloseTo(.02);
});
it('only deals new slots and distinguishes exchange from reveal',()=>{
  const a={id:'a',model:'Card1'} as const;
  expect(cardSyncAction(null,a)).toBe('spawn');
  expect(cardSyncAction(a,a)).toBe('keep');
  expect(cardSyncAction(a,{id:'b',model:'Card3'})).toBe('swap');
  expect(cardSyncAction({id:'a',model:'BossHole'},a)).toBe('flip');
});
