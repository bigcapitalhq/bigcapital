import { ConflictException, Injectable } from '@nestjs/common';
import type { ChannelConnector } from '../ChannelConnector';
import { checkVersion } from '../utils/ChannelSettings.utils';
import { GetChannelStoreService } from '../queries/GetChannelStore.service';
import type { ChannelStatusDto } from '../SalesChannel.dto';
import { UpdateChannelVersionService } from './UpdateChannelVersion.service';

@Injectable()
export class ChangeChannelStatusService {
  /**
   * Coordinates store lookup and versioned status changes.
   */
  constructor(
    private readonly stores: GetChannelStoreService,
    private readonly versions: UpdateChannelVersionService,
  ) {}

  /**
   * Removes credentials on disconnect while retaining the permanent duplicate checks.
   */
  async changeStatus(
    { channelId, version, status }: ChannelStatusDto,
    connector: ChannelConnector,
  ) {
    const { provider } = connector;
    const store = await this.stores.store(provider, channelId);
    checkVersion(store, version);
    if (!store?.credentials)
      throw new ConflictException('Reconnect the store with a valid key.');
    if (status === 'disconnected') {
      await connector.disconnect(store);
      return store.id;
    }
    await this.versions.updateVersion(store, { status });
    if (status === 'connected' && store.status === 'paused') {
      if (store.autoPostBy) await connector.requestAutoPost?.(store.id);
      await connector.requestSync(store.id);
    }
    return store.id;
  }
}
