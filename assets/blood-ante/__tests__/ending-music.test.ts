import { recordedCues } from '../recorded-audio.ts';
import {it,expect,vi} from 'vitest';
import {TableMusic} from '../table-music.ts';
function make() {
 const node=()=>({connect:(next:any)=>next,disconnect:vi.fn(),gain:{value:0,setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn(),setTargetAtTime:vi.fn()}});
 const src=()=>({...node(),start:vi.fn(),stop:vi.fn(),onended:()=>{},loop:false});
 const sources:ReturnType<typeof src>[]=[],gains:ReturnType<typeof node>[]=[];
 const ctx={currentTime:0,createGain(){const n=node();gains.push(n);return n},createBufferSource(){const s=src();sources.push(s);return s}};
 const music=new TableMusic(ctx as any,node() as any);
 const sync=(phase:string,trial=false)=>music.sync({started:true,phase,trial,player:{hp:phase==='gameOver'?0:2}} as any,trial,false,false,false);
 return {ctx,sources,gains,music,sync};
}
const ending={duration:49.3} as AudioBuffer;
for (const phase of ['victory', 'gameOver']) {
  it(phase + ' loops continuously, fading only when leaving the result', () => {
    const { ctx, music, gains, sources, sync } = make();
    music.loadEnding(ending);
    sync('playerTurn');
    sync('levelClear');
    expect(sources).toHaveLength(0);
    ctx.currentTime = 4;
    sync(phase);
    const source = sources[0], gain = gains[0].gain;
    expect(source.loop).toBe(true);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(.35, 7);
    ctx.currentTime = 4 + ending.duration * 3;
    sync(phase);
    expect(sources).toHaveLength(1);
    expect(source.start).toHaveBeenCalledOnce();
    expect(source.stop).not.toHaveBeenCalled();
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(.35, 7);
    sync('playerTurn');
    expect(source.stop).toHaveBeenCalledExactlyOnceWith(ctx.currentTime + 1.5);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, ctx.currentTime + 1.5);
    sync(phase);
    source.onended();
    sync(phase);
    expect(sources).toHaveLength(2);
    expect(sources[1].loop).toBe(true);
    music.stop();
    expect(sources[1].stop).toHaveBeenCalledOnce();
  });
}

it('handles late decode and never plays in trial or after exit', () => {
  const { music, sources, sync } = make();
  sync('victory');
  sync('idle');
  music.loadEnding(ending);
  sync('gameOver', true);
  expect(sources).toHaveLength(0);
  const late = make();
  late.sync('gameOver');
  late.music.loadEnding(ending);
  late.music.loadEnding(ending);
  expect(late.sources).toHaveLength(1);
  expect(late.sources[0].loop).toBe(true);
});

it('routes the ending cue independently of the table loop', () => {
  expect(recordedCues.regret).toBe('preloadEndingMusic');
  expect(recordedCues).not.toHaveProperty('roulette-loop');
});
