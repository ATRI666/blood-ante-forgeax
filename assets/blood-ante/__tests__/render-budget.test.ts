import { expect, it, vi } from 'vitest';
import { budgetChannel, installBudget, qualityChange, renderBudget } from '../render-budget.ts';
import { createBoxGeometry } from '../table-voxel.ts';
import { stackSurfaces } from '../card-stack.ts';

it('手机自动档忽略瞬间掉帧，连续掉帧降档，稳定后再恢复', () => {
  const b = renderBudget(true, 'auto');
  expect(b.size()).toEqual([1120, 504]);
  for (const fps of [30, 50, 25]) expect(b.sample(fps)).toBe(false);
  expect(b.sample(30)).toBe(true);
  expect(b.size()).toEqual([960, 432]);
  for (let i=0; i<12; i++) expect(b.sample(60)).toBe(false);
  expect(b.sample(60)).toBe(true);
  expect(b.size()).toEqual([1120, 504]);
});

it('桌面初始尺寸不变，手动档位不受帧率采样影响', () => {
  const b = renderBudget(false, 'auto');
  expect(b.size()).toBeNull();
  b.select('balanced');
  for (let i=0; i<20; i++) expect(b.sample(20)).toBe(false);
  expect(b.size()).toEqual([1920, 1080]);
  b.select('high');
  expect(b.size()).toBeNull();
});

it.each([true, false])('各画质均不限帧，保留宿主尺寸限制 (mobile=%s)', mobile => {
  const width = 'data-forgeax-render-width-limit', height = 'data-forgeax-render-height-limit';
  const attrs = new Map([[width, '1000']]);
  const canvas = {
    getAttribute: (key:string) => attrs.get(key),
    setAttribute: (key:string, value:string) => attrs.set(key, value),
    removeAttribute: (key:string) => attrs.delete(key),
  };
  const doc = Object.assign(new EventTarget(), {
    hidden: true, querySelector: () => canvas, documentElement: {hasAttribute: () => false},
  });
  const port = new EventTarget();
  const limit = vi.fn();
  const dispose = installBudget(doc as unknown as Document, port as MessagePort, mobile, 'auto', limit);
  expect(limit).toHaveBeenCalledWith(null);
  if (!mobile) {
    for (const detail of ['balanced', 'low', 'high', 'auto']) doc.dispatchEvent(new CustomEvent(qualityChange, {detail}));
    expect(limit.mock.calls).toEqual([[null]]);
    dispose();
    return;
  }
  const tick = () => port.dispatchEvent(new MessageEvent('message', {data:{channel:budgetChannel, fps:20}}));
  tick(); tick();
  expect(attrs.get(height)).toBe('504');
  doc.hidden = false;
  tick(); tick();
  expect(attrs.get(height)).toBe('432');
  expect(attrs.get(width)).toBe('960');
  doc.dispatchEvent(new CustomEvent(qualityChange, {detail:'high'}));
  expect(attrs.has(height)).toBe(false);
  expect(limit).toHaveBeenLastCalledWith(null);
  doc.dispatchEvent(new CustomEvent(qualityChange, {detail:'low'}));
  expect(attrs.get(width)).toBe('800');
  doc.dispatchEvent(new CustomEvent(qualityChange, {detail:'balanced'}));
  expect(limit.mock.calls).toEqual([[null]]);
  dispose();
  doc.dispatchEvent(new CustomEvent(qualityChange, {detail:'low'}));
  expect(attrs).toEqual(new Map([[width, '1000']]));
});

it('合并平面保留削角面积与朝向，堆叠保留贴图和层高', () => {
  const box = createBoxGeometry(1, .01, 1).unwrap();
  const positions = box.attributes.position as Float32Array;
  const indices = box.indices!;
  expect(indices.length).toBeLessThan(160);
  let top = 0;
  for (let i=0; i<indices.length; i+=3) {
    const a = indices[i]! * 3, b = indices[i+1]! * 3, c = indices[i+2]! * 3;
    if ([a,b,c].some(j => positions[j+1]! < 0)) continue;
    top += ((positions[b+2]!-positions[a+2]!)*(positions[c]!-positions[a]!)
          - (positions[c+2]!-positions[a+2]!)*(positions[b]!-positions[a]!))/2;
  }
  expect(top).toBeCloseTo(1-4/1600, 6);
  const parts = stackSurfaces(box, [{y:0,yaw:0},{y:1,yaw:Math.PI/2}]);
  expect(parts).toHaveLength(1);
  const merged = parts[0]!.mesh;
  expect(merged.indices!.length).toBe(indices.length*2);
  const p = merged.attributes.position as Float32Array;
  expect(p[positions.length]).toBeCloseTo(positions[2]!);
  expect(p[positions.length+1]).toBeCloseTo(positions[1]!+1);
  expect(p[positions.length+2]).toBeCloseTo(-positions[0]!);
  const uv = merged.attributes.uv as Float32Array;
  expect(uv.slice(uv.length/2)).toEqual(box.attributes.uv);
});

it('手机走廊中只降不升，进牌局后重新累计稳定帧', () => {
  const b = renderBudget(true, 'auto');
  for (let i=0; i<20; i++) expect(b.sample(60, true)).toBe(false);
  expect(b.sample(25, true)).toBe(false);
  expect(b.sample(25, true)).toBe(true);
  for (let i=0; i<20; i++) expect(b.sample(60, true)).toBe(false);
  for (let i=0; i<9; i++) expect(b.sample(60, false)).toBe(false);
  expect(b.sample(60, false)).toBe(true);
});
