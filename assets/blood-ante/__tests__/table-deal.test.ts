import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {GameEngine, createSeededRandom, type GameEvent} from '../original/game/GameEngine.ts';
import {tableDeal} from '../table-deal.ts';

function setup() {
  const view={ready:false, atTally:false, busy:false};
  const shots:string[]=[], lines:string[]=[];
  const gate=tableDeal({
    ready:()=>view.ready, cardsBusy:()=>view.busy, atTally:()=>view.atTally,
    frame:shot=>{shots.push(shot);view.ready=false;return true;},
    say:(_,text)=>lines.push(text),
  });
  const game=new GameEngine({dealPresentation:gate.wait,dealDelayMs:340,rng:createSeededRandom(909)});
  const events:GameEvent['type'][]=[];
  game.subscribe(event=>{
    events.push(event.type);
    if(event.type==='checkpoint')gate.reset();
    if(event.type==='reload'||event.type==='itemsGranted')view.ready=false;
  });
  return {game, gate, view, shots, lines, events};
}

describe('deal and camera sequencing',()=>{
  beforeEach(()=>vi.useFakeTimers());
  afterEach(()=>vi.useRealTimers());
  const tick=(ms:number)=>vi.advanceTimersByTimeAsync(ms);
  it('does not deal during a slow initial reveal or accept input while cards are moving',async()=>{
    const {game,gate,view,events}=setup();
    game.start();
    await tick(20000);
    gate.update(20);
    expect(game.getSnapshot().phase).toBe('preparing');
    expect(events).not.toContain('roundStart');
    expect(game.hit()).toBe(false);
    expect(game.stand()).toBe(false);
    view.ready=true;
    gate.update(.01);
    await tick(339);
    expect(events).not.toContain('cardDealt');
    await tick(1021);
    expect(events.filter(e=>e==='cardDealt')).toHaveLength(4);
    view.busy=true;
    gate.update(9);
    await tick(5000);
    expect(game.getSnapshot().phase).toBe('dealing');
    expect(game.stand()).toBe(false);
    view.busy=false;
    gate.update(.01);
    await tick(0);
    expect(game.getSnapshot().phase).toBe('playerTurn');
    game.destroy();
  });
  it('checks again when a new round itself queues a reload and supply',async()=>{
    const {game,gate,view,events}=setup();
    game.start();
    await tick(2600);
    view.ready=true;
    gate.update(.01);
    await tick(1360);
    gate.update(.01);
    await tick(0);
    const probe=game as any;
    probe.phase='targeting';
    probe.pendingShot='player';
    probe.cylinder.chambers=['blank'];
    probe.cylinder.cursor=0;
    events.length=0;
    expect(game.chooseTarget('player')).toBe(true);
    await tick(5600);
    expect(events).toContain('reload');
    expect(events).toContain('itemsGranted');
    gate.update(12);
    await tick(15000);
    expect(events).not.toContain('cardDealt');
    expect(game.getSnapshot().player.hand.cards).toHaveLength(0);
    view.ready=true;
    gate.update(.01);
    await tick(340);
    expect(events.filter(e=>e==='cardDealt')).toHaveLength(1);
    game.destroy();
  });
  it('holds for the actual tally arrival, all lines, and the final camera blend',async()=>{
    const {game,gate,view,events,shots,lines}=setup();
    game.startAtLevel(2,[],0);
    await tick(3000);
    view.ready=true;
    gate.update(.16);
    gate.update(8);
    expect(shots).toEqual(['tally']);
    view.atTally=true;
    gate.update(.01);
    gate.update(1.56);
    expect(shots).toEqual(['tally','table']);
    gate.update(.11);
    gate.update(0);
    expect(lines).toHaveLength(1);
    gate.update(1.52);
    gate.update(1.30);
    expect(lines.at(-1)).toBe('现在，我就是她');
    gate.update(.97);
    expect(lines.at(-1)).toBe('');
    await tick(3000);
    expect(events).not.toContain('roundStart');
    view.ready=true;
    gate.update(.01);
    await tick(340);
    expect(events).toContain('cardDealt');
    game.destroy();
  });
  it('cancels stale clues and pending deals on a fresh checkpoint',async()=>{
    const {game,gate,view,events,lines}=setup();
    game.startAtLevel(2,[],0);
    await tick(2600);
    view.ready=true;
    gate.update(.16);
    view.atTally=true;
    gate.update(.01);
    gate.update(1.56);
    gate.update(.11);
    expect(lines).toHaveLength(1);
    game.startAtLevel(0,[],0);
    expect(lines.at(-1)).toBe('');
    await tick(2700);
    expect(events).not.toContain('cardDealt');
    view.ready=true;
    game.pause();
    gate.update(.02);
    await tick(2000);
    expect(events).not.toContain('roundStart');
    game.resume();
    await tick(340);
    expect(events.filter(e=>e==='cardDealt')).toHaveLength(1);
    game.destroy();
  });
});
