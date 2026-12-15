import type { GameEngineOptions } from './original/game/GameEngine.ts';

const lines = [
  { speaker: 'enemy', text: '看到最下面的名字了吗？你再熟悉不过', seconds: 1.515 },
  { speaker: 'player', text: '接下来的招数，你会很熟悉的', seconds: 1.295 },
  { speaker: 'enemy', text: '现在，我就是她', seconds: .965 },
] as const;

interface Scene {
  ready(): boolean;
  cardsBusy(): boolean;
  frame(shot: 'table' | 'tally', seconds: number): boolean;
  atTally(): boolean;
  say(speaker: 'enemy' | 'player', text: string): void;
}

// One scene clock owns the camera and clue lines. Suspended frames never
// shorten a line, and a delayed return to the table cannot release the deal.
export function tableDeal(scene: Scene) {
  type Step = 'before' | 'after' | 'lead' | 'pan' | 'hold' | 'return' | 'talk';
  let step: Step = 'before';
  let remaining = 0, index = 0;
  let resolve: (() => void) | undefined;

  function finish() {
    if (step === 'talk') scene.say('enemy', '');
    step = 'before';
    const done = resolve;
    resolve = undefined;
    done?.();
  }
  const wait: NonNullable<GameEngineOptions['dealPresentation']> = (stage, level, round) => {
    finish();
    step = stage === 'before' && level === 2 && round === 1 ? 'lead' : stage;
    remaining = .15;
    index = 0;
    return new Promise<void>(done => { resolve = done; });
  };
  function update(dt: number) {
    if (!resolve || dt <= 0) return;
    switch (step) {
      case 'before':
      case 'after':
        if (scene.ready() && (step === 'before' || !scene.cardsBusy())) finish();
        return;
      case 'lead':
        if (scene.ready() && (remaining -= dt) <= 0 && scene.frame('tally', 1.2)) step = 'pan';
        return;
      case 'pan':
        if (scene.atTally()) { step = 'hold'; remaining = 1.55; }
        return;
      case 'hold':
        if ((remaining -= dt) <= 0 && scene.frame('table', 1.2)) {
          step = 'return';
          remaining = .1;
        }
        return;
      case 'return':
      case 'talk': {
        remaining -= dt;
        if (remaining > 0) return;
        const line = lines[index];
        if (!line) {
          scene.say('enemy', '');
          step = 'before';
          if (scene.ready()) finish();
          return;
        }
        step = 'talk';
        scene.say(line.speaker, line.text);
        remaining = line.seconds;
        index++;
      }
    }
  }
  return { wait, update, reset: finish, get active() { return !!resolve; } };
}
