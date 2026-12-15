import type { GameSnapshot } from './original/game/GameEngine.ts';

type State = Pick<GameSnapshot, 'started' | 'trial' | 'phase'> & { player: { hp: number } };
type Track = { source: AudioBufferSourceNode; level: GainNode; mix: GainNode };
const normal = .7;

function hold(param: AudioParam, now: number) {
  const current = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(current, now);
}

// Short linear segments approximate the preview's smoothstep. A new hit can
// cancel the remaining segments without interrupting the source's playhead.
function fadeIn(param: AudioParam, start: number, duration: number, peak = 1) {
  param.setValueAtTime(0, start);
  for (let i = 1; i <= 32; i++) {
    const t = i / 32;
    param.linearRampToValueAtTime(peak * t * t * (3 - 2 * t), start + duration * t);
  }
}

export class TableMusic {
  private track?: Track;
  private clip?: AudioBuffer;
  private mix = normal;
  private wanted = false;
  private endingClip?: AudioBuffer;
  private ending?: { source: AudioBufferSourceNode; level: GainNode };
  private endingWanted = false;

  loadEnding(clip: AudioBuffer) {
    this.endingClip = clip;
    this.startEnding();
  }

  private startEnding() {
    if (!this.endingWanted || this.ending || !this.endingClip) return;
    const source = this.ctx.createBufferSource();
    const level = this.ctx.createGain();
    const now = this.ctx.currentTime;
    source.buffer = this.endingClip;
    source.loop = true;
    source.connect(level).connect(this.output);
    const gain = level.gain;
    // Regret is about 6 dB louder than the table loop.
    const peak = normal / 2;
    fadeIn(gain, now, 3, peak);
    this.ending = { source, level };
    source.onended = () => {
      if (this.ending?.source === source) this.ending = undefined;
      source.disconnect();
      level.disconnect();
    };
    source.start(now);
  }

  private leaveEnding() {
    this.endingWanted = false;
    if (!this.ending) return;
    const {source, level} = this.ending;
    this.ending = undefined;
    const now = this.ctx.currentTime;
    hold(level.gain, now);
    level.gain.linearRampToValueAtTime(0, now + 1.5);
    source.stop(now + 1.5);
  }

  constructor(private ctx: AudioContext, private output: AudioNode) {}

  load(clip: AudioBuffer) {
    this.clip = clip;
    this.start();
  }

  private start() {
    if (!this.clip || !this.wanted || this.track) return;
    const source = this.ctx.createBufferSource();
    const level = this.ctx.createGain();
    const mix = this.ctx.createGain();
    source.buffer = this.clip;
    source.loop = true;
    mix.gain.value = this.mix;
    source.connect(level).connect(mix).connect(this.output);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      mix.disconnect();
    };
    this.track = { source, level, mix };
    const now = this.ctx.currentTime;
    fadeIn(level.gain, now, 3);
    source.start(now);
  }

  sync(state: State | null, trial: boolean, cinematic: boolean, dialogue: boolean, manual: boolean) {
    if (state?.started && !state.trial && !trial &&
        (state.phase === 'victory' || state.phase === 'gameOver')) {
      this.stopTable(state.phase === 'victory' ? 2 : .01);
      this.endingWanted = true;
      this.startEnding();
      return;
    }
    this.leaveEnding();
    if (!state?.started || state.trial || trial || state.phase === 'idle' ||
        state.player.hp <= 0) return this.stopTable(.01);
    if (!this.wanted && (cinematic || manual)) return;
    this.wanted = true;
    const next = manual ? 0 : (dialogue || cinematic) ? normal / 2 : normal;
    if (this.track && this.mix !== next) {
      this.track.mix.gain.setTargetAtTime(next, this.ctx.currentTime, .08);
    }
    this.mix = next;
    this.start();
  }

  hit() {
    if (!this.track) return;
    const gain = this.track.level.gain;
    const now = this.ctx.currentTime;
    hold(gain, now);
    gain.linearRampToValueAtTime(0, now + .01);
    fadeIn(gain, now + .8, 3.2);
  }

  stop(duration = .01) {
    this.leaveEnding();
    this.stopTable(duration);
  }

  private stopTable(duration: number) {
    this.wanted = false;
    if (!this.track) return;
    const { level, source } = this.track;
    const now = this.ctx.currentTime;
    hold(level.gain, now);
    level.gain.linearRampToValueAtTime(0, now + duration);
    source.stop(now + duration);
    this.track = undefined;
  }
}
