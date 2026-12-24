import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import * as moment from 'moment-timezone';
import { DatabaseColumn } from '@/models/DatabaseColumn';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelsService } from '@/modules/SalesChannels/SalesChannels.service';
import {
  runChannelSync,
  type ChannelSyncResult,
} from '@/modules/SalesChannels/ChannelSync';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceScanLimit } from './WooCommerce.client';
import { WooCommerceConnector } from './WooCommerceConnector';
import {
  WooCommerceSyncQueue,
  type WooCommerceSyncChange,
} from './WooCommerceSyncQueue.service';

const daySeconds = 24 * 60 * 60;
const historyWindowSeconds = 31 * daySeconds;
const overlapSeconds = 60;
const maxWindowsPerJob = 8;

@Injectable()
export class WooCommerceSyncService {
  /** Shares the current workspace's connector and register between manual and worker reads. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly woo: WooCommerceConnector,
    private readonly channels: SalesChannelsService,
    private readonly queue: WooCommerceSyncQueue,
    private readonly tenancy: TenancyContext,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** Converts the inclusive organization date to the UTC second used by WooCommerce. */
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

  /** Refreshes the saved period immediately and hands oversized imports to the worker. */
  async syncNow(): Promise<void> {
    const store = await SalesChannel.query(this.tenantDb()).findOne({
      provider: 'woocommerce',
      status: 'connected',
    });
    if (!store?.credentials)
      throw new ConflictException('Connect or resume the store first.');

    // Include changes from the current second even on two consecutive clicks.
    const until = Math.floor(Date.now() / 1000) + 1;
    const start =
      (await this.startSecond(store)) ??
      Math.min(store.syncCursor ?? until, until - daySeconds);
    if (start >= until) return;
    // A quiet store can return its entire history in a single scan.
    const more = await runChannelSync(
      this.eventEmitter,
      { provider: store.provider, source: 'manual', syncType: 'orders' },
      /** Defer the completion event to the worker when history requires more windows. */
      async () =>
        (await this.scanAndSave(store, start, until, 0, until))
          ? 'more'
          : 'completed',
    );
    if (more) await this.woo.requestSync();
  }

  /** Distinguishes completed scans from inactive stores and continuations of a larger sync. */
  async sync(change?: WooCommerceSyncChange): Promise<ChannelSyncResult> {
    const db = this.tenantDb();
    // Tenant migrations can roll out independently of the API and the workers.
    const migrated = await DatabaseColumn.findColumn(
      db,
      SalesChannel,
      'syncCursor',
    );
    if (!migrated) return 'skipped';

    const until = Math.floor(Date.now() / 1000);
    for (let index = 0; index < maxWindowsPerJob; index++) {
      const store = await SalesChannel.query(db).findOne({
        provider: 'woocommerce',
        status: 'connected',
      });
      if (!store?.credentials) return 'skipped';
      if (change) {
        if (!store.webhookRoute) return 'skipped';
        const order = await this.woo.changedOrder(store, change.orderId);
        await this.channels.savePreview(store, [order], this.woo, {
          marker: change.marker,
        });
        return 'completed';
      }

      // Stock recovery and order polling have independent progress and retry budgets.
      if (index === 0 && store.stockSyncVersion != null)
        await this.queue.enqueueStock(this.tenancy.getOrganizationId());

      const start = await this.startSecond(store);
      const cursor = Math.max(
        start ?? 0,
        store.syncCursor ?? start ?? until - daySeconds,
      );
      if (cursor >= until) return 'skipped';
      if (store.syncCursor == null && start == null) {
        // Fix the first starting point even if the store is unreachable for several days.
        const initialized = await SalesChannel.query(db)
          .where({ id: store.id, version: store.version, status: 'connected' })
          .whereNull('syncCursor')
          .patch({ syncCursor: cursor });
        if (!initialized) return 'skipped';
      }
      const overlap =
        index === 0 && store.syncCursor != null
          ? Math.min(overlapSeconds, cursor - (start ?? 0))
          : 0;
      if (!(await this.scanAndSave(store, cursor, until, overlap)))
        return 'completed';
    }
    return 'more';
  }

  /** Advances the cursor only after both streams and any linked refund parents are saved. */
  private async scanAndSave(
    store: SalesChannel,
    cursor: number,
    until: number,
    overlap: number,
    windowEnd = Math.min(until, cursor + historyWindowSeconds),
  ) {
    const { orders, end } = await this.readWindow(
      store,
      cursor,
      windowEnd,
      overlap,
    );
    await this.channels.savePreview(store, orders, this.woo, {
      cursor: end,
      marker: end === until ? store.pendingWebhook : undefined,
    });
    return end < until;
  }

  /** Shrinks oversized windows without skipping an order or advancing past a failed refund read. */
  private async readWindow(
    store: SalesChannel,
    cursor: number,
    end: number,
    overlap: number,
  ) {
    let start = cursor - overlap;
    for (;;) {
      try {
        const orders = await this.woo.scanWindow(store, {
          from: new Date(start * 1000),
          to: new Date(end * 1000),
        });
        return { orders, end };
      } catch (error) {
        if (!(error instanceof WooCommerceScanLimit)) throw error;
        if (start < cursor) start = cursor;
        else if (end - cursor > 1)
          end = cursor + Math.floor((end - cursor) / 2);
        else throw error;
      }
    }
  }
}
