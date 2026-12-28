import { BadRequestException, Injectable } from '@nestjs/common';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { checkVersion } from '../utils/ChannelSettings.utils';
import { GetActiveChannelStoreService } from '../queries/GetActiveChannelStore.service';
import type { ChannelMappingsDto } from '../SalesChannel.dto';
import { UpdateChannelVersionService } from './UpdateChannelVersion.service';

@Injectable()
export class SaveChannelMappingsService {
  /**
   * Validates accounting targets before updating the active store.
   */
  constructor(
    private readonly stores: GetActiveChannelStoreService,
    private readonly mappings: ChannelMappingsService,
    private readonly versions: UpdateChannelVersionService,
  ) {}

  /**
   * Accepts only existing, compatible accounting targets in this tenant.
   */
  async saveMappings(body: ChannelMappingsDto, connector: ChannelConnector) {
    const { provider } = connector;
    const store = await this.stores.activeStore(provider, body.channelId);
    checkVersion(store, body.version);
    const { mappingIssues } = await this.mappings.resolve(
      body,
      connector.rules,
    );
    if (mappingIssues.length)
      throw new BadRequestException(mappingIssues.join(' '));
    await this.versions.updateVersion(store, {
      mappings: JSON.stringify({ ...body, channelId: undefined }),
    });
    if (store.autoPostBy) await connector.requestAutoPost?.(store.id);
    return store.id;
  }
}
