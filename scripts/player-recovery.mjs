import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function playerRecovery(play) {
  const read = 'blood-ante.compatibility';
  const state = () => play.state(read);
  const page = play.page;
  await page.getByRole('button', { name: /走进走廊/ }).click();
  await page.locator('section[data-phase="walk"]').waitFor({ state: 'attached' });
  await play.advance(11.1, { read });
  await page.getByRole('button', { name: /左门/ }).click();
  await page.locator('section[aria-label="走廊"]').waitFor({ state: 'detached' });
  await page.locator('[aria-label="牌局"]').waitFor({ state: 'attached' });
  await play.advance(41, { read });
  for (let n=0;n<22 && (await state()).phase !== 'playerTurn';n++) await play.advance(2, { read });
  const first = await state();
  if (first.lesson === 'hit') await play.keyboard.press('Escape');
  await play.waitFor(s => !s.trial && s.phase === 'playerTurn', { read, timeoutMs: 12000 });
  const blackout = page.locator('[data-recovery="blackout"]');
  // Use only normal game input. No scene injection, forced outcomes or saves.
  for (let i = 0; i < 500; i++) {
    if (await blackout.count()) break;
    const actions = await page.locator('[aria-label="牌局"] button').allTextContents();
    if (actions.includes('要牌')) await play.keyboard.press('KeyH');
    else if (actions.includes('停牌')) await play.keyboard.press('KeyS');
    else if (actions.includes('点枪选目标')) await play.keyboard.press('KeyR');
    else await play.advance(.16, { read });
  }
  await blackout.waitFor({ state: 'attached', timeout: 2000 });
  const covered = await play.waitFor(s => s.shot === 'playerDown', { read, timeoutMs: 2000 });
  assert.ok(covered.recoveryMs < 970);
  assert.equal(await blackout.evaluate(el => getComputedStyle(el).opacity), '1');
  await play.screenshot('player-blackout');
  const low = await play.waitFor(s => s.recoveryMs >= 1820, { read, timeoutMs: 3000 });
  assert.equal(low.shot, 'playerDown');
  assert.ok(Math.abs(low.cameraY - .52) < .01);
  await play.screenshot('player-down');
  const rise = await play.waitFor(s => s.shot === 'playerSitUp' && s.cameraY > 1, { read, timeoutMs: 3000 });
  assert.equal(await blackout.count(), 0);
  await play.screenshot('player-rise');
  await play.waitFor(s => s.shot === 'table' && s.recoveryMs !== null, { read, timeoutMs: 3000 });
  await play.waitFor(s => s.shot === 'bloodPlayer', { read, timeoutMs: 3000 });
  await play.screenshot('player-after-rise');
  return { low, rise, end: await state() };
}
