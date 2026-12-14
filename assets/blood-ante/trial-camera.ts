import type { ShotFraming, tableCamera } from './table-camera.ts';
import { playerDeckPosition } from './table-layout.ts';

type Focus = 'hit' | 'stand' | 'cards' | 'trump' | 'heal';
export type TrialShot = Focus | 'table' | 'bossHead' | 'bloodPlayer' | 'bloodBoss';
type Point = ShotFraming['lookAt'];

export function lessonFraming(focus: Focus, aspect: number, item: Point): ShotFraming {
  if (focus === 'trump') {
    const { x, z } = playerDeckPosition(aspect);
    return { position: [x + .12, 1.94, z + .59], lookAt: [x, 1.12, z], fov: 36 };
  }
  if (focus === 'heal') {
    const [x, y, z] = item;
    return { position: [x - .1, y + .84, z + .8], lookAt: [x, y + .12, z], fov: 38 };
  }
  const distance = Math.max(1, .95 / Math.max(.45, aspect));
  if (focus === 'cards') {
    return { position: [0, 1 + 1.64 * distance, 1.1 + 1.2 * distance], lookAt: [0, 1, 1.1], fov: 39 };
  }
  // Keep both physical keys in view, including the first stand to skip.
  const x = focus === 'hit' ? -.1 : .1;
  return { position: [x, 1 + 2.12 * distance, 1.55 + 1.68 * distance], lookAt: [x, 1, 1.55], fov: 40 };
}

type Rig = Pick<ReturnType<typeof tableCamera>, 'frame' | 'finishBlend' | 'resetShot' | 'setShot' | 'settled' | 'shot'>;

// The UI waits for the actual blend, including any reframe on rotation.
export function trialCamera(rig: Rig, item: Point) {
  let pending: number | undefined;
  let focus: Focus | undefined;
  let narrow = false;
  function reset() { pending = focus = undefined; }
  function move(shot: TrialShot, id: number, aspect: number, reduced: boolean) {
    reset();
    pending = id;
    if (reduced || shot === 'table') {
      rig.resetShot(reduced ? 0 : .9);
    } else if (shot === 'bossHead' || shot === 'bloodPlayer' || shot === 'bloodBoss') {
      if (!rig.setShot(shot, 1)) rig.resetShot(.9);
    } else {
      focus = shot;
      narrow = aspect < 1.2;
      if (rig.shot !== 'table') rig.resetShot(0);
      rig.frame(lessonFraming(shot, aspect, item), .95);
    }
  }
  function update(aspect: number, reduced: boolean) {
    if (focus && reduced) {
      focus = undefined;
      rig.resetShot(0);
    } else if (focus && narrow !== (aspect < 1.2)) {
      narrow = aspect < 1.2;
      rig.frame(lessonFraming(focus, aspect, item), .3);
    }
    if (pending === undefined || !rig.settled) return;
    const id = pending;
    pending = undefined;
    return id;
  }
  function finish(id: number) {
    if (pending === id) rig.finishBlend();
  }
  return { reset, move, update, finish };
}
