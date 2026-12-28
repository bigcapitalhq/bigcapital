import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { SalesChannel } from '../models/SalesChannel';
import type { SalesChannelConnectionsDto } from '../SalesChannel.dto';

@Injectable()
export class GetChannelConnectionsService {
  /**
   * Reads connections from the active workspace.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
  ) {}

  /**
   * Lists public connection details without loading secrets, mappings or the register.
   */
  async connections(
    connector: ChannelConnector,
  ): Promise<SalesChannelConnectionsDto> {
    const stores = await this.salesChannelModel()
      .query()
      .select('id', 'name', 'storeUrl', 'status', 'version', 'lastSyncAt')
      .where({ provider: connector.provider })
      .orderBy('id');

    return {
      ...connector.settings(),
      connections: stores.map(
        /**
         * Keep the response independent of the model's credential envelope.
         */
        ({ id, name, storeUrl, status, version, lastSyncAt }) => ({
          id,
          name,
          storeUrl,
          status,
          version,
          lastSyncAt: lastSyncAt?.toISOString(),
        }),
      ),
    };
  }
}
