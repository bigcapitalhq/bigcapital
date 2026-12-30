import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type {
  ChannelProduct,
  ChannelProductSource,
} from '@/modules/SalesChannels/ChannelConnector';
import type { OrderSnapshot } from '@/modules/SalesChannels/ChannelOrderPreview';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelProduct } from '@/modules/SalesChannels/models/SalesChannelProduct';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { WooCommerceClient } from '../client/WooCommerce.client';
import { WooCommerceCredentialsService } from '../services/WooCommerceCredentials.service';
import type { WooProduct } from '../types/WooCommerce.types';
import { wooCommerceProvider } from '../WooCommerceRules';
import { wooProductLines, type WooOrderSnapshot } from './WooOrderPreview';
import { orderProduct } from './WooOrderProduct';

/** Identifies fresh WooCommerce snapshots before accessing their transient product lines. */
function hasProductLines(order: OrderSnapshot): order is WooOrderSnapshot {
  return wooProductLines in order && Array.isArray(order[wooProductLines]);
}

@Injectable()
export class WooCommerceProductSource implements ChannelProductSource {
  private readonly logger = new Logger(WooCommerceProductSource.name);

  /**
   * Resolves linked products and reads the catalog for the current WooCommerce store.
   */
  constructor(
    @Inject(SalesChannelProduct.name)
    private readonly salesChannelProductModel: TenantModelProxy<
      typeof SalesChannelProduct
    >,
    private readonly tenancy: TenancyContext,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
  ) {}

  /**
   * Loads current catalog details once per unlinked product, retaining the order as a fallback.
   */
  async load(store: SalesChannel, orders: OrderSnapshot[]) {
    assertChannelProvider(store, wooCommerceProvider.id);
    if (!orders.every(hasProductLines))
      throw new BadGatewayException('Missing WooCommerce order line details.');
    const ids = new Set<number>();
    for (const order of orders) {
      for (const line of order[wooProductLines]) {
        if (line.product_id) ids.add(line.variation_id || line.product_id);
      }
    }
    if (!ids.size) return [];
    const linked = await this.salesChannelProductModel()
      .query()
      .select('productId')
      .where({ channelId: store.id })
      .whereIn('productId', [...ids].map(String));
    for (const link of linked) ids.delete(Number(link.productId));
    if (!ids.size) return [];

    const credentials = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    let catalog = new Map<number, WooProduct>();
    try {
      catalog = await this.client.productsById(store.storeUrl, credentials, [
        ...ids,
      ]);
    } catch (error) {
      if (
        !(
          error instanceof BadRequestException ||
          error instanceof BadGatewayException
        )
      )
        throw error;
      this.logger.warn(
        'WooCommerce catalog unavailable. Saving product details from order lines.',
      );
    }
    const products: ChannelProduct[] = [];
    for (const order of orders) {
      for (const line of order[wooProductLines]) {
        const id = line.variation_id || line.product_id;
        if (!line.product_id || !ids.has(id)) continue;
        products.push(orderProduct(order.orderId, line, catalog.get(id)));
      }
    }
    return products;
  }
}
