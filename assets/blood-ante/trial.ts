import type { GameSnapshot } from './original/game/GameEngine.ts';

// A trial has one perfect-win reward. Its dialogue may finish before the
// engine's reveal delay, so remember completion from the start of this trial.
export function trialRewardCue() {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  return { ready, release };
}

export function trialStep(state: GameSnapshot) {
  if (!state.trial) return null;
  if (state.phase === 'roundEnd') return 'settle';
  if (state.phase === 'playerTurn' && !state.inputLocked) {
    if (state.player.hand.busted) return 'trump';
    if (state.roundTarget === 21) return 'hit';
    return state.trial === 'confirm' ? 'confirm' : 'stand';
  }
  if (state.phase === 'targeting' && !state.inputLocked) {
    return state.player.items.includes('sedative') ? 'heal' : 'result';
  }
  if (state.phase === 'resolving') return 'reveal';
  if (state.phase === 'bossTurn' || state.phase === 'playerTurn' || state.roundTarget === 24) return 'wait';
  return 'deal';
}
