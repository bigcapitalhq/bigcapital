import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import { DatabaseColumn } from '@/models/DatabaseColumn';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { SalesChannelRefund } from '../models/SalesChannelRefund';
import type { SalesChannelDto } from '../SalesChannel.dto';
import { GetChannelStoreService } from './GetChannelStore.service';
import { SalesChannelTransformer } from './SalesChannel.transformer';

@Injectable()
export class GetSalesChannelService {
  /**
   * Combines the selected store and its current accounting settings for review.
   */
  constructor(
    @Inject(DatabaseColumn.name)
    private readonly columns: TenantModelProxy<typeof DatabaseColumn>,
    private readonly stores: GetChannelStoreService,
    private readonly mappings: ChannelMappingsService,
  ) {}

  /**
   * Returns the connection and saved mappings without loading or reviewing orders.
   */
  async getChannel(
    ability: Ability,
    connector: ChannelConnector,
    channelId?: number | null,
  ): Promise<SalesChannelDto> {
    // A cancelled new-store approval has no register, even if other stores exist.
    const store =
      channelId === null
        ? undefined
        : await this.stores.store(connector.provider, channelId);
    const [{ currency }, refundsAvailable] = await Promise.all([
      this.mappings.organizationSettings(),
      // Keep refunds disabled for workspaces awaiting the refund migration.
      this.columns().findColumn(SalesChannelRefund, 'refundId'),
    ]);
    return new SalesChannelTransformer().transform({
      store,
      connector,
      ability,
      currency,
      refundsAvailable: !!refundsAvailable,
    });
  }
}
