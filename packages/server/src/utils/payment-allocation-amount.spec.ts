import { resolvePaymentAmount } from './payment-allocation-amount';

describe('resolvePaymentAmount', () => {
  const errorType = 'INVALID_PAYMENT_AMOUNT';
  const invalid = expect.objectContaining({ errorType });

  /** Build an allocation with one entry for each amount in the request. */
  function resolve(lines: number[], amount?: number | null) {
    return resolvePaymentAmount(
      lines.map((paymentAmount) => ({ paymentAmount })),
      amount,
      errorType,
    );
  }

  it('rejects a single allocation above the payment', () => {
    expect(() => resolve([60], 40)).toThrow(invalid);
  });

  it('checks the sum even when each line fits individually', () => {
    expect(() => resolve([30, 30], 40)).toThrow(invalid);
    expect(() => resolve([40, 0.001], 40)).toThrow(invalid);
  });

  it('forwards the bill payment error code', () => {
    const billError = 'INVALID_BILL_PAYMENT_AMOUNT';
    expect(() =>
      resolvePaymentAmount([{ paymentAmount: 60 }], 40, billError),
    ).toThrow(expect.objectContaining({ errorType: billError }));
  });

  it('distinguishes an omitted amount from an explicit zero', () => {
    expect(resolve([15, 25])).toBe(40);
    expect(resolve([15, 25], null)).toBe(40);
    expect(() => resolve([15, 25], 0)).toThrow(invalid);
  });

  it('preserves a matching payment and an unapplied surplus', () => {
    expect(resolve([15, 25], 40)).toBe(40);
    expect(resolve([40], 60)).toBe(60);
  });

  it('adds at column precision without rejecting floating point noise', () => {
    expect(resolve([0.1, 0.2], 0.3)).toBe(0.3);
    expect(resolve([0.1, 0.2])).toBe(0.3);
    expect(resolve([0.1 + 0.2], 0.3)).toBe(0.3);
    expect(resolve([0.333, 0.667], 1)).toBe(1);
  });

  it('rejects negative offsets and sub-unit allocations', () => {
    expect(() => resolve([60, -20], 40)).toThrow(invalid);
    expect(() => resolve([0.5006, 0.5006], 1)).toThrow(invalid);
    expect(() => resolve([1], 1.0001)).toThrow(invalid);
  });

  it('rejects non-finite values', () => {
    expect(() => resolve([NaN], 40)).toThrow(invalid);
    expect(() => resolve([40], Infinity)).toThrow(invalid);
  });

  it('checks the combined total at the column limit', () => {
    expect(resolve([9_999_999_999.999])).toBe(9_999_999_999.999);
    expect(() => resolve([9_999_999_999.999, 0.001])).toThrow(invalid);
  });
});
