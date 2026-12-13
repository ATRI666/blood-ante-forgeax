import assert from 'node:assert/strict';

const read = 'blood-ante.compatibility';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function validateOriginalRig(play) {
  const initial = await play.state(read);
  assert.equal(initial.heads, 6);
  assert.equal(initial.activations, 0);
  await play.screenshot('original-rig-before-impact');

  const impact = await play.step('trigger original Boss pose', async () => {
    await play.page.getByRole('button', { name: '播放首领受击验证' }).click();
    return play.waitFor(
      (state) => state.activations === 1 && Math.abs(state.headPitch) > 0.001,
      { read, timeoutMs: 20_000 },
    );
  });
  await play.screenshot('original-rig-after-impact');

  await play.reload();
  const reloaded = await play.state(read);
  assert.equal(reloaded.heads, initial.heads);
  assert.equal(reloaded.activations, 0);
  return { initial, impact, reloaded };
}
