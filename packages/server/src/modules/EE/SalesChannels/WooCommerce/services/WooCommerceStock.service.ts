import { Injectable } from '@nestjs/common';
import type {
  ChannelStockProvider,
  ChannelStockPublisher,
} from '@/modules/SalesChannels/ChannelStockProvider';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { WooCommerceClient } from '../client/WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';

@Injectable()
export class WooCommerceStockService implements ChannelStockProvider {
  /** Resolve the store's credentials in the worker's tenant context. */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly client: WooCommerceClient,
  ) {}

  /** Open credentials once per batch and leave product and variation matching to WooCommerce. */
  createPublisher(store: SalesChannel): ChannelStockPublisher {
    const credentials = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    /** Recheck local ownership and consent after resolving the remote stock owner. */
    return ({ sku, name, quantity }, canWrite) =>
      this.client.syncStock(
        store.storeUrl,
        credentials,
        { sku, name },
        quantity,
        canWrite,
      );
  }
}
