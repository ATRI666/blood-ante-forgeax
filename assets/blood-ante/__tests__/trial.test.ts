import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM_IDS, type GameEvent, type GameSnapshot } from '../original/game/GameEngine.ts';
import { createTableSession, type TableGates, type TableMessage } from '../table-session.ts';
import { trialRewardCue, trialStep } from '../trial.ts';
import { trialDialogue } from '../trial-dialogue.ts';
import { tableNotice, tutorialHistory } from '../table-tips.ts';

function setup(gates: TableGates = {}, observe?: (state: GameSnapshot) => void) {
  const events: GameEvent[] = [];
  const port = {
    addEventListener() {}, removeEventListener() {}, start() {},
    postMessage(data: TableMessage) { if ('event' in data) events.push(data.event); },
  } as unknown as MessagePort;
  let snapshot!: GameSnapshot;
  const session = createTableSession(port, (event, state) => {
    snapshot = state;
    if (event.type === 'state') observe?.(state);
  }, {
    presentation: async () => {}, itemPresentation: async () => {},
    grantPresentation: async () => {}, ...gates,
  });
  session.dispatch({ type: 'localSeed', seed: 1214 });
  return { ...session, events, state: () => snapshot, step: () => trialStep(snapshot) };
}
const tick = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);

describe('血契试局', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('rapid clicks through the reveal cannot lose the reward before the tray is ready', async () => {
    let director: ReturnType<typeof trialDialogue> | undefined;
    let advance: (()=>void) | undefined;
    const cue = trialRewardCue();
    const grant = vi.fn(() => cue.ready);
    const game = setup({grantPresentation:grant}, state => director?.sync(state,false));
    const reward = vi.fn(cue.release);
    director = trialDialogue({
      send:game.dispatch, say:vi.fn(), rule:vi.fn(), move:vi.fn(),
      snap:id=>director!.arrived(id), onAdvance:fn=>{advance=fn;},
      effect:name=>{if(name==='reward')reward();},
    });
    const rush = async (ms:number) => {
      for (let t=0;t<ms;t+=20) {
        const click=advance;
        click?.(); click?.();
        await tick(20);
      }
    };
    game.dispatch({type:'trial'});
    await rush(5000);
    for (const action of [{type:'hit'},{type:'deck'},{type:'trump',index:0},{type:'stand'},{type:'stand'}] as const) {
      expect(director.input).toBe(action.type);
      director.pick(action); director.pick(action);
      await rush(4000);
    }
    expect(grant).toHaveBeenCalledTimes(1);
    expect(reward).toHaveBeenCalledTimes(1);
    expect(reward.mock.invocationCallOrder[0]).toBeLessThan(grant.mock.invocationCallOrder[0]);
    expect(game.step()).toBe('heal');
    expect(director.input).toBe('item');
    director.dispose();
    game.dispose();
  });
  it.each(['player', 'boss'] as const)('plays the whole scene including the %s choice, then starts an untouched run', async actor => {
    const { dispatch, state, step, events, dispose } = setup();
    dispatch({ type: 'trial' });
    await tick();
    expect(step()).toBe('hit');
    expect(state().player.hand.cards.map(c => c.rank)).toEqual([8, 9]);
    expect(state().boss.visibleHand.visible.map(c => c?.rank)).toEqual([10, undefined]);
    expect(state().player.trumps).toEqual(['go24', 'return']);
    dispatch({ type: 'trump', index: 0 });
    expect(step()).toBe('hit');
    dispatch({ type: 'hit' });
    dispatch({ type: 'hit' });
    await tick(200);
    expect(step()).toBe('trump');
    expect(state().player.hand.total).toBe(24);
    dispatch({ type: 'trump', index: 1 });
    expect(step()).toBe('trump');
    dispatch({ type: 'trump', index: 0 });
    await tick(500);
    expect(step()).toBe('stand');
    expect(state().roundTarget).toBe(24);
    expect(state().player.hand.busted).toBe(false);
    dispatch({ type: 'stand' });
    await tick(2000);
    expect(step()).toBe('confirm');
    dispatch({ type: 'stand' });
    await tick(3000);
    expect(step()).toBe('heal');
    expect(state().boss.hand.total).toBe(21);
    expect(state().lastPerfectWin).toBe(true);
    expect(state().player.items).toEqual(['sedative']);
    expect(state().player.hp).toBe(1);
    dispatch({ type: 'target', actor });
    expect(step()).toBe('heal');
    dispatch({ type: 'item', item: 'sedative' });
    await tick();
    expect(step()).toBe('result');
    expect(state().player.hp).toBe(2);
    expect(state().player.items).toEqual([]);
    expect(events.some(e => e.type === 'checkpoint' || e.type === 'execution')).toBe(false);
    dispatch({ type: 'target', actor });
    expect(state().phase).toBe('execution');
    await tick(5500);
    expect(step()).toBe('settle');
    expect(state().pendingShot).toBe(actor === 'boss' ? 'boss' : null);
    expect(events.filter(e => e.type === 'shot')).toEqual([
      expect.objectContaining({ target: actor, chamber: 'blank', damage: 0 }),
    ]);
    expect(events.some(e => e.type === 'checkpoint')).toBe(false);
    dispatch({ type: 'finishTrial' });
    const direct = setup();
    direct.dispatch({ type: 'start' });
    await tick();
    expect(state()).toEqual(direct.state());
    expect(events.filter(e => e.type === 'checkpoint')).toHaveLength(1);
    dispose();
    direct.dispose();
  });
  it.each(['boss','player'] as const)('guides every step without overlapping rules, camera or dialogue (%s)', async actor => {
    let director!: ReturnType<typeof trialDialogue>;
    const reward = trialRewardCue();
    let armed = false, talking = '', rule = '', moving = false;
    const shots: string[] = [], rules: string[] = [], lines: string[] = [];
    const { dispatch, state, dispose, step } = setup({
      grantPresentation: () => reward.ready,
    }, s => director?.sync(s, armed));
    director = trialDialogue({
      send: dispatch, snap: vi.fn(),
      say(_, text) {
        if (text) expect(moving || !!rule).toBe(false);
        if (!text && talking) lines.push(talking);
        talking = text;
      },
      rule(text) {
        if (text) expect(moving || !!talking).toBe(false);
        if (text) rules.push(text);
        rule = text;
      },
      move(name,id) {
        expect(talking || rule || moving).toBe(false);
        shots.push(name);
        moving = true;
        setTimeout(() => { moving = false; director.arrived(id); }, 1000);
      },
      effect(name) {
        if (name === 'reward') { expect(lines.at(-1)).toContain('我输了'); reward.release(); }
        if (name === 'arm') { armed = true; director.sync(state(), armed); }
      },
    });
    director.beginClue();
    director.start();
    await tick(70000);
    expect(director.input).toBe('hit');
    expect(rule).toContain('要牌');
    director.pick({ type:'hit' });
    expect(rule).toBe('');
    await tick(799);
    expect(step()).toBe('hit');
    await tick(50000);
    expect(rule).toContain('王牌堆');
    director.pick({ type:'deck' });
    await tick(11000);
    expect(rule).toContain('血注·廿四');
    director.dismissHand();
    await tick(2500);
    expect(director.input).toBe('deck');
    director.pick({ type:'deck' });
    await tick(11000);
    director.pick({ type:'trump', index:0 });
    await tick(40000);
    expect(rule).toContain('保留当前点数');
    director.pick({ type:'stand' });
    await tick(20000);
    expect(rule).toContain('重新确认');
    director.pick({ type:'stand' });
    await tick(50000);
    expect(rule).toContain('镇定剂');
    director.pick({ type:'item' });
    await tick(80000);
    expect(director.input).toBe('arm');
    expect(shots.slice(-3)).toEqual(['bloodBoss','bloodPlayer','table']);
    expect(rules.slice(-3,-1)).toEqual(['对敌人开出空枪，裁决权将转移给敌人。','对自己开出空枪，则直接结束本轮裁决。']);
    director.pick({ type:'arm' });
    await tick(1000);
    expect(director.input).toBe('target');
    director.pick({ type:'target',actor });
    await tick(65000);
    expect(rules.at(-1)).toBe(actor==='boss' ? '对敌人空枪，裁决权已转移至敌方。' : '对自己空枪，双方均未损失血液，本轮结束。');
    expect(lines).toContain(actor==='boss' ? '现在，轮到我了。' : '算你走运。');
    expect(lines.at(-1)).toBe('现在，该记账了。');
    expect(director.active).toBe(false);
    expect(state().trial).toBeUndefined();
    director.dispose();
    dispose();
  });
  it('waits for the matching camera, then holds for 400 ms and ignores stale acknowledgements', async () => {
    const move = vi.fn(), rule = vi.fn(), send = vi.fn();
    const director = trialDialogue({send,move,rule,say:vi.fn(),effect:vi.fn(),snap:vi.fn()});
    director.beginClue();
    director.start();
    await tick(30000);
    const id = move.mock.calls[0][1];
    director.arrived(id + 1);
    await tick(20000);
    expect(rule).not.toHaveBeenCalled();
    director.arrived(id);
    await tick(399);
    expect(rule).not.toHaveBeenCalled();
    await tick(1);
    expect(rule).toHaveBeenCalledWith('本局为试局，不会影响正式对局。');
    director.skip();
    await tick(10000);
    expect(send.mock.calls).toEqual([[{type:'start'}]]);
    director.dispose();
  });
  it('first physical stand skips and cancels outstanding text', async () => {
    const { dispatch, state, dispose } = setup();
    const say = vi.fn(), rule = vi.fn();
    const director = trialDialogue({send: dispatch,move:vi.fn(),rule,say,effect:vi.fn(),snap:vi.fn()});
    director.beginClue();
    director.start();
    await tick(30000);
    director.arrived(1);
    await tick(15000);
    director.sync(state(), false);
    for (const id of [2,3,4,5]) {
      director.arrived(id);
      await tick(18000);
    }
    expect(director.input).toBe('hit');
    director.pick({type:'stand'});
    await tick();
    expect(director.sync(state(), false)).toBe(true);
    expect(state().trial).toBeUndefined();
    expect(say).toHaveBeenLastCalledWith('enemy', '');
    expect(rule).toHaveBeenLastCalledWith('');
    director.dispose();
    dispose();
  });
  it('advances one line per click, lands the requested shot, and cancels stale timers', async () => {
    const say=vi.fn(), rule=vi.fn(), send=vi.fn(), move=vi.fn(), snap=vi.fn();
    let click: (() => void) | undefined;
    const director=trialDialogue({send,move,rule,say,snap,effect:vi.fn(),onAdvance:fn=>{click=fn;}});
    director.beginClue();
    director.start();
    const first = click!;
    first();
    expect(say).toHaveBeenLastCalledWith('player','…');
    const count = say.mock.calls.length;
    first();
    expect(say).toHaveBeenCalledTimes(count);
    await tick(120);
    expect(say.mock.calls.slice(count).every(([role])=>role==='player')).toBe(true);
    click!(); click!(); click!();
    expect(move.mock.calls).toEqual([['table',1]]);
    click!();
    expect(snap).toHaveBeenCalledWith(1);
    expect(click).toBeUndefined();
    director.arrived(2);
    expect(rule).not.toHaveBeenCalled();
    director.arrived(1);
    expect(rule).toHaveBeenCalledWith('本局为试局，不会影响正式对局。');
    click!();
    expect(rule).toHaveBeenLastCalledWith('',true);
    expect(send.mock.calls).toEqual([[{type:'trial'}]]);
    await tick(20000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(click).toBeUndefined();
    director.dispose();
  });
  it('can rush passive rules but waits for a new physical pick at every prompt', async () => {
    const {dispatch,state,dispose}=setup();
    dispatch({type:'trial'});
    await tick();
    const send=vi.fn(dispatch);
    let click: (()=>void)|undefined;
    const director=trialDialogue({send,move:vi.fn(),rule:vi.fn(),say:vi.fn(),effect:vi.fn(),
      snap:id=>director.arrived(id),onAdvance:fn=>{click=fn;}});
    director.sync(state(),false);
    director.pick({type:'stand'});
    expect(send).not.toHaveBeenCalled();
    for(let i=0;i<20 && click;i++) click();
    expect(director.input).toBe('hit');
    expect(click).toBeUndefined();
    await tick(20000);
    expect(send).not.toHaveBeenCalled();
    director.pick({type:'hit'});
    expect(click).toBeUndefined();
    await tick(1200);
    director.sync(state(),false);
    for(let i=0;i<20 && click;i++) click();
    expect(director.input).toBe('deck');
    expect(click).toBeUndefined();
    director.pick({type:'deck'});
    await tick(800);
    for(let i=0;i<20 && click;i++) click();
    expect(director.input).toBe('trump');
    expect(click).toBeUndefined();
    expect(send.mock.calls).toEqual([[{type:'hit'}]]);
    director.dispose();
    dispose();
  });
  it('cancels a pending presentation and never resumes a stale trial', async () => {
    let release!: () => void;
    const { dispatch, state, events, dispose } = setup({
      itemPresentation: () => new Promise<void>(resolve => { release = resolve; }),
    });
    dispatch({ type: 'trial' });
    await tick();
    dispatch({ type: 'hit' });
    await tick();
    dispatch({ type: 'trump', index: 0 });
    expect(state().inputLocked).toBe(true);
    dispatch({ type: 'finishTrial' });
    const n = events.length;
    release();
    await tick();
    expect(state().trial).toBeUndefined();
    expect(state().roundTarget).toBe(21);
    expect(state().player.hp).toBe(3);
    expect(state().runRounds).toBe(1);
    expect(events.slice(n).some(e => e.type === 'state' && e.snapshot.trial)).toBe(false);
    dispose();
  });
  it('restores the cumulative round count without replaying chapter entry', async () => {
    const { dispatch, state, events, dispose } = setup();
    dispatch({ type: 'checkpoint', levelIndex: 2, carryOver: ['magnifier'], runRounds: 5 });
    await tick();
    expect(events.find(e => e.type === 'checkpoint')).toMatchObject({
      levelIndex: 2, runRounds: 5, resumed: true, carryOver: ['magnifier'],
    });
    expect(state().runRounds).toBe(6);
    expect(state().round).toBe(1);
    dispatch({ type: 'restart' });
    await tick();
    expect(state().runRounds).toBe(1);
    expect(events.filter(e => e.type === 'checkpoint').at(-1)).not.toHaveProperty('resumed');
    dispose();
  });
  it('keeps resumed games outside the lesson', async () => {
    const { dispatch, state, dispose } = setup();
    dispatch({ type: 'checkpoint', levelIndex: 1, carryOver: ['sedative'] });
    dispatch({ type: 'trial' });
    await tick();
    expect(state().trial).toBeUndefined();
    expect(state().levelIndex).toBe(1);
    expect(state().player.items).toEqual(['sedative']);
    dispose();
  });
  it('keeps grants, new inventory and extra trump draws silent on a fresh profile', async () => {
    const { dispatch, state, dispose } = setup();
    dispatch({ type:'start' });
    await tick();
    const snap = state();
    expect(snap.phase).toBe('playerTurn');
    const player = { ...snap.player, trumps: ['love','go24'] as const, items: ['magnifier'] as const };
    expect(tableNotice({type:'state',snapshot:{...snap, player}})).toBeUndefined();
    expect(tableNotice({type:'itemDrawn',actor:'player',item:'magnifier'})).toBeUndefined();
    expect(tableNotice({type:'itemsGranted',grant:{reason:'tie',grants:[{actor:'player',items:['saw']}]}})).toBeUndefined();
    expect(tableNotice({type:'trumpPlayed',actor:'player',trump:'happiness',detail:'双方各抽一张'})).toBeUndefined();
    expect(tableNotice({type:'notice',message:'动作还没结束。'})).toBe('动作还没结束。');
    dispose();
  });
  it.each(ITEM_IDS)('keeps successful %s use out of the bottom notice for both actors', item => {
    for (const actor of ['player', 'boss'] as const) {
      expect(tableNotice({type:'itemUsed',actor,item,detail:'道具效果'})).toBeUndefined();
    }
  });
  it('keeps magnifier readings on the lens without a bottom notice', () => {
    expect(tableNotice({type:'itemUsed',actor:'player',item:'magnifier',detail:'窥见实弹。'})).toBeUndefined();
    for (const chamber of ['blank','live'] as const) {
      expect(tableNotice({type:'chamberRevealed',actor:'boss',chamber})).toBeUndefined();
      expect(tableNotice({type:'chamberRevealed',actor:'player',chamber})).toBeUndefined();
    }
  });
  it('remembers completion, supports reset and tolerates blocked storage', () => {
    let data = '';
    const win = { localStorage: {
      setItem: (_: string, value: string) => { data = value; }, getItem: () => data,
    } } as unknown as Window;
    tutorialHistory(win).mark('trial');
    expect(tutorialHistory(win).has('trial')).toBe(true);
    tutorialHistory(win).reset();
    expect(tutorialHistory(win).has('trial')).toBe(false);
    const memory = tutorialHistory(null);
    memory.mark('trial');
    expect(memory.has('trial')).toBe(true);
  });
});
