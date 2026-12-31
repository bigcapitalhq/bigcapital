import { bignumber } from 'mathjs';

/**
 * Sums the values picked by the iteratee with exact decimal arithmetic, so
 * 0.02 + 0.175 is 0.195 rather than 0.19499999999999998. It skips undefined
 * values and counts null as 0, as lodash `sumBy` does, but returns 0 rather
 * than null or undefined when there is nothing to add.
 * @param {T[]} items - The items to sum.
 * @param {(item: T) => number} iteratee - Picks the value to add of an item.
 * @returns {number}
 */
export const decimalSumBy = <T>(
  items: T[],
  iteratee: (item: T) => number,
): number =>
  items
    .reduce(
      /** Adds the picked value of the item to the decimal running total. */
      (total, item) => {
        const value = iteratee(item);

        return value === undefined ? total : total.plus(bignumber(value));
      },
      bignumber(0),
    )
    .toNumber();
