import { sumBy } from 'lodash';
import { decimalSumBy } from './decimal-sum-by';

/** A row holding an optional amount. */
interface Row {
  amount?: number | null;
}

/**
 * Builds rows of the given amounts.
 * @param {(number | null | undefined)[]} amounts - Row amounts.
 * @returns {Row[]}
 */
const rowsOf = (amounts: (number | null | undefined)[]): Row[] =>
  amounts.map(
    /** Wraps the amount in a row. */
    (amount) => ({ amount }),
  );

/**
 * Picks the amount of the given row.
 * @param {Row} row - Row.
 * @returns {number}
 */
const pickAmount = (row: Row): number => row.amount;

/**
 * Sums the amounts of the rows of the given amounts with the helper.
 * @param {(number | null | undefined)[]} amounts - Row amounts.
 * @returns {number}
 */
const sumAmounts = (amounts: (number | null | undefined)[]): number =>
  decimalSumBy(rowsOf(amounts), pickAmount);

/** Exact decimal summation of the values picked from items. */
describe('decimalSumBy', () => {
  /** 0.02 + 0.175 is 0.19499999999999998 with float addition. */
  it('sums decimal values exactly', () => {
    expect(sumAmounts([0.02, 0.175])).toBe(0.195);
    expect(sumAmounts([0.1, 0.2])).toBe(0.3);
    expect(sumAmounts(Array(10).fill(0.1))).toBe(1);
  });

  /** Quantity x rate of two 3-decimal columns has 6 decimals. */
  it('sums six-decimal values exactly', () => {
    expect(sumAmounts([0.041625, 0.000375, 0.1])).toBe(0.142);
    expect(sumAmounts([1.000001, 2.000002, 0.000004])).toBe(3.000007);
  });

  /** The result is not rounded to any display precision. */
  it('does not round the result', () => {
    expect(sumAmounts([0.005, 0.005, 0.005])).toBe(0.015);
    expect(sumAmounts([0.001, 0.002])).toBe(0.003);
    expect(sumAmounts([0.000001])).toBe(0.000001);
  });

  /** Negative values are subtracted exactly. */
  it('sums negative values exactly', () => {
    expect(sumAmounts([0.3, -0.1])).toBe(0.2);
    expect(sumAmounts([-0.02, -0.175])).toBe(-0.195);
    expect(sumAmounts([0.1, -0.1])).toBe(0);
  });

  /** Integer sums are the same as plain addition. */
  it('keeps integer sums unchanged', () => {
    expect(sumAmounts([500, 100])).toBe(600);
    expect(sumAmounts([5, 2])).toBe(7);
    expect(sumAmounts([1234567, 7654321, -1])).toBe(8888887);
  });

  /** No items sum to zero, like lodash `sumBy`. */
  it('returns 0 for an empty array', () => {
    expect(sumAmounts([])).toBe(0);
    expect(sumBy([], pickAmount)).toBe(0);
  });

  /** The result is a plain JS number, not a decimal object. */
  it('returns a JS number', () => {
    expect(typeof sumAmounts([0.02, 0.175])).toBe('number');
    expect(typeof sumAmounts([])).toBe('number');
  });

  /** Undefined values are skipped and null counts as 0, like lodash `sumBy`. */
  it('skips undefined values and counts null as 0 like lodash sumBy', () => {
    const cases: (number | null | undefined)[][] = [
      [1, undefined, 2],
      [1, null, 2],
      [0.5, null, undefined, 0.25],
      [undefined, 3],
      [null, 3],
    ];

    cases.forEach(
      /** Compares the helper with lodash for the case. */
      (amounts) => {
        expect(sumAmounts(amounts)).toBe(sumBy(rowsOf(amounts), pickAmount));
      },
    );
    expect(sumAmounts([1, undefined, 2])).toBe(3);
    expect(sumAmounts([1, null, 2])).toBe(3);
    expect(sumAmounts([0.02, undefined, 0.175, null])).toBe(0.195);
  });

  /** Totals stay numeric when no value is defined. */
  it('returns 0 when every value is undefined or null', () => {
    // lodash `sumBy` returns undefined or null for these; the helper keeps 0.
    expect(sumAmounts([undefined, undefined])).toBe(0);
    expect(sumAmounts([null])).toBe(0);
    expect(sumAmounts([null, undefined])).toBe(0);
  });

  /** The iteratee picks each item's value exactly once. */
  it('calls the iteratee once per item', () => {
    const rows = rowsOf([0.02, undefined, 0.175]);
    const iteratee = jest.fn(pickAmount);

    expect(decimalSumBy(rows, iteratee)).toBe(0.195);
    expect(iteratee).toHaveBeenCalledTimes(3);
    rows.forEach(
      /** Checks the iteratee received the row. */
      (row, index) => {
        expect(iteratee).toHaveBeenNthCalledWith(index + 1, row);
      },
    );
  });

  /** The iteratee result is summed, not the item itself. */
  it('sums the values the iteratee picks', () => {
    const items = [
      { quantity: 0.02, cost: 1 },
      { quantity: 0.175, cost: 2 },
    ];

    expect(
      decimalSumBy(
        items,
        /** Picks the item quantity. */
        (item) => item.quantity,
      ),
    ).toBe(0.195);
    expect(
      decimalSumBy(
        items,
        /** Picks the item cost. */
        (item) => item.cost,
      ),
    ).toBe(3);
  });
});
