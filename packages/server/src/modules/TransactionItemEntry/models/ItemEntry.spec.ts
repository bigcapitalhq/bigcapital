import { DiscountType } from '@/common/types/Discount';
import { ItemEntry } from './ItemEntry';

describe('ItemEntry.calcAmount', () => {
  it('returns the gross amount when no discount is set', () => {
    expect(ItemEntry.calcAmount({ quantity: 2, rate: 1000 })).toBe(2000);
    expect(ItemEntry.calcAmount({ quantity: 2, rate: 1000, discount: 0 })).toBe(
      2000,
    );
  });

  it('applies a percentage discount', () => {
    expect(
      ItemEntry.calcAmount({
        quantity: 2,
        rate: 1000,
        discount: 10,
        discountType: DiscountType.Percentage,
      }),
    ).toBe(1800);
  });

  it('treats a missing discount type as percentage', () => {
    expect(
      ItemEntry.calcAmount({ quantity: 2, rate: 1000, discount: 10 }),
    ).toBe(1800);
  });

  it('applies an amount discount', () => {
    expect(
      ItemEntry.calcAmount({
        quantity: 2,
        rate: 1000,
        discount: 100,
        discountType: DiscountType.Amount,
      }),
    ).toBe(1900);
  });
});

describe('ItemEntry.taxAmount', () => {
  /**
   * Builds an item entry of quantity 1 taxed at 10%, overridden by the given attributes.
   */
  const entry = (attrs: Partial<ItemEntry>) =>
    Object.assign(new ItemEntry(), { quantity: 1, taxRate: 10, ...attrs });

  it('taxes the full amount when there is no discount', () => {
    const e = entry({ rate: 1000, discount: 0 });
    expect(e.taxAmount).toBeCloseTo(100);
    expect(e.total).toBeCloseTo(1100);
  });

  it('treats an omitted discount as no discount', () => {
    const e = entry({ rate: 1000, discountType: DiscountType.Percentage });
    expect(e.taxAmount).toBeCloseTo(100);
    expect(e.total).toBeCloseTo(1100);
  });

  it('taxes the amount after a percentage discount (tax exclusive)', () => {
    const e = entry({
      rate: 1000,
      discount: 10,
      discountType: DiscountType.Percentage,
    });
    expect(e.taxAmount).toBeCloseTo(90);
    expect(e.totalExcludingTax).toBeCloseTo(900);
    expect(e.total).toBeCloseTo(990);
  });

  it('taxes the amount after an amount discount (tax exclusive)', () => {
    const e = entry({
      rate: 1000,
      discount: 100,
      discountType: DiscountType.Amount,
    });
    expect(e.taxAmount).toBeCloseTo(90);
    expect(e.totalExcludingTax).toBeCloseTo(900);
    expect(e.total).toBeCloseTo(990);
  });

  it('extracts tax from the amount after the discount (tax inclusive)', () => {
    const e = entry({
      rate: 1100,
      isInclusiveTax: 1,
      discount: 10,
      discountType: DiscountType.Percentage,
    });
    expect(e.taxAmount).toBeCloseTo(90);
    expect(e.totalExcludingTax).toBeCloseTo(900);
    expect(e.total).toBeCloseTo(990);
  });
});
