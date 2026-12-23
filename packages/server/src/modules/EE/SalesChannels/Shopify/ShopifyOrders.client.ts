import {
  BadGatewayException,
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import * as moment from 'moment-timezone';
import type { OrderSnapshot } from '@/modules/SalesChannels/ChannelOrderPreview';
import { ShopifyApi, ShopifySession } from './ShopifyApi';
import {
  orderIndexQuery,
  orderIndexSchema,
  orderQuery,
  orderSchema,
  ShopifyOrderPage,
} from './ShopifyOrders.graphql';
import { snapshotShopifyOrder } from './ShopifyOrders.snapshot';

type Window = { from: Date; to: Date };
const orderLimit = 500;

/** Rejects partial provider data without including private payloads in errors. */
function incomplete(): never {
  throw new BadGatewayException(
    'Shopify returned incomplete or inconsistent order data. Refresh the preview.',
  );
}

/** Refuses empty continuations and repeated cursors instead of publishing a partial preview. */
function nextCursor(
  page: {
    nodes?: unknown[];
    pageInfo?: { hasNextPage?: boolean; endCursor?: string };
  },
  seen: Set<string>,
) {
  if (!page) incomplete();
  if (!page.pageInfo.hasNextPage) return null;
  const cursor = page.pageInfo.endCursor;
  if (!cursor || !page.nodes.length || seen.has(cursor)) incomplete();
  seen.add(cursor);
  return cursor;
}

/** Verifies that the complete transaction set and all order components have distinct identities. */
function checkCollections({ order }: ShopifyOrderPage) {
  if (order.transactionsCount.count !== order.transactions.length) incomplete();
  for (const rows of [
    order.lineItems.nodes,
    order.shippingLines.nodes,
    order.transactions,
    order.refunds,
  ]) {
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.id && ids.has(row.id)) incomplete();
      ids.add(row.id);
    }
  }
}

/** Includes later-modified captures and older sales with refund or edit activity in the selected period. */
function touchesWindow({ order }: ShopifyOrderPage, { from, to }: Window) {
  /** Checks the event timestamp against half-open workspace calendar boundaries. */
  function includes(date: string) {
    const time = Date.parse(date);
    return time >= from.getTime() && time < to.getTime();
  }
  if (includes(order.updatedAt) || includes(order.createdAt)) return true;
  for (const refund of order.refunds)
    if (includes(refund.processedAt)) return true;
  for (const transaction of order.transactions)
    if (transaction.processedAt && includes(transaction.processedAt))
      return true;
  return false;
}

@Injectable()
export class ShopifyOrdersClient {
  /** Uses the same authenticated Shopify transport for preview and approval. */
  constructor(private readonly api: ShopifyApi) {}

  /** Discovers candidates through scan start, then filters by actual order, collection and refund activity. */
  async scan(
    session: ShopifySession,
    window: Window,
    timezone: string,
  ): Promise<OrderSnapshot[]> {
    const { from, to } = window;
    if (
      !moment.tz.zone(timezone) ||
      !(from < to) ||
      moment.tz(to, timezone).diff(moment.tz(from, timezone), 'days', true) > 31
    )
      throw new BadRequestException(
        'Select up to 31 days for Shopify preview.',
      );

    const until = new Date();
    if (from > until) return [];
    const search = `updated_at:>='${from.toISOString()}' updated_at:<='${until.toISOString()}'`;
    const ids = new Set<string>();
    const cursors = new Set<string>();
    let after: string = null;
    let previous = from.getTime();
    do {
      const data = await this.api.query(session, orderIndexQuery, {
        search,
        after,
      });
      const result = orderIndexSchema.safeParse(data);
      if (!result.success) incomplete();
      const { orders } = result.data;
      after = nextCursor(orders, cursors);
      for (const row of orders.nodes) {
        const updated = Date.parse(row.updatedAt);
        if (updated < previous || updated > until.getTime() || ids.has(row.id))
          incomplete();
        previous = updated;
        ids.add(row.id);
      }
      if (ids.size > orderLimit || (ids.size === orderLimit && after))
        throw new BadRequestException(
          'More than 500 Shopify orders changed since the start date. Choose a later start date.',
        );
    } while (after);

    const snapshots: OrderSnapshot[] = [];
    const candidates = [...ids];
    for (let start = 0; start < candidates.length; start += 2) {
      const batch = candidates.slice(start, start + 2).map(
        /** Limit each shop to two concurrent order reads. */
        (id) => this.load(session, id),
      );
      for (const data of await Promise.all(batch))
        if (touchesWindow(data, window))
          snapshots.push(snapshotShopifyOrder(data, timezone, window));
    }
    return snapshots;
  }

  /** Rebuilds the proposal from the live order without binding its fingerprint to a scan window. */
  async read(
    session: ShopifySession,
    orderId: string,
    timezone: string,
  ): Promise<OrderSnapshot> {
    const data = await this.load(session, orderId);
    return snapshotShopifyOrder(data, timezone);
  }

  /** Retries a concurrent edit once and never combines lines from different order revisions. */
  private async load(
    session: ShopifySession,
    id: string,
  ): Promise<ShopifyOrderPage> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const items = new Set<string>();
      const shipping = new Set<string>();
      let itemsAfter: string = null;
      let shippingAfter: string = null;
      let result: ShopifyOrderPage;
      do {
        const variables = {
          id,
          itemsAfter,
          shippingAfter,
          items: !result || !!itemsAfter,
          shipping: !result || !!shippingAfter,
        };
        const data = await this.api.query(session, orderQuery, variables);
        const parsed = orderSchema.safeParse(data);
        if (!parsed.success || parsed.data.order.id !== id) incomplete();
        const { order, shop } = parsed.data;
        if (session.shopId && shop.id !== session.shopId) incomplete();
        if (result && result.order.updatedAt !== order.updatedAt) break;
        if (variables.items) itemsAfter = nextCursor(order.lineItems, items);
        if (variables.shipping)
          shippingAfter = nextCursor(order.shippingLines, shipping);
        if (!result) result = parsed.data;
        else {
          if (
            shop.id !== result.shop.id ||
            shop.currencyCode !== result.shop.currencyCode
          )
            incomplete();
          if (variables.items)
            result.order.lineItems.nodes.push(...order.lineItems.nodes);
          if (variables.shipping)
            result.order.shippingLines.nodes.push(...order.shippingLines.nodes);
        }
        if (items.size >= 10 || shipping.size >= 10)
          throw new BadGatewayException(
            'Shopify order exceeds the preview line limit.',
          );
        if (!itemsAfter && !shippingAfter) {
          checkCollections(result);
          return result;
        }
      } while (itemsAfter || shippingAfter);
    }
    incomplete();
  }
}
