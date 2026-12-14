import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function checkCorridor(play) {
  const read = 'blood-ante.compatibility';
  const phase = name => play.page.locator('section[data-phase="' + name + '"]').waitFor({ state: 'attached', timeout: 20000 });
  const light = predicate => play.waitFor(s => predicate(s.corridorLight), { read, timeoutMs: 15000 });
  async function observe(prefix) {
    await phase('ready');
    await light(value => value === 20);
    await play.screenshot(prefix + '-lit');
    const dim = await light(value => value > 0 && value < 1.3);
    assert.ok(Math.abs(dim.corridorLight - 1.2) < .001);
    await play.screenshot(prefix + '-dip');
    await light(value => value === 20);
    await play.page.getByRole('button', { name: /走进走廊/ }).click();
    await phase('walk');
    await play.advance(1);
    assert.equal((await play.state(read)).corridorLight, 20);
    await play.screenshot(prefix + '-walk');
  }
  await play.step('opening lamp', () => observe('opening'));
  await play.reload();
  await play.step('opening lamp after reload', () => observe('reload'));
  await play.advance(10.2);
  await phase('choose');
  assert.equal((await play.state(read)).corridorLight, 20);
  await play.screenshot('choose-door');
  await play.page.getByRole('button', { name: /左门/ }).click();
  await light(value => value === 0);
  await play.page.locator('section[aria-label="走廊"]').waitFor({ state: 'detached', timeout: 15000 });
  await play.advance(2);
  await play.screenshot('table-entry');
  return { corridorLight: (await play.state(read)).corridorLight };
}
