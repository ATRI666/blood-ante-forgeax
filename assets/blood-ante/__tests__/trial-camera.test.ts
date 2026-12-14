import { describe, expect, it, vi } from 'vitest';
import { lessonFraming, trialCamera } from '../trial-camera.ts';
import { playerDeckPosition } from '../table-layout.ts';

const item = [.78, 1, .92] as const;
function fixture() {
  const rig = { frame: vi.fn(), finishBlend: vi.fn(), resetShot: vi.fn(() => true), setShot: vi.fn(() => true), shot: 'table' as const, settled: false };
  return { rig, camera: trialCamera(rig, item) };
}

describe('看门人的试局特写', () => {
  it.each([.72, 1.19, 1.2, 1.78])('tracks the raised deck at aspect %s', aspect => {
    const { x, z } = playerDeckPosition(aspect);
    expect(lessonFraming('trump', aspect, item).lookAt).toEqual([x, 1.12, z]);
  });
  it('only acknowledges a settled move once, even when frames are slow', () => {
    const { rig, camera } = fixture();
    camera.move('trump', 4, 1.78, false);
    expect(rig.frame).toHaveBeenCalledWith(lessonFraming('trump', 1.78, item), .95);
    for (let i=0;i<200;i++) expect(camera.update(1.78,false)).toBeUndefined();
    rig.settled = true;
    expect(camera.update(1.78,false)).toBe(4);
    expect(camera.update(1.78,false)).toBeUndefined();
    expect(rig.resetShot).not.toHaveBeenCalled();
  });
  it('fast-forwards only the requested in-flight shot and sends one arrival', () => {
    const {rig,camera}=fixture();
    camera.move('cards',8,1.78,false);
    camera.move('trump',9,1.78,false);
    camera.finish(8);
    expect(rig.finishBlend).not.toHaveBeenCalled();
    camera.finish(9);
    expect(rig.finishBlend).toHaveBeenCalledTimes(1);
    rig.settled=true;
    expect(camera.update(1.78,false)).toBe(9);
    camera.finish(9);
    expect(rig.finishBlend).toHaveBeenCalledTimes(1);
    expect(camera.update(1.78,false)).toBeUndefined();
  });
  it('reframes on rotation and cancels outstanding requests at checkpoint', () => {
    const { rig, camera } = fixture();
    camera.move('trump', 1, 1.78, false);
    camera.update(.9, false);
    expect(rig.frame).toHaveBeenLastCalledWith(lessonFraming('trump', .9, item), .3);
    camera.reset();
    rig.settled = true;
    expect(camera.update(1.78,false)).toBeUndefined();
    expect(rig.frame).toHaveBeenCalledTimes(2);
  });
  it('uses the real racks and restores table picking afterwards', () => {
    const { rig, camera } = fixture();
    camera.move('heal', 1, 1.78, false);
    expect(rig.frame.mock.calls[0][0].lookAt).toEqual([.78, 1.12, .92]);
    camera.move('bloodBoss', 2, 1.78, false);
    camera.move('bloodPlayer', 3, 1.78, false);
    expect(rig.setShot.mock.calls).toEqual([['bloodBoss',1],['bloodPlayer',1]]);
    camera.move('table',4,1.78,false);
    expect(rig.resetShot).toHaveBeenCalledWith(.9);
    rig.settled=true;
    expect(camera.update(1.78,false)).toBe(4);
  });
  it('still acknowledges the table in reduced motion or when a focus is unavailable', () => {
    const { rig, camera } = fixture();
    rig.settled = true;
    camera.move('hit',1,1.78,true);
    expect(rig.frame).not.toHaveBeenCalled();
    expect(camera.update(1.78,true)).toBe(1);
    rig.setShot.mockReturnValue(false);
    camera.move('bloodBoss',2,1.78,false);
    expect(rig.resetShot).toHaveBeenCalledWith(.9);
    expect(camera.update(1.78,false)).toBe(2);
  });
});
