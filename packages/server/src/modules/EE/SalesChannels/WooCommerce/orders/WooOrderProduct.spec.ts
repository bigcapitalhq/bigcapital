import { orderProduct } from './WooOrderProduct';
import type { WooOrder, WooProduct } from '../types/WooCommerce.types';

const line: WooOrder['line_items'][number] = {
  id: 8,
  product_id: 21,
  variation_id: 24,
  name: ' Shirt - Blue ',
  sku: ' BLUE ',
  quantity: 3,
  subtotal: '25.00',
  total: '20.00',
  subtotal_tax: '2.50',
  total_tax: '2.00',
  taxes: [],
};
const variation: WooProduct = {
  id: 24,
  parent_id: 21,
  name: 'Blue shirt',
  sku: 'B24',
  price: '12.3456',
  short_description: '<p>Blue &amp; white 👕</p><script>irrelevant()</script>',
  description: 'Full catalog description',
};

/** Copy only native item fields from the purchased variation in the current catalog. */
it('uses the catalog name, code, plain text and native price precision', () => {
  expect(orderProduct('7', line, variation)).toEqual({
    orderId: '7',
    productId: '24',
    name: 'Blue shirt',
    sku: 'B24',
    sellPrice: 12.346,
    sellDescription: 'Blue & white',
  });
});

/** Do not borrow another variation's price or attach the parent's details to a child. */
it('falls back to the pre-discount order unit price for an unavailable variation', () => {
  for (const product of [
    undefined,
    { ...variation, id: 21 },
    { ...variation, parent_id: 6 },
  ]) {
    expect(orderProduct('7', line, product)).toMatchObject({
      name: 'Shirt - Blue',
      sku: 'BLUE',
      productId: '24',
      sellPrice: 8.333,
      sellDescription: undefined,
    });
  }
});

/** Avoid dividing by zero or overflowing the unsigned native price column. */
it('preserves free products and omits prices that cannot be stored', () => {
  expect(orderProduct('7', line, { ...variation, price: '0' }).sellPrice).toBe(
    0,
  );
  expect(orderProduct('7', { ...line, quantity: 0 }).sellPrice).toBeUndefined();
  for (const price of ['-1', '9999999999.9999']) {
    expect(
      orderProduct('7', line, { ...variation, price }).sellPrice,
    ).toBeUndefined();
  }
});
