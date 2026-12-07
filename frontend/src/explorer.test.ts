import { describe, expect, it } from 'vitest';
import { between, formatSize, formatSpace } from './explorer';
describe('between', () => {
  it('takes the range in either direction', () => {
    expect(between(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c']);
  });

  it('falls back to the clicked item when the anchor is gone', () => {
    expect(between(['a', 'b'], 'x', 'b')).toEqual(['b']);
  });
});

describe('formatSize and formatSpace', () => {
  const format = (value: number) =>
    new Intl.NumberFormat('hr-HR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      value,
    );

  it('keep one unit whatever the size', () => {
    expect(formatSize(0, format)).toBe('0,00 MB');
    expect(formatSize(512, format)).toBe('0,01 MB');
    expect(formatSize(1_234_567, format)).toBe('1,23 MB');
    expect(formatSize(4_000_000_000, format)).toBe('4.000,00 MB');
    expect(formatSpace(52_000_000, format)).toBe('0,05 GB');
    expect(formatSpace(2_000_000_000_000, format)).toBe('2.000,00 GB');
  });
});
