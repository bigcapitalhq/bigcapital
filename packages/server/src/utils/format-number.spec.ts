import { formatNumber } from './format-number';

describe('formatNumber', () => {
  it('rounds half-cent amounts up', () => {
    expect(formatNumber(1.005, { currencyCode: 'USD' })).toBe('$1.01');
    expect(formatNumber(1.015, { currencyCode: 'USD' })).toBe('$1.02');
    expect(formatNumber(1.255, { currencyCode: 'USD' })).toBe('$1.26');
    expect(formatNumber(0.175, { currencyCode: 'USD' })).toBe('$0.18');
    expect(formatNumber(2.675, { currencyCode: 'USD' })).toBe('$2.68');
    expect(formatNumber(10.005, { currencyCode: 'USD' })).toBe('$10.01');
  });

  it('rounds decimal strings without binary float loss', () => {
    expect(formatNumber('1.005', { currencyCode: 'USD' })).toBe('$1.01');
    expect(formatNumber('1.015', { currencyCode: 'USD' })).toBe('$1.02');
  });

  it('rounds negative half-cent amounts symmetrically', () => {
    expect(formatNumber(-1.005, { currencyCode: 'USD' })).toBe('-$1.01');
  });

  it('rounds half-up after dividing by 1000', () => {
    expect(formatNumber(1005, { currencyCode: 'USD', divideOn1000: true })).toBe('$1.01');
  });

  it('rejects precision above the native toFixed limit', () => {
    expect(() => formatNumber(1.005, { currencyCode: 'USD', precision: 100000000 })).toThrow(RangeError);
  });
});
