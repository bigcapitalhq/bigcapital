import { BadGatewayException } from '@nestjs/common';
import { z } from 'zod';
import { Currencies } from '@/utils/currencies';
import type { requestWooCommerce } from '../client/WooCommerce.transport';

// WooCommerce applies one precision to a whole page, even when currencies differ.
export const sourceDecimals = Math.max(
  ...Object.values(Currencies).map(
    /**
     * Include every currency Bigcapital can display in a single scan.
     */
    (currency) => currency.decimal_digits,
  ),
);

export const stockRecord = z.object({
  id: z.number().int().positive().safe(),
  sku: z.string(),
  manage_stock: z.boolean().or(z.literal('parent')),
  stock_quantity: z.number().finite().nullable(),
});
export const stockProduct = stockRecord.extend({
  type: z.string(),
  parent_id: z.number().int().nonnegative().safe(),
});

type StoreResponse = Awaited<ReturnType<typeof requestWooCommerce>>;

/**
 * Restricts stock writes to simple products and variations with their own managed stock.
 */
export function stockResource(product: z.infer<typeof stockProduct>) {
  const { id, type, parent_id: parentId } = product;
  if (product.manage_stock !== true) return;
  if (type === 'simple' && parentId === 0) return `products/${id}` as const;
  if (type === 'variation' && parentId > 0 && parentId !== id)
    return `products/${parentId}/variations/${id}` as const;
}

/**
 * Requires the advertised page count and actual page size to describe the same collection.
 */
export function countRecords(
  response: StoreResponse,
  page: number,
  size: number,
): number {
  const total = Number(response.total);
  const pages = Number(response.pages);
  const expectedPages = Math.ceil(total / size);
  if (
    !/^\d+$/.test(response.total) ||
    !/^\d+$/.test(response.pages) ||
    !Number.isSafeInteger(total) ||
    (pages !== expectedPages && !(total === 0 && pages === 1)) ||
    !Array.isArray(response.data) ||
    response.data.length !== Math.min(size, total - (page - 1) * size)
  ) {
    throw new BadGatewayException(
      'WooCommerce returned incomplete pagination. Check the WordPress REST response headers and retry.',
    );
  }
  return total;
}

/**
 * Rejects unexpected payloads without exposing customer data or validation errors.
 */
export function parseRecord<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  value: unknown,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new BadGatewayException(
      'WooCommerce returned an invalid order or refund.',
    );
  }
  return parsed.data;
}

/**
 * Reads the UTC timestamps WooCommerce returns without an explicit zone.
 */
export function gmtDate(value: string): number {
  const timestamp = Date.parse(value.endsWith('Z') ? value : value + 'Z');
  if (!Number.isFinite(timestamp)) {
    throw new BadGatewayException(
      'WooCommerce returned an invalid GMT timestamp.',
    );
  }
  return timestamp;
}
