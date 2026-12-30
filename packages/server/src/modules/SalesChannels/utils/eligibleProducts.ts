import type { ChannelProduct } from '../ChannelConnector';
import type { OrderSnapshot } from '../ChannelOrderPreview';

/**
 * Keep one product per store ID from eligible orders, preferring prices in the base currency.
 */
export function eligibleProducts(
  orders: OrderSnapshot[],
  products: ChannelProduct[],
  baseCurrency: string,
) {
  const currencies = new Map<string, string>();
  for (const order of orders) currencies.set(order.orderId, order.currency);
  const unique = new Map<string, ChannelProduct>();
  for (const product of products) {
    const currency = currencies.get(product.orderId);
    if (
      !currency ||
      !product.name ||
      product.name.length > 255 ||
      product.sku.length > 255 ||
      // Never truncate or rewrite a product identity to fit a three-byte UTF-8 item column.
      /[\u{10000}-\u{10ffff}]/u.test(product.name + product.sku)
    )
      continue;
    // Never treat a foreign order price as a local amount.
    if (!unique.has(product.productId) || currency === baseCurrency)
      unique.set(
        product.productId,
        currency === baseCurrency
          ? product
          : { ...product, sellPrice: undefined },
      );
  }
  return [...unique.values()];
}
