import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import * as moment from 'moment-timezone';
import { DatabaseColumn } from '@/models/DatabaseColumn';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import {
  runChannelSync,
  type ChannelSyncResult,
} from '@/modules/SalesChannels/ChannelSync';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import { isMissingChannelSchema } from '@/modules/SalesChannels/utils/isMissingChannelSchema';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import type {
  ChannelSyncChange,
  ChannelSyncQueue,
} from '../queues/ChannelSyncQueue.service';
import { ChannelScanLimit } from './ChannelScanLimit';

const daySeconds = 24 * 60 * 60;
const historyWindowSeconds = 31 * daySeconds;
const overlapSeconds = 60;
const maxWindowsPerJob = 8;

@Injectable()
export class ChannelSyncService {
  /**
   * Shares the current workspace's register between manual and worker reads.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,

    @Inject(DatabaseColumn.name)
    private readonly databaseColumnModel: TenantModelProxy<
      typeof DatabaseColumn
    >,

    private readonly channels: SalesChannelsApplication,
    private readonly tenancy: TenancyContext,
  ) {}

  /**
   * Converts the inclusive organization date to the UTC second used by the sync cursor.
   */
  private async startSecond(store: SalesChannel) {
    if (!store.transactionStartDate) return;
    const { timezone } = await this.tenancy.getTenantMetadata();
    const start = moment.tz(
      store.transactionStartDate,
      'YYYY-MM-DD',
      true,
      timezone || 'UTC',
    );
    if (!start.isValid())
      throw new ConflictException('Check the transaction start date.');
    return start.unix();
  }

  /**
   * Gives each active connection an independent retry budget and cursor.
   */
  async dispatch(
    connector: ChannelConnector,
    queue: Pick<ChannelSyncQueue, 'enqueueStore'>,
  ): Promise<void> {
    const organizationId = this.tenancy.getOrganizationId();
    const stores = await this.salesChannelModel()
      .query()
      .select('id')
      .where({ provider: connector.provider, status: 'connected' })
      .whereNotNull('credentials')
      .catch(
        /**
         * A new workspace might still be waiting for the connector migration.
         */
        (error: unknown) => {
          if (isMissingChannelSchema(error)) return [];
          throw error;
        },
      );
    await Promise.all(
      stores.map(
        /**
         * A slow store must not delay scheduling another.
         */
        (store) => queue.enqueueStore(organizationId, store.id),
      ),
    );
  }

  /**
   * Refreshes the saved period immediately and hands oversized imports to the worker.
   */
  async syncNow(
    connector: ChannelConnector,
    channelId?: number,
  ): Promise<number> {
    const store = await this.channels.activeStore(
      connector.provider,
      channelId,
    );
    assertChannelProvider(store, connector.provider);

    // Include changes from the current second even on two consecutive clicks.
    const until = Math.floor(Date.now() / 1000) + 1;
    const start =
      (await this.startSecond(store)) ??
      Math.min(store.syncCursor ?? until, until - daySeconds);
    if (start >= until) return store.id;
    // A quiet store can return its entire history in a single scan.
    const more = await runChannelSync(
      connector.analytics,
      { source: 'manual', syncType: 'orders' },
      /** Defer the completion event to the worker when history requires more windows. */
      async () =>
        (await this.scanAndSave(connector, store, start, until, 0, until))
          ? 'more'
          : 'completed',
    );
    if (more) await connector.requestSync(store.id);
    return store.id;
  }

  /**
   * Distinguishes completed scans from inactive stores and continuations of a larger sync.
   */
  async sync(
    connector: ChannelConnector,
    channelId: number,
    change?: ChannelSyncChange,
  ): Promise<ChannelSyncResult> {
    if (change && !connector.capabilities.webhooks) return 'skipped';

    // Tenant migrations can roll out independently of the API and the workers.
    const migrated = await this.databaseColumnModel().findColumn(
      this.salesChannelModel(),
      'syncCursor',
    );
    if (!migrated) return 'skipped';

    const until = Math.floor(Date.now() / 1000);
    for (let index = 0; index < maxWindowsPerJob; index++) {
      const store = await this.salesChannelModel().query().findOne({
        id: channelId,
        provider: connector.provider,
        status: 'connected',
      });
      if (!store?.credentials) return 'skipped';
      assertChannelProvider(store, connector.provider);
      if (change) {
        if (!store.webhookRoute) return 'skipped';
        const order = await connector.orders.changedOrder(
          store,
          change.orderId,
        );
        await this.channels.savePreview(store, [order], connector, {
          marker: change.marker,
          orderId: change.orderId,
        });
        return 'completed';
      }

      // Stock recovery and order polling have independent progress and retry budgets.
      if (
        index === 0 &&
        connector.capabilities.stockSync &&
        store.stockSyncVersion != null
      )
        await connector.requestStockSync?.(store.id);

      const start = await this.startSecond(store);
      const cursor = Math.max(
        start ?? 0,
        store.syncCursor ?? start ?? until - daySeconds,
      );
      if (cursor >= until) {
        // Recover missed posting checks even when the order cursor is already current.
        if (store.autoPostBy && connector.capabilities.automaticPosting)
          await connector.requestAutoPost?.(store.id);
        return 'skipped';
      }
      if (store.syncCursor == null && start == null) {
        // Fix the first starting point even if the store is unreachable for several days.
        const initialized = await this.salesChannelModel()
          .query()
          .where({
            id: store.id,
            provider: connector.provider,
            version: store.version,
            status: 'connected',
          })
          .whereNull('syncCursor')
          .patch({ syncCursor: cursor });
        if (!initialized) return 'skipped';
      }
      const overlap =
        index === 0 && store.syncCursor != null
          ? Math.min(overlapSeconds, cursor - (start ?? 0))
          : 0;
      if (!(await this.scanAndSave(connector, store, cursor, until, overlap)))
        return 'completed';
    }
    return 'more';
  }

  /**
   * Advances the cursor only after both streams and any linked refund parents are saved.
   */
  private async scanAndSave(
    connector: ChannelConnector,
    store: SalesChannel,
    cursor: number,
    until: number,
    overlap: number,
    windowEnd = Math.min(until, cursor + historyWindowSeconds),
  ) {
    const { orders, end } = await this.readWindow(
      connector,
      store,
      cursor,
      windowEnd,
      overlap,
    );
    await this.channels.savePreview(store, orders, connector, {
      cursor: end,
      marker: end === until ? store.pendingWebhook : undefined,
    });
    return end < until;
  }

  /**
   * Shrinks oversized windows without skipping an order or advancing past a failed refund read.
   */
  private async readWindow(
    connector: ChannelConnector,
    store: SalesChannel,
    cursor: number,
    end: number,
    overlap: number,
  ) {
    let start = cursor - overlap;
    for (;;) {
      try {
        const orders = await connector.orders.scanWindow(store, {
          from: new Date(start * 1000),
          to: new Date(end * 1000),
        });
        return { orders, end };
      } catch (error) {
        if (!(error instanceof ChannelScanLimit)) throw error;
        if (start < cursor) start = cursor;
        else if (end - cursor > 1)
          end = cursor + Math.floor((end - cursor) / 2);
        else throw error;
      }
    }
  }
}
