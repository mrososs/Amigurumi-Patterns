import { describe, expect, it } from 'vitest';
import { pageWindow } from './table.ts';

describe('pageWindow', () => {
  it('shows every page when there are few', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(2, 3)).toEqual([1, 2, 3]);
  });

  it('keeps first, last, current and neighbours with gaps between', () => {
    expect(pageWindow(1, 11)).toEqual([1, 2, null, 11]);
    expect(pageWindow(6, 11)).toEqual([1, null, 5, 6, 7, null, 11]);
    expect(pageWindow(11, 11)).toEqual([1, null, 10, 11]);
  });

  it('does not put a gap between adjacent pages', () => {
    expect(pageWindow(3, 6)).toEqual([1, 2, 3, 4, null, 6]);
  });
});
