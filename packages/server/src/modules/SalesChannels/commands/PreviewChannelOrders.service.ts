import { Injectable } from '@nestjs/common';
import type { ChannelConnector } from '../ChannelConnector';
import { runChannelSync } from '../ChannelSync';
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
    await runChannelSync(
      connector.analytics,
      { source: 'preview', syncType: 'orders' },
      /** Count the requested period only after its register and refund updates commit. */
      async () => {
        const snapshots = await connector.orders.scan(store, body);
        await this.previews.savePreview(store, snapshots, connector);
        return 'completed';
      },
    );
    return store.id;
  }
}
