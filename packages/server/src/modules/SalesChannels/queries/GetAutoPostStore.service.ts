import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { SalesChannel } from '../models/SalesChannel';

@Injectable()
export class GetAutoPostStoreService {
  /**
   * Reads the current store settings for each background job.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
  ) {}

  /**
   * Ignore queued work for removed, paused, unmapped or opted-out stores.
   */
  async autoPostStore(channelId: number, connector: ChannelConnector) {
    if (!connector.capabilities.automaticPosting) return;
    const store = await this.salesChannelModel().query().findOne({
      id: channelId,
      provider: connector.provider,
      status: 'connected',
    });
    if (
      store?.autoPostBy &&
      store.credentials &&
      store.previewId &&
      store.mappings
    )
      return store;
  }
}
