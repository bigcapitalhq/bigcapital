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

  it('accepts the one-cent remainder produced by both payment forms', () => {
    const remainder = 10 - 9.99;
    expect(resolve([9.99, remainder], 10)).toBe(10);
    expect(resolve([9.99, remainder])).toBe(10);
    expect(() => resolve([9.99, remainder], 9.999)).toThrow(invalid);
  });

  it('tolerates a subtraction residue on the next document', () => {
    const remainder = 0.07 - 0.01 - 0.06;
    expect(resolve([0.01, 0.06, remainder], 0.07)).toBe(0.07);
    expect(() => resolve([0.01, 0.06, 0.0001], 1)).toThrow(invalid);
    expect(() => resolve([0.0001])).toThrow(invalid);
  });

  it('preserves a full discounted balance with or without a header', () => {
    const due = 10.05 - 10.05 * 0.01;
    expect(resolve([due], due)).toBe(due);
    expect(resolve([due])).toBe(due);
    expect(resolve([due], 9.95)).toBe(9.95);
    expect(() => resolve([due], 9.949)).toThrow(invalid);
  });

  it('rejects an excess even if the header and line round alike', () => {
    expect(() => resolve([1.0001], 1)).toThrow(invalid);
    expect(() => resolve([0.5004, 0.5004], 1)).toThrow(invalid);
  });

  it('also checks the sum after each line rounds to column precision', () => {
    expect(() => resolve([0.5005, 0.4995], 1)).toThrow(invalid);
    expect(resolve([0.5005, 0.4995])).toBe(1.001);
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

  it('bounds rounding noise on large payments with many lines', () => {
    const lines = [9_000_000_000, ...Array<number>(100).fill(1), 0.0001];
    expect(() => resolve(lines, 9_000_000_100)).toThrow(invalid);
  });

  it('checks the combined total at the column limit', () => {
    expect(resolve([9_999_999_999.999])).toBe(9_999_999_999.999);
    expect(() => resolve([9_999_999_999.999, 0.001])).toThrow(invalid);
  });
});
