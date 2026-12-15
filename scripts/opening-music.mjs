import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function openingMusic(play) {
  const {page} = play;
  const read = 'blood-ante.compatibility';
  const samples = [];
  const track = page.locator('#ba-opening-music');
  const audible = () => page.waitForFunction(() => {
    const el = document.querySelector('#ba-opening-music');
    return el && el.currentTime > .1 && !el.paused && el.music?.level > .02;
  });
  for (const pass of ['first', 'reload']) {
    if (pass === 'reload') await play.reload();
    await track.waitFor({state:'attached', timeout:30000});
    await page.locator('html[data-forgeax-input="open"]').waitFor({state:'attached',timeout:60000});
    const prompt = page.locator('#ba-flight[data-audio-prompt] [data-return-prompt]');
    await page.waitForFunction(()=>{
      const el=document.querySelector('#ba-flight[data-audio-prompt] [data-return-prompt]');
      return !el || getComputedStyle(el).opacity==='1';
    });
    if (await prompt.isVisible()) {
      assert.match(await prompt.innerText(),/点击任意处开启声音并继续/);
      await play.screenshot(pass+'-audio-prompt');
      await page.mouse.click(20,20);
      await prompt.waitFor({state:'hidden', timeout:5000});
    }
    await audible();
    const at = await page.evaluate(() => document.querySelector('#ba-opening-music').currentTime);
    await play.screenshot(pass+'-music');
    await page.locator('#ba-flight').waitFor({state:'detached',timeout:30000});
    const start = page.getByRole('button',{name:/开始赴约/});
    await start.waitFor({state:'visible'});
    await play.waitFor(s=>s.contractVisible,{read,timeoutMs:20000});
    await audible();
    assert.equal(await track.count(),1);
    assert.ok(await page.evaluate(() => document.querySelector('#ba-opening-music').currentTime) >= at);
    if (pass==='first') {
      await page.getByRole('button',{name:'设置',exact:true}).click();
      await page.getByRole('button',{name:'静音',exact:true}).click();
      assert.ok(await page.evaluate(() => document.querySelector('#ba-opening-music').paused));
      await page.getByRole('button',{name:'取消静音',exact:true}).click();
      await audible();
      await page.getByRole('button',{name:'返回',exact:true}).click();
    }
    await play.screenshot(pass+'-menu');
    await page.evaluate(() => {
      const el = document.querySelector('#ba-opening-music');
      window.musicLevels = [];
      document.querySelector('.ba-title nav button').addEventListener('click', () => {
        function sample(){
          window.musicLevels.push(el.music.level);
          if(el.isConnected) requestAnimationFrame(sample);
        }
        sample();
      }, {once:true});
    });
    await start.click();
    await track.waitFor({state:'detached',timeout:8000});
    const levels=await page.evaluate(()=>window.musicLevels);
    assert.ok(levels[0]>.05 && levels.some(n=>n>levels[0]*.2 && n<levels[0]*.8) && levels.at(-1)<.02,JSON.stringify(levels));
    samples.push([levels[0],levels[Math.floor(levels.length/2)],levels.at(-1)]);
    await play.waitFor(s=>s.gripClosed,{read,timeoutMs:15000});
    await play.screenshot(pass+'-music-stopped');
    assert.equal(await track.count(),0);
  }
  return {samples};
}
