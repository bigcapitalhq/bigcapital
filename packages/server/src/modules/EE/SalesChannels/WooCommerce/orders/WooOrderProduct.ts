import { unescape } from 'lodash';
import { bignumber } from 'mathjs';
import * as sanitizeHtml from 'sanitize-html';
import type { ChannelProduct } from '@/modules/SalesChannels/ChannelConnector';
import type { WooOrder, WooProduct } from '../types/WooCommerce.types';

type ProductLine = WooOrder['line_items'][number];

/**
 * Convert the WooCommerce description to plain text that fits a native item.
 */
function salesDescription(product?: WooProduct) {
  const html = product?.short_description.trim() || product?.description.trim();
  if (!html) return;
  const text = sanitizeHtml(html.replace(/<br\s*\/?\s*>|<\/p>/gi, '\n'), {
    allowedTags: [],
    allowedAttributes: {},
  });
  // Tenant item descriptions use MariaDB's three-byte UTF-8 character set.
  return (
    unescape(text)
      .replace(/[\u{10000}-\u{10ffff}]/gu, '')
      .trim()
      .slice(0, 16000) || undefined
  );
}

/**
 * Use the catalog price or the pre-coupon, tax-exclusive unit price in the order.
 */
function salesPrice(line: ProductLine, product?: WooProduct) {
  const price = product?.price
    ? bignumber(product.price)
    : line.quantity > 0
      ? bignumber(line.subtotal).div(line.quantity)
      : undefined;
  const rounded = price?.toDecimalPlaces(3);
  if (rounded?.gte(0) && rounded.lt(1e10)) return rounded.toNumber();
}

/**
 * Preserve the purchased variation instead of borrowing details from its parent product.
 */
export function orderProduct(
  orderId: string,
  line: ProductLine,
  catalog?: WooProduct,
): ChannelProduct {
  const id = line.variation_id || line.product_id;
  const parentId = line.variation_id ? line.product_id : 0;
  const product =
    catalog?.id === id && catalog.parent_id === parentId ? catalog : undefined;
  return {
    orderId,
    productId: String(id),
    name: product?.name.trim() || line.name.trim(),
    sku: (product?.sku ?? line.sku ?? '').trim(),
    sellPrice: salesPrice(line, product),
    sellDescription: salesDescription(product),
  };
}
