import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function corridorAudio(play) {
  const {page} = play;
  const read = 'blood-ante.compatibility';
  const passes = [];
  for (const pass of ['first', 'reload']) {
    if (pass === 'reload') await play.reload();
    await page.locator('#ba-flight').waitFor({state:'detached', timeout:60000});
    const start = page.getByRole('button',{name:/开始赴约/});
    await start.waitFor({state:'visible', timeout:30000});
    await play.waitFor(s=>s.contractVisible,{read,timeoutMs:20000});

    // Observe real decoded sources without changing the audio graph or game clock.
    await page.evaluate(() => {
      const proto = AudioBufferSourceNode.prototype;
      const original = proto.start;
      const clips = [];
      window.finishCorridorAudioCheck = () => {
        proto.start = original;
        return clips;
      };
      proto.start = function (...args) {
        const result = original.apply(this,args);
        const phase = document.querySelector('section[data-phase]')?.dataset.phase;
        if ((phase === 'contract' || phase === 'walk') && this.buffer && !this.loop) {
          const seconds = this.buffer.duration;
          // Allow one sample of browser resampling drift.
          if (Math.abs(seconds-1.56)<.0001 || Math.abs(seconds-1.1331)<.0001) {
            clips.push({phase, cue:seconds>1.5?'paper':'rat',
              audible:this.context.state==='running' && this.buffer.getChannelData(0).some(v=>Math.abs(v)>.05)});
          }
        }
        return result;
      };
    });
    await start.click();
    await play.waitFor(s=>s.gripClosed,{read,timeoutMs:20000});
    await play.screenshot(pass+'-paper-pickup');
    await play.waitFor(s=>s.ratVisible && s.ratFollow>.28,{read,timeoutMs:20000});
    await play.screenshot(pass+'-rat-crossing');
    await play.waitFor(s=>!s.ratVisible,{read,timeoutMs:10000});
    const sources = await page.evaluate(()=>window.finishCorridorAudioCheck());
    assert.deepEqual(sources,[
      {phase:'contract',cue:'paper',audible:true},
      {phase:'walk',cue:'rat',audible:true},
    ]);
    passes.push(sources);
  }
  return {passes};
}
