import type { ActorId, GameSnapshot } from './original/game/GameEngine.ts';
import { typingDurations } from './original/narrative/dialogue.ts';
import type { TrialShot } from './trial-camera.ts';
import type { TableAction } from './table-session.ts';
import { trialStep } from './trial.ts';

export type TrialPick = {type:'hit'|'stand'|'deck'|'item'|'arm'} | {type:'target';actor:ActorId} | {type:'trump';index:number};
type Beat = NonNullable<ReturnType<typeof trialStep>> | 'clue' | 'intro' | 'hand' | 'armed' | 'leaving';
type Channel = 'enemy' | 'player';
interface Output {
  send(action: TableAction): void;
  say(channel: Channel, text: string): void;
  rule(text: string, immediate?: boolean): void;
  onAdvance?(handler?: () => void): void;
  snap(id: number): void;
  move(shot: TrialShot, id: number): void;
  effect(name: 'hand' | 'reward' | 'arm' | 'flicker' | 'black' | 'clear'): void;
}

type Cue = () => void;
export const ruleFadeIn = 1200, ruleFadeOut = 800;

// Exactly one clock or camera acknowledgement can advance the current line.
// A player prompt leaves the queue parked until the matching table pick.
export function trialDialogue(out: Output) {
  let beat: Beat | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cueId = 0, pendingCamera: number | undefined;
  let queue: Cue[] = [];
  let input: TrialPick['type'] | undefined;
  let showingRule = false;
  let started = false;
  let rushingCamera = false;
  // A click belongs to the cue where it began. Old timers and delayed clicks
  // cannot advance the next cue or dispatch a required table action.
  let advance: Cue | undefined;
  function enableAdvance(fn?: Cue) {
    const current = () => {
      if (current !== advance || !fn) return;
      clearTimeout(timer);
      enableAdvance();
      fn();
    };
    advance = fn ? current : undefined;
    out.onAdvance?.(advance);
  }
  function cancel() {
    clearTimeout(timer);
    enableAdvance();
    rushingCamera = false;
    pendingCamera = input = undefined;
    queue = [];
  }
  function next() {
    enableAdvance();
    queue.shift()?.();
  }
  function after(ms: number, fn: Cue = next) { timer = setTimeout(fn, ms); }
  const pause = (ms: number): Cue => () => {
    enableAdvance(next);
    after(ms);
  };
  const move = (shot: TrialShot): Cue => () => {
    const id = ++cueId;
    pendingCamera = id;
    enableAdvance(() => {
      rushingCamera = true;
      out.snap(id);
    });
    out.move(shot, id);
  };
  const effect = (name: Parameters<Output['effect']>[0]): Cue => () => { out.effect(name); next(); };
  const line = (text: string, channel: Channel = 'enemy', hold = 1200): Cue => () => {
    const times = typingDurations(text), chars = [...text];
    let shown = '', i = 0;
    function type() {
      if (i === chars.length) {
        after(hold, () => { out.say(channel, ''); after(500); });
        return;
      }
      shown += chars[i];
      out.say(channel, shown);
      after(times[i++], type);
    }
    enableAdvance(() => { out.say(channel, ''); next(); });
    type();
  };
  function hideRule(done: Cue) {
    if (!showingRule) { done(); return; }
    showingRule = false;
    out.rule('');
    after(ruleFadeOut, done);
  }
  const rule = (text: string, pick?: TrialPick['type']): Cue => () => {
    showingRule = true;
    out.rule(text);
    if (pick) input = pick;
    else {
      enableAdvance(() => {
        showingRule = false;
        out.rule('', true);
        next();
      });
      after(ruleFadeIn + 3400, () => hideRule(next));
    }
  };
  function play(...cues: Cue[]) {
    cancel();
    queue = cues;
    hideRule(next);
  }
  function finish() {
    if (!beat || beat === 'leaving') return;
    beat = 'leaving';
    cancel();
    showingRule = false;
    out.say('enemy', '');
    out.rule('');
    out.effect('clear');
    out.send({type: started ? 'finishTrial' : 'start'});
  }
  function deck() {
    beat = 'trump';
    play(move('trump'), rule('点击左侧的王牌堆，查看你持有的王牌。', 'deck'));
  }
  function pick(action: TrialPick) {
    if (input === 'hit' && action.type === 'stand') { finish(); return; }
    if (!input || input !== action.type) return;
    input = undefined;
    switch (action.type) {
      case 'deck':
        beat = 'hand';
        play(move('table'), effect('hand'), pause(450), line('这张牌，应该能救你一回。'),
          rule('使用「血注·廿四」，将双方的目标点数改为 24 点。', 'trump'));
        break;
      case 'hit': case 'stand': {
        const type = action.type;
        play(() => out.send({type}));
        break;
      }
      case 'trump':
        play(() => out.send({type:'trump', index:action.index}));
        break;
      case 'item':
        play(() => out.send({type:'item', item:'sedative'}));
        break;
      case 'arm':
        play(effect('arm'));
        break;
      case 'target':
        play(() => out.send({type:'target', actor:action.actor}));
        break;
    }
  }
  return {
    get active() { return beat !== null; },
    get input() { return input; },
    beginClue() { beat = 'clue'; },
    start() {
      if (beat !== 'clue') return;
      beat = 'intro';
      play(line('你妹妹第一次坐在这儿的时候……也和你一样，什么都不懂。'),
        line('……她到底经历了什么？', 'player'), line('别急。先陪我玩一局。'),
        line('这一局，不收你的血。'), move('table'), rule('本局为试局，不会影响正式对局。'),
        () => { started = true; out.send({type:'trial'}); });
    },
    arrived(id: number) {
      if (id !== pendingCamera) return;
      pendingCamera = undefined;
      if (rushingCamera) {
        rushingCamera = false;
        next();
      } else {
        enableAdvance(next);
        after(400);
      }
    },
    pick,
    dismissHand() {
      if (beat !== 'hand') return;
      out.say('enemy', '');
      deck();
    },
    skip(includeClue = false) { if (includeClue || beat !== 'clue') finish(); },
    sync(state: GameSnapshot, armed: boolean) {
      if (beat === 'leaving' && state.started && !state.trial) {
        started = false;
        beat = null;
        return true;
      }
      if (!state.trial || beat === 'leaving') return false;
      const step = trialStep(state);
      const current = step === 'result' && armed ? 'armed' : step;
      if (!current || current === beat || (current === 'trump' && beat === 'hand')) return false;
      beat = current;
      switch (current) {
        case 'deal': case 'wait': play(); break;
        case 'hit':
          play(move('table'), line('看好自己的牌。尤其是扣着的那张。'),
            move('cards'), rule('牌堆中有 1 至 11 各一张牌，暗牌仅自己可见。'),
            move('table'), line('十七点……'), line('就凭这点数，也想赢我？'), line('再拿一张吧。'),
            move('hit'), rule('点击「要牌」抽取一张牌，尽可能接近 21 点。', 'hit'));
          break;
        case 'trump':
          play(pause(650), move('table'), line('啧……多了三点。'),
            move('cards'), rule('超过目标点数即为「爆牌」，通常会输掉本局。'),
            line('……我输了？', 'player'), move('bossHead'), line('谁告诉你……这里的规矩，不能改？'),
            move('trump'), rule('点击左侧的王牌堆，查看你持有的王牌。', 'deck'));
          break;
        case 'stand':
          play(pause(600), move('cards'), pause(1050), move('table'),
            line('瞧。一手废牌，倒成了满点。'), line('好好留着你的王牌。你不会总有这样的运气。'),
            line('已经够了。贪心的人，往往走不出这扇门。'),
            move('stand'), rule('点击「停牌」，保留当前点数并结束本次行动。', 'stand'));
          break;
        case 'confirm':
          play(move('table'), line('……我也不要了。'), line('没有别的花招了？'),
            move('stand'), rule('使用王牌后，双方需要重新确认停牌。', 'stand'));
          break;
        case 'reveal':
          play(move('table'), line('二十四点。看来，这回是我输了。'), effect('reward'));
          break;
        case 'heal':
          play(move('table'), rule('以满点赢得牌局，将额外获得一件道具。'),
            line('收下吧。你会需要它的。'), move('heal'), rule('赢得牌局后，可在裁决前使用道具。'),
            rule('点击「镇定剂」，恢复一袋血液。', 'item'));
          break;
        case 'result':
          play(move('table'), line('这里没有筹码。'), line('你的血，就是筹码。'),
            move('bloodPlayer'), rule('血袋代表你的生命，全部耗尽即死亡。'),
            move('table'), line('赢了牌，也就有了裁决的资格。'),
            rule('赢得牌局的一方，将获得本轮裁决权。'),
            line('不过，运气这东西……可不一定站在你这边。'),
            move('bloodBoss'), rule('对敌人开出空枪，裁决权将转移给敌人。'),
            move('bloodPlayer'), rule('对自己开出空枪，则直接结束本轮裁决。'),
            move('table'), line('那么……你选谁？'), rule('点击桌上的枪，开始裁决。', 'arm'));
          break;
        case 'armed': play(rule('点击一方的血袋架，选择裁决对象。', 'target')); break;
        case 'settle': {
          const transfer = state.pendingShot === 'boss';
          play(move('table'),
            line(transfer ? '呵……看来你没这个命。' : '……胆子倒是不小。'),
            line(transfer ? '现在，轮到我了。' : '算你走运。'),
            rule(transfer ? '对敌人空枪，裁决权已转移至敌方。' : '对自己空枪，双方均未损失血液，本轮结束。'),
            move('bossHead'), line('规矩，都明白了？'), line('……小棠也坐在这里，学过这些？', 'player', 2000),
            line('她学得比你快。'), effect('flicker'), pause(600), line('可惜……光是懂得规矩，还不够。'),
            effect('black'), pause(850), move('table'), effect('clear'), pause(550),
            line('试局结束。'), line('现在，该记账了。'), finish);
          break;
        }
      }
      return false;
    },
    dispose() { cancel(); beat = null; },
  };
}
