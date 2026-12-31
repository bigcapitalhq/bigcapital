import { DiscountType } from '@/common/types/Discount';
import { ItemEntry } from './models/ItemEntry';
import { ItemEntryTransformer } from './ItemEntry.transformer';

const makeEntry = (attrs: Partial<ItemEntry>): ItemEntry =>
  Object.assign(new ItemEntry(), {
    quantity: 2,
    rate: 50,
    taxRate: 13,
    discount: 0,
    discountType: DiscountType.Amount,
    ...attrs,
  });

const formatTotal = (entry: ItemEntry): string => {
  const transformer = new ItemEntryTransformer();
  transformer.setContext({ currencyCode: 'USD' });

  return transformer['totalFormatted'](entry);
};

describe('ItemEntryTransformer totalFormatted', () => {
  it('leaves tax out of a tax-exclusive line', () => {
    const entry = makeEntry({ isInclusiveTax: 0 });

    expect(formatTotal(entry)).toEqual('100.00');
  });

  it('keeps the tax already inside a tax-inclusive line', () => {
    const entry = makeEntry({ isInclusiveTax: 1 });

    expect(formatTotal(entry)).toEqual('100.00');
  });

  it('subtracts the line discount', () => {
    const entry = makeEntry({
      isInclusiveTax: 0,
      discount: 10,
      discountType: DiscountType.Percentage,
    });

    expect(formatTotal(entry)).toEqual('90.00');
  });
});
