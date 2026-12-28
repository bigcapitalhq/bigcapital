import { Injectable } from '@nestjs/common';
import type { ChannelConnector } from '../ChannelConnector';
import { GetActiveChannelStoreService } from '../queries/GetActiveChannelStore.service';
import type { ChannelPreviewDto } from '../SalesChannel.dto';
import { SaveChannelPreviewService } from './SaveChannelPreview.service';

@Injectable()
export class PreviewChannelOrdersService {
  /**
   * Routes manual scans through the same preview writer as background syncs.
   */
  constructor(
    private readonly stores: GetActiveChannelStoreService,
    private readonly previews: SaveChannelPreviewService,
  ) {}

  /**
   * Replaces the visible preview atomically and retains claims from every earlier run.
   */
  async preview(body: ChannelPreviewDto, connector: ChannelConnector) {
    const store = await this.stores.activeStore(
      connector.provider,
      body.channelId,
    );
    const snapshots = await connector.orders.scan(store, body);
    await this.previews.savePreview(store, snapshots, connector);
    return store.id;
  }
}
