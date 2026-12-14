import { describe, expect, it } from 'vitest';
import { paginateEntries } from '../guide-paper.ts';

describe('handbook pagination', () => {
  it('balances full spreads instead of leaving a single item on the last spread', () => {
    expect(paginateEntries(Array(8).fill(90), 10, 300, 2)).toEqual([0,2,4,6]);
  });

  it('counts inter-entry gaps, but never a trailing gap', () => {
    expect(paginateEntries([50,40,60], 10, 100, 1)).toEqual([0,2]);
    expect(paginateEntries([50,40,60], 11, 100, 1)).toEqual([0,1,2]);
  });

  it('keeps an oversized entry alone and accessible even in landscape', () => {
    expect(paginateEntries([210,50,40], 5, 95, 2)).toEqual([0,1]);
    expect(paginateEntries([210], 5, 95, 2)).toEqual([0]);
    expect(paginateEntries([], 5, 95, 2)).toEqual([]);
  });

  it('preserves every entry once without breaking it across pages', () => {
    const heights=[82,91,50,20,58,90,81,57,45,74,59,66,50,23];
    for (const columns of [1,2]) for (const height of [110,185,265,450,900]) {
      const starts=paginateEntries(heights, 9, height, columns);
      expect(starts[0]).toBe(0);
      const slices=starts.map((at,i)=>heights.slice(at,starts[i+1]));
      expect(slices.flat()).toEqual(heights);
      for (const slice of slices) {
        expect(slice.length).toBeGreaterThan(0);
        expect(slice.reduce((sum,n)=>sum+n) + (slice.length-1)*9).toBeLessThanOrEqual(height);
      }
    }
  });
});
