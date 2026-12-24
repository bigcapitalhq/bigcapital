import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelsService } from '@/modules/SalesChannels/SalesChannels.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceScanLimit } from './WooCommerce.client';
import { WooCommerceConnector } from './WooCommerceConnector';
import type { WooCommerceSyncChange } from './WooCommerceSyncQueue.service';

const daySeconds = 24 * 60 * 60;
const overlapSeconds = 60;
const maxWindowsPerJob = 8;

@Injectable()
export class WooCommerceSyncService {
  /** Reads from WooCommerce in the worker's isolated workspace without a posting identity. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly woo: WooCommerceConnector,
    private readonly channels: SalesChannelsService,
  ) {}

  /** Refreshes one notified order or advances a bounded sequence of order and refund scans. */
  async sync(change?: WooCommerceSyncChange): Promise<void> {
    const db = this.tenantDb();
    // Tenant migrations can roll out independently of the API and the workers.
    const migrated = await db('information_schema.columns')
      .whereRaw('TABLE_SCHEMA = DATABASE()')
      .where({ tableName: 'SALES_CHANNELS', columnName: 'SYNC_CURSOR' })
      .first('columnName');
    if (!migrated) return;

    const until = Math.floor(Date.now() / 1000);
    for (let index = 0; index < maxWindowsPerJob; index++) {
      const store = await SalesChannel.query(db).findOne({
        provider: 'woocommerce',
        status: 'connected',
      });
      if (!store?.credentials) return;
      if (change) {
        if (!store.webhookRoute) return;
        const order = await this.woo.changedOrder(store, change.orderId);
        await this.channels.savePreview(store, [order], this.woo, {
          marker: change.marker,
        });
        return;
      }

      const cursor = store.syncCursor ?? until - daySeconds;
      if (cursor >= until) return;
      if (store.syncCursor == null) {
        // Fix the first starting point even if the store is unreachable for several days.
        const initialized = await SalesChannel.query(db)
          .where({ id: store.id, version: store.version, status: 'connected' })
          .whereNull('syncCursor')
          .patch({ syncCursor: cursor });
        if (!initialized) return;
      }
      const overlap =
        index === 0 && store.syncCursor != null ? overlapSeconds : 0;
      const { orders, end } = await this.readWindow(
        store,
        cursor,
        until,
        overlap,
      );
      await this.channels.savePreview(store, orders, this.woo, {
        cursor: end,
        marker: end === until ? store.pendingWebhook : undefined,
      });
      if (end === until) return;
    }
  }

  /** Shrinks oversized windows without skipping an order or advancing past a failed refund read. */
  private async readWindow(
    store: SalesChannel,
    cursor: number,
    until: number,
    overlap: number,
  ) {
    let start = cursor - overlap;
    let end = Math.min(until, cursor + daySeconds);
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
