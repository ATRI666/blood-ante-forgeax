import {afterEach, expect, it, vi} from 'vitest';
import {bossTrumpOverlay, enemyTrumpText} from '../boss-trump.ts';
import {createTableSession, type TableMessage} from '../table-session.ts';
import {TRUMP_IDS, type GameSnapshot} from '../original/game/GameEngine.ts';

afterEach(() => vi.useRealTimers());

it('正式局通过消息确认每张牌，重复、过期确认不会穿透到下一张', async () => {
  vi.useFakeTimers();
  const played: string[] = [];
  let state!: GameSnapshot;
  let receive!: (message: MessageEvent<TableMessage>) => void;
  const port = {
    addEventListener(_type:string, listener:typeof receive) { receive=listener; },
    removeEventListener(){},start(){},
    postMessage(data: TableMessage) {
      if (!('event' in data)) return;
      if (data.event.type==='state') state=data.event.snapshot;
      if (data.event.type==='trumpPlayed') played.push(data.event.trump);
    },
  } as unknown as MessagePort;
  const session = createTableSession(port,()=>{});
  const confirm = (id:number) => receive({data:{channel:'blood-ante/table',action:{type:'confirmBossTrump',id}}} as MessageEvent<TableMessage>);
  session.dispatch({type:'localSeed',seed:1});
  session.dispatch({type:'checkpoint',levelIndex:2,carryOver:[]});
  await vi.advanceTimersByTimeAsync(5000);
  session.dispatch({type:'stand'});
  await vi.advanceTimersByTimeAsync(30000);
  const first = state.bossTrump!;
  expect(first).toBeDefined();
  session.dispatch({type:'sync'});
  expect(state.bossTrump).toEqual(first);
  expect(played).toEqual([]);
  confirm(first.id);
  confirm(first.id);
  await vi.advanceTimersByTimeAsync(30000);
  expect(played).toEqual([first.trump]);
  expect(state.bossTrump).toBeUndefined();
  session.dispatch({type:'checkpoint',levelIndex:2,carryOver:[]});
  await vi.advanceTimersByTimeAsync(5000);
  session.dispatch({type:'stand'});
  await vi.advanceTimersByTimeAsync(30000);
  const next = state.bossTrump!;
  expect(next).toBeDefined();
  expect(next.id).not.toBe(first.id);
  confirm(first.id);
  await vi.advanceTimersByTimeAsync(30000);
  expect(played).toEqual([first.trump]);
  expect(state.bossTrump).toEqual(next);
  confirm(next.id);
  await vi.advanceTimersByTimeAsync(100);
  expect(played).toEqual([first.trump,next.trump]);
  expect(state.bossTrump).toBeUndefined();
  session.dispose();
});

it('点牌面与点背景各确认一次，切换横竖屏不会自动确认', () => {
  const acknowledge = vi.fn(), flip = vi.fn();
  let finish!: () => void;
  class Node {
    children: Node[] = [];
    hidden = false;
    onclick?: (event: {target:Node;stopPropagation():void}) => void;
    append(...children:Node[]) { this.children.push(...children); }
    setAttribute() {}
    focus() {}
    remove() {}
    animate() {
      const anim = {onfinish:()=>{},cancel:()=>{}};
      finish = () => anim.onfinish();
      return anim;
    }
  }
  const root = Object.assign(new Node(),{ownerDocument:{createElement:()=>new Node()}});
  const ui = bossTrumpOverlay(root as unknown as HTMLElement,acknowledge,flip);
  const layer = root.children[1]!;
  const card = layer.children[1]!;
  const click = (target:Node) => layer.onclick!({target,stopPropagation(){}});
  const first = {id:1,trump:'return'} as const;
  ui.sync(first,false);
  ui.sync(first,true);
  expect(ui.visible).toBe(false);
  ui.sync(first,false);
  expect(flip).toHaveBeenCalledTimes(1);
  expect(acknowledge).not.toHaveBeenCalled();
  click(card);
  click(layer);
  finish();
  expect(acknowledge.mock.calls).toEqual([[1]]);
  ui.sync(undefined,false);
  ui.sync({id:2,trump:'card3'},false);
  click(layer);
  finish();
  expect(acknowledge.mock.calls).toEqual([[1],[2]]);
  ui.dispose();
});

it('王牌效果从玩家视角说明，不泄露暗牌', () => {
  for (const id of TRUMP_IDS) expect(enemyTrumpText(id)).not.toMatch(/undefined|NaN/);
  expect(enemyTrumpText('remove')).toContain('你的最后一张明牌');
  expect(enemyTrumpText('return')).toContain('对手将自己的最后一张明牌');
});
