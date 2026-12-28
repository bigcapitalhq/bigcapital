import { BadGatewayException, Injectable } from '@nestjs/common';
import type { ChannelOrderSource } from '@/modules/SalesChannels/ChannelConnector';
import { previewWindow } from '@/modules/SalesChannels/ChannelOrderPreview';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { ChannelPreviewDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  WooCommerceClient,
  WooCommerceScanLimit,
} from '../client/WooCommerce.client';
import { WooCommerceCredentialsService } from '../services/WooCommerceCredentials.service';
import type {
  WooCommerceCredentials,
  WooOrder,
  WooRefund,
} from '../types/WooCommerce.types';
import { snapshotOrder } from './WooOrderPreview';
import { wooCommerceProvider } from '../WooCommerceRules';

@Injectable()
export class WooCommerceOrderSource implements ChannelOrderSource {
  /**
   * Reads WooCommerce orders and refunds with the current workspace's credentials and timezone.
   */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
  ) {}

  /**
   * Keeps the user's manual accounting window distinct from automatic change detection.
   */
  scan(store: SalesChannel, body: ChannelPreviewDto) {
    return this.scanWindow(store, previewWindow(body), true);
  }

  /**
   * Combines newly discovered refunds with older details needed to reconcile each order.
   */
  private async refundsForOrders(
    store: SalesChannel,
    keys: WooCommerceCredentials,
    orders: WooOrder[],
    scanned: WooRefund[],
  ) {
    const parents = new Map<number, number>();
    const byOrder = new Map<number, WooRefund[]>();
    for (const order of orders) {
      byOrder.set(order.id, []);
      for (const summary of order.refunds) parents.set(summary.id, order.id);
    }

    /**
     * Refuse to attach a refund from another order to the current sale.
     */
    function add(refund: WooRefund) {
      const parent = parents.get(refund.id);
      if (
        !byOrder.has(refund.parent_id) ||
        (parent && parent !== refund.parent_id)
      )
        throw new BadGatewayException(
          'WooCommerce returned a refund for a different order.',
        );
      byOrder.get(refund.parent_id).push(refund);
      parents.delete(refund.id);
    }

    for (const refund of scanned) add(refund);
    if (parents.size) {
      const earlier = await this.client.refundsById(store.storeUrl, keys, [
        ...parents.keys(),
      ]);
      for (const refund of earlier) add(refund);
    }
    return byOrder;
  }

  /**
   * Re-read a notification's order or revalidate the sale and refund evidence before taking accounting locks.
   */
  async changedOrder(store: SalesChannel, orderId: string) {
    assertChannelProvider(store, wooCommerceProvider.id);
    const keys = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    const { timezone } = await this.tenancy.getTenantMetadata();
    const order = await this.client.order(
      store.storeUrl,
      keys,
      orderId,
      !!store.customerTrackingEnabled,
    );
    const refunds = await this.refundsForOrders(store, keys, [order], []);
    return snapshotOrder(order, refunds.get(order.id), timezone || 'UTC');
  }

  /**
   * Scans both WooCommerce streams and fetches parents of refunds on older orders.
   */
  async scanWindow(
    store: SalesChannel,
    window: ReturnType<typeof previewWindow>,
    manual = false,
  ) {
    assertChannelProvider(store, wooCommerceProvider.id);
    const { from, to } = window;
    const { timezone } = await this.tenancy.getTenantMetadata();
    const keys = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    const [orders, refunds] = await Promise.all([
      this.client.orders(
        store.storeUrl,
        keys,
        from,
        to,
        !!store.customerTrackingEnabled,
      ),
      this.client.refunds(store.storeUrl, keys, from, to),
    ]);
    const missing = new Set<number>();
    for (const refund of refunds) missing.add(refund.parent_id);
    for (const order of orders) missing.delete(order.id);
    if (missing.size > 20)
      throw new WooCommerceScanLimit(
        'Too many earlier orders have refunds. Select a shorter date range.',
      );
    for (const id of missing)
      orders.push(
        await this.client.order(
          store.storeUrl,
          keys,
          String(id),
          !!store.customerTrackingEnabled,
        ),
      );
    const byOrder = await this.refundsForOrders(store, keys, orders, refunds);
    return orders.map(
      /**
       * Preserve refund evidence even if the parent order reports an older state.
       */
      (order) =>
        snapshotOrder(
          order,
          byOrder.get(order.id),
          timezone || 'UTC',
          manual ? window : undefined,
        ),
    );
  }
}
