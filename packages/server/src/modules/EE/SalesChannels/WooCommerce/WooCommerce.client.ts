import {
  BadGatewayException,
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { z } from 'zod';
import { readWooCommerce, requestWooCommerce } from './WooCommerce.transport';
import {
  WooCommerceCredentials,
  WooCommerceWebhooks,
  WooOrder,
  WooProduct,
  WooRefund,
  wooCustomerOrderSchema,
  wooOrderSchema,
  wooProductSchema,
  wooRefundSchema,
} from './WooCommerce.types';

const PAGE_SIZE = 50;
const SCAN_LIMIT = 500;
/** Allows automatic scans to narrow a busy window without masking transport or validation failures. */
export class WooCommerceScanLimit extends BadRequestException {}
const refundFields = Object.keys(wooRefundSchema.shape).join(',');
const catalogFields = Object.keys(wooProductSchema.shape).join(',');
const webhookIdentity = z.object({
  id: z.number().int().positive().safe(),
  delivery_url: z.string(),
});
const webhookSubscription = webhookIdentity.extend({
  topic: z.string(),
  status: z.string(),
});
const stockRecord = z.object({
  id: z.number().int().positive().safe(),
  sku: z.string(),
  manage_stock: z.boolean().or(z.literal('parent')),
  stock_quantity: z.number().finite().nullable(),
});
const stockProduct = stockRecord.extend({
  type: z.string(),
  parent_id: z.number().int().nonnegative().safe(),
});
const namedProduct = stockProduct.extend({ name: z.string() });
const stockFields = Object.keys(stockRecord.shape).join(',');
const productFields = Object.keys(stockProduct.shape).join(',');

export interface WooStockTarget {
  sku: string;
  matchedBy: 'sku' | 'name';
}

type StockItem = { sku: string; name: string };
type StockMatch = {
  product: z.infer<typeof stockProduct>;
  matchedBy: WooStockTarget['matchedBy'];
};

type StoreResponse = Awaited<ReturnType<typeof readWooCommerce>>;

/**
 * Restricts stock writes to simple products and variations with their own managed stock.
 */
function stockResource(product: z.infer<typeof stockProduct>) {
  const { id, type, parent_id: parentId } = product;
  if (product.manage_stock !== true) return;
  if (type === 'simple' && parentId === 0) return `products/${id}` as const;
  if (type === 'variation' && parentId > 0 && parentId !== id)
    return `products/${parentId}/variations/${id}` as const;
}

/**
 * Requires the advertised page count and actual page size to describe the same collection.
 */
function countRecords(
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
function parseRecord<T>(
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
function gmtDate(value: string): number {
  const timestamp = Date.parse(value.endsWith('Z') ? value : value + 'Z');
  if (!Number.isFinite(timestamp)) {
    throw new BadGatewayException(
      'WooCommerce returned an invalid GMT timestamp.',
    );
  }
  return timestamp;
}

@Injectable()
export class WooCommerceClient {
  /**
   * Checks read access and pagination on both collections without downloading order details.
   */
  async probe(
    storeUrl: string,
    credentials: WooCommerceCredentials,
  ): Promise<void> {
    for (const resource of ['orders', 'refunds']) {
      const response = await readWooCommerce(storeUrl, credentials, resource, {
        per_page: 1,
        _fields: 'id',
      });
      countRecords(response, 1, 1);
    }
  }

  /**
   * Fetches only ordered products, leaving unavailable catalog entries out of the result.
   */
  async productsById(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    ids: number[],
  ): Promise<Map<number, WooProduct>> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length > SCAN_LIMIT)
      throw new WooCommerceScanLimit(
        'These orders have too many products. Select a shorter date range.',
      );
    for (const id of uniqueIds)
      if (!Number.isSafeInteger(id) || id <= 0)
        throw new BadRequestException('Invalid WooCommerce product ID.');

    const products = new Map<number, WooProduct>();
    for (let offset = 0; offset < uniqueIds.length; offset += PAGE_SIZE) {
      const batch = new Set(uniqueIds.slice(offset, offset + PAGE_SIZE));
      const response = await requestWooCommerce(storeUrl, credentials, {
        method: 'GET',
        resource: 'products',
        params: {
          include: [...batch].join(','),
          context: 'edit',
          per_page: PAGE_SIZE,
          _fields: catalogFields,
        },
      });
      if (countRecords(response, 1, PAGE_SIZE) > batch.size)
        throw new BadGatewayException('WooCommerce returned extra products.');
      for (const value of response.data as unknown[]) {
        const product = wooProductSchema.safeParse(value);
        if (!product.success || !batch.delete(product.data.id))
          throw new BadGatewayException(
            'WooCommerce returned an invalid or unexpected product.',
          );
        products.set(product.data.id, product.data);
      }
    }
    return products;
  }

  /**
   * Requires one exact full name across the entire bounded WooCommerce search, including variations.
   */
  private async productByName(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    name: string,
  ) {
    const expectedName = name.toLowerCase();
    let match: z.infer<typeof namedProduct> | undefined;
    let expectedTotal: number | undefined;
    let lastId = 0;
    for (let page = 1; page <= Math.ceil(SCAN_LIMIT / PAGE_SIZE); page++) {
      const response = await requestWooCommerce(storeUrl, credentials, {
        method: 'GET',
        resource: 'products',
        params: {
          search: name,
          search_fields: 'name',
          context: 'edit',
          orderby: 'id',
          order: 'asc',
          per_page: PAGE_SIZE,
          page,
          _fields: productFields + ',name',
        },
      });
      const total = countRecords(response, page, PAGE_SIZE);
      if (total > SCAN_LIMIT) return;
      if (expectedTotal !== undefined && total !== expectedTotal)
        throw new BadGatewayException(
          'WooCommerce product search changed during the scan.',
        );
      expectedTotal = total;
      for (const value of response.data as unknown[]) {
        const row = namedProduct.safeParse(value);
        if (!row.success || row.data.id <= lastId)
          throw new BadGatewayException(
            'WooCommerce returned invalid or overlapping product results.',
          );
        lastId = row.data.id;
        if (row.data.name.trim().toLowerCase() !== expectedName) continue;
        if (match) return;
        match = row.data;
      }
      if (page * PAGE_SIZE >= total) return match;
    }
  }

  /**
   * Falls back to a name only if the SKU is absent or the exact SKU lookup returned no results.
   */
  private async stockMatch(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    { sku, name }: StockItem,
  ): Promise<StockMatch | undefined> {
    if (sku?.trim()) {
      // WooCommerce includes variations in its SKU filter, but PHP treats a lone "0" as an empty filter.
      const response = await requestWooCommerce(storeUrl, credentials, {
        method: 'GET',
        resource: 'products',
        params: {
          sku: sku === '0' ? '0,0' : sku,
          context: 'edit',
          per_page: 2,
          _fields: productFields,
        },
      });
      const total = countRecords(response, 1, 2);
      if (total > 1) return;
      if (total === 1) {
        const match = stockProduct.safeParse((response.data as unknown[])[0]);
        if (!match.success)
          throw new BadGatewayException(
            'WooCommerce returned an invalid product.',
          );
        if (match.data.sku !== sku) return;
        return { product: match.data, matchedBy: 'sku' };
      }
    }
    if (!name?.trim()) return;
    const product = await this.productByName(
      storeUrl,
      credentials,
      name.trim(),
    );
    if (!product || (sku?.trim() && product.sku.trim() && sku !== product.sku))
      return;
    return { product, matchedBy: 'name' };
  }

  /**
   * Publishes a current quantity to a unique independently managed SKU or name match.
   */
  async syncStock(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    item: StockItem,
    quantity: number,
    canWrite?: (target: WooStockTarget) => Promise<boolean | 'unmatched'>,
  ): Promise<WooStockTarget['matchedBy'] | 'unmatched' | 'stale'> {
    if (!Number.isSafeInteger(quantity) || quantity < 0)
      throw new BadRequestException('Invalid WooCommerce stock quantity.');
    const match = await this.stockMatch(storeUrl, credentials, item);
    if (!match) return 'unmatched';
    const { product, matchedBy } = match;
    const resource = stockResource(product);
    if (!resource) return 'unmatched';
    // Check local name and SKU conflicts before accepting even an unchanged name match.
    if (
      canWrite &&
      (matchedBy === 'name' || product.stock_quantity !== quantity)
    ) {
      const allowed = await canWrite({ sku: product.sku, matchedBy });
      if (allowed === 'unmatched') return 'unmatched';
      if (!allowed) return 'stale';
    }
    if (product.stock_quantity === quantity) return matchedBy;

    const result = await requestWooCommerce(storeUrl, credentials, {
      method: 'PUT',
      resource,
      params: { _fields: stockFields },
      data: { stock_quantity: quantity },
    });
    const saved = stockRecord.safeParse(result.data);
    // The variation endpoint can return a parent's SKU when the variation has no SKU of its own.
    const inheritsSku =
      matchedBy === 'name' &&
      product.type === 'variation' &&
      product.sku === '';
    if (
      !saved.success ||
      saved.data.id !== product.id ||
      (!inheritsSku && saved.data.sku !== product.sku) ||
      saved.data.manage_stock !== true ||
      saved.data.stock_quantity !== quantity
    )
      throw new BadGatewayException(
        'WooCommerce did not confirm the requested stock quantity.',
      );
    return matchedBy;
  }

  /**
   * Creates an active order subscription and checks the destination returned by WooCommerce.
   */
  async createWebhook(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    topic: keyof WooCommerceWebhooks['ids'],
    deliveryUrl: string,
    secret: string,
  ): Promise<number> {
    const response = await requestWooCommerce(storeUrl, credentials, {
      method: 'POST',
      resource: 'webhooks',
      data: {
        name:
          topic === 'order.created'
            ? 'Bigcapital - Order created'
            : 'Bigcapital - Order updated',
        topic,
        status: 'active',
        delivery_url: deliveryUrl,
        secret,
      },
    });
    const webhook = webhookSubscription.safeParse(response.data);
    if (webhook.success && webhook.data.delivery_url === deliveryUrl) {
      if (webhook.data.topic === topic && webhook.data.status === 'active')
        return webhook.data.id;
      // The caller cannot roll back a subscription whose ID we never returned.
      await this.deleteWebhook(
        storeUrl,
        credentials,
        webhook.data.id,
        deliveryUrl,
      );
    }
    throw new BadGatewayException(
      'WooCommerce did not confirm the requested order webhook.',
    );
  }

  /**
   * Removes only the saved subscription that still targets this connection's delivery URL.
   */
  async deleteWebhook(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    id: number,
    deliveryUrl: string,
  ): Promise<void> {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw new BadRequestException('Invalid WooCommerce webhook ID.');
    const resource = `webhooks/${id}` as const;
    const response = await requestWooCommerce(storeUrl, credentials, {
      method: 'GET',
      resource,
      params: { _fields: 'id,delivery_url' },
    });
    if (!response) return;
    const webhook = webhookIdentity.safeParse(response.data);
    if (
      !webhook.success ||
      webhook.data.id !== id ||
      webhook.data.delivery_url !== deliveryUrl
    ) {
      throw new BadGatewayException(
        'WooCommerce could not verify ownership of the order webhook.',
      );
    }
    await requestWooCommerce(storeUrl, credentials, {
      method: 'DELETE',
      resource,
      params: { force: 'true' },
    });
  }

  /**
   * Retrieves modified orders, including older orders that were paid in this window.
   */
  orders(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    from: Date,
    to: Date,
    includeCustomer = false,
  ): Promise<WooOrder[]> {
    return this.scan<WooOrder>(
      storeUrl,
      credentials,
      'orders',
      from,
      to,
      includeCustomer ? wooCustomerOrderSchema : wooOrderSchema,
    );
  }

  /**
   * Retrieves refunds independently of the original order's date and status.
   */
  refunds(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    from: Date,
    to: Date,
  ): Promise<WooRefund[]> {
    return this.scan(
      storeUrl,
      credentials,
      'refunds',
      from,
      to,
      wooRefundSchema,
    );
  }

  /**
   * Loads older refunds referenced by orders, one bounded batch of exact IDs at a time.
   */
  async refundsById(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    ids: number[],
  ): Promise<WooRefund[]> {
    if (ids.length > SCAN_LIMIT)
      throw new WooCommerceScanLimit(
        'These orders have too many earlier refunds. Select a shorter date range.',
      );
    const results: WooRefund[] = [];
    for (let offset = 0; offset < ids.length; offset += PAGE_SIZE) {
      const batch = new Set(ids.slice(offset, offset + PAGE_SIZE));
      const response = await readWooCommerce(storeUrl, credentials, 'refunds', {
        include: [...batch].join(','),
        _fields: refundFields,
        per_page: PAGE_SIZE,
      });
      if (countRecords(response, 1, PAGE_SIZE) !== batch.size)
        throw new BadGatewayException(
          'WooCommerce returned incomplete refund details. Sync orders again.',
        );
      for (const value of response.data as unknown[]) {
        const refund = parseRecord(wooRefundSchema, value);
        if (!batch.delete(refund.id))
          throw new BadGatewayException(
            'WooCommerce returned an unexpected refund. Sync orders again.',
          );
        results.push(refund);
      }
    }
    return results;
  }

  /**
   * Re-reads the exact order before approving a preview or investigating a late refund.
   */
  async order(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    id: string,
    includeCustomer = false,
  ): Promise<WooOrder> {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw new BadRequestException('Invalid WooCommerce order ID.');
    }
    const schema = includeCustomer ? wooCustomerOrderSchema : wooOrderSchema;
    const response = await readWooCommerce(
      storeUrl,
      credentials,
      'orders/' + id,
      {
        _fields: Object.keys(schema.shape).join(','),
      },
    );
    const order = parseRecord<WooOrder>(schema, response.data);
    if (String(order.id) !== id)
      throw new BadGatewayException('WooCommerce returned a different order.');
    return order;
  }

  /**
   * Reads every page in a bounded half-open UTC window or rejects the entire scan.
   */
  private async scan<T extends WooOrder | WooRefund>(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    resource: 'orders' | 'refunds',
    from: Date,
    to: Date,
    schema: z.ZodType<T, z.ZodTypeDef, unknown> & { shape: object },
  ): Promise<T[]> {
    if (!(from < to))
      throw new BadRequestException('Invalid WooCommerce scan dates.');
    // Woo filters use second precision and exclusive bounds. Include both edge
    // seconds remotely, then enforce the exact half-open interval locally.
    const after = new Date(from.getTime() - 1000).toISOString();
    const before = new Date(to.getTime() + 1000).toISOString();
    const filters =
      resource === 'orders'
        ? {
            modified_after: after,
            modified_before: before,
            _fields: Object.keys(schema.shape).join(','),
          }
        : { after, before, _fields: refundFields };

    const records: T[] = [];
    let expected: number;
    let lastId = 0;
    for (let page = 1; page <= Math.ceil(SCAN_LIMIT / PAGE_SIZE); page++) {
      const response = await readWooCommerce(storeUrl, credentials, resource, {
        ...filters,
        dates_are_gmt: 'true',
        orderby: 'id',
        order: 'asc',
        per_page: PAGE_SIZE,
        page,
      });
      const total = countRecords(response, page, PAGE_SIZE);
      if (total > SCAN_LIMIT) {
        throw new WooCommerceScanLimit(
          'This sync exceeds ' +
            SCAN_LIMIT +
            ' ' +
            resource +
            '. Select a shorter date range.',
        );
      }
      if (expected !== undefined && expected !== total) {
        throw new BadGatewayException(
          'WooCommerce changed during the scan. Retry this date range.',
        );
      }
      expected = total;
      for (const value of response.data as unknown[]) {
        const row = parseRecord(schema, value);
        if (row.id <= lastId) {
          throw new BadGatewayException(
            'WooCommerce returned overlapping or unsorted pages. Please retry.',
          );
        }
        lastId = row.id;
        const stamp = gmtDate(
          resource === 'orders'
            ? (row as WooOrder).date_modified_gmt
            : row.date_created_gmt,
        );
        if (stamp >= from.getTime() && stamp < to.getTime()) records.push(row);
      }
      if (page * PAGE_SIZE >= total) break;
    }
    return records;
  }
}
