import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { assertChannelPreferences } from '../ChannelCapabilities';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelCustomerService } from '../ChannelCustomer.service';
import type { OrderSnapshot } from '../ChannelOrderPreview';
import { ChannelProductService } from '../ChannelProduct.service';
import { ChannelRefundService } from '../ChannelRefund.service';
import {
  assertChannelProvider,
  checkVersion,
  savedMappings,
} from '../utils/ChannelSettings.utils';
import { SalesChannel } from '../models/SalesChannel';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { GetActiveChannelStoreService } from '../queries/GetActiveChannelStore.service';

/** Progress to commit alongside an incremental preview or webhook update. */
export interface ChannelSyncProgress {
  cursor?: number;
  marker?: string;
  orderId?: string;
}

@Injectable()
export class SaveChannelPreviewService {
  private readonly logger = new Logger(SaveChannelPreviewService.name);

  /**
   * Persists the order register and related imports in one tenant transaction.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,

    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    private readonly stores: GetActiveChannelStoreService,
    private readonly refunds: ChannelRefundService,
    private readonly products: ChannelProductService,
    private readonly customers: ChannelCustomerService,
  ) {}

  /**
   * Commits a complete manual preview or an incremental sync together with its progress.
   */
  async savePreview(
    store: SalesChannel,
    incoming: OrderSnapshot[],
    connector: ChannelConnector,
    sync?: ChannelSyncProgress,
  ) {
    assertChannelProvider(store, connector.provider);
    assertChannelPreferences(connector.capabilities, {
      productTrackingEnabled: store.productTrackingEnabled,
      customerTrackingEnabled: store.customerTrackingEnabled,
    });
    const previewId = (sync && store.previewId) || randomUUID();
    const marker = sync ? sync.marker : store.pendingWebhook;
    const products =
      store.productTrackingEnabled && incoming.length
        ? await connector.products?.load(store, incoming)
        : undefined;
    await this.salesChannelModel().transaction(
      /**
       * Serialize snapshot replacement and late refunds with approvals, disconnects and other scans.
       */
      async (trx) => {
        // Reconnecting an unmapped store also locks the workspace before updating the store.
        if (store.customerTrackingEnabled && incoming.length)
          await this.customers.lockCustomerImports(trx);
        const current = await this.stores.activeStore(
          connector.provider,
          store.id,
          trx,
        );
        checkVersion(current, store.version);
        if (
          current.id !== store.id ||
          current.previewId !== store.previewId ||
          current.syncRevision !== store.syncRevision
        )
          throw new ConflictException('A newer sync has already finished.');

        // Serialize first-time matches across stores before taking the tenant's item snapshot.
        const preferredAccounts = products?.length
          ? await this.products.lockItemSettings(trx)
          : undefined;
        const snapshots = await this.eligibleOrders(trx, current, incoming);
        // A manual rescan after opting in must include previously synced, unchanged orders.
        if (current.customerTrackingEnabled)
          await this.customers.save(trx, current, snapshots);
        if (products?.length && current.productTrackingEnabled) {
          await this.products.save(
            trx,
            current,
            snapshots,
            products,
            savedMappings(current)?.salesAccountId,
            preferredAccounts,
          );
        }
        const updates = sync
          ? await this.changedSnapshots(trx, store, snapshots)
          : snapshots;
        for (const snapshot of updates) {
          await this.salesChannelRecordModel()
            .query(trx)
            .insert({
              channelId: store.id,
              orderId: snapshot.orderId,
              previewId,
              snapshot: JSON.stringify(snapshot),
            })
            .onConflict(['channelId', 'orderId'])
            .merge(['snapshot', 'previewId']);
        }
        const refunded = snapshots.filter(
          /**
           * Revisit unchanged evidence as well so a previously blocked credit can recover.
           */
          (order) => order.refunds?.length && !order.issues.length,
        );
        if (connector.capabilities.refunds && refunded.length)
          await this.syncRefunds(trx, store, refunded, connector);
        await this.salesChannelModel()
          .query(trx)
          .where({ id: store.id })
          .patch({
            previewId,
            lastSyncAt: new Date(),
            ...(sync && { syncRevision: current.syncRevision + 1 }),
            ...(sync?.cursor !== undefined && { syncCursor: sync.cursor }),
            // Keep notifications that arrived while the store was being scanned.
            ...(marker &&
              marker === current.pendingWebhook && {
                pendingWebhook: null,
              }),
          });
      },
    );
    // Native invoice commands must be able to read newly committed items and customers.
    if (store.autoPostBy && connector.requestAutoPost) {
      const selection = sync?.orderId ? { orderId: sync.orderId } : undefined;
      await connector.requestAutoPost(store.id, selection);
    }
  }

  /**
   * Rejects newly discovered older sales while still following refunds on existing orders.
   */
  private async eligibleOrders(
    trx: Knex.Transaction,
    store: SalesChannel,
    snapshots: OrderSnapshot[],
  ) {
    const start = store.transactionStartDate;
    if (!start) return snapshots;
    // A provider can report an older transaction as modified today, including via webhook.
    const earlierIds: string[] = [];
    for (const order of snapshots) {
      // Use the organization-local payment or creation date shown in the register.
      if (order.date < start) earlierIds.push(order.orderId);
    }
    if (!earlierIds.length) return snapshots;
    // Limit the lookup to orders outside the current import period.
    const rows = await this.salesChannelRecordModel()
      .query(trx)
      .select('orderId')
      .where({ channelId: store.id })
      .whereIn('orderId', earlierIds);
    const known = new Set<string>();
    for (const row of rows) known.add(row.orderId);
    return snapshots.filter(
      /**
       * A later start date leaves existing sales and their refund history intact.
       */
      (order) => order.date >= start || known.has(order.orderId),
    );
  }

  /**
   * A failed refund rolls back to its savepoint and remains visible for review and retry.
   */
  private async syncRefunds(
    trx: Knex.Transaction,
    store: SalesChannel,
    orders: OrderSnapshot[],
    connector: ChannelConnector,
  ) {
    const byOrder = new Map<string, OrderSnapshot>();
    for (const order of orders) byOrder.set(order.orderId, order);
    const posted = await this.salesChannelRecordModel()
      .query(trx)
      .where({ channelId: store.id, excluded: false })
      .whereNotNull('invoiceId')
      .whereNotNull('paymentId')
      .whereIn('orderId', [...byOrder.keys()])
      .forUpdate();
    for (const row of posted) {
      const saved: OrderSnapshot = JSON.parse(row.snapshot);
      if (saved.sourceHash !== byOrder.get(row.orderId).sourceHash) continue;
      try {
        const created = await trx.transaction(
          /**
           * Keep the credit and payment atomic without rejecting unrelated orders.
           */
          (nested) => this.refunds.automatic(nested, row, saved, connector),
        );
        if (created)
          connector.analytics?.refundsSynced(trx, created, 'automatic');
      } catch (error) {
        this.logger.warn(
          'Could not sync refunds on channel record ' +
            row.id +
            ': ' +
            (error instanceof ConflictException
              ? error.message
              : 'Review the refund before retrying.'),
        );
      }
    }
  }

  /**
   * Avoids disturbing reviewed rows when overlapping reads return the same order and refund evidence.
   */
  private async changedSnapshots(
    trx: Knex.Transaction,
    store: SalesChannel,
    snapshots: OrderSnapshot[],
  ) {
    if (!snapshots.length || !store.previewId) return snapshots;
    const rows = await this.salesChannelRecordModel()
      .query(trx)
      .select('orderId', 'snapshot')
      .where({ channelId: store.id, previewId: store.previewId })
      .whereIn(
        'orderId',
        snapshots.map(
          /**
           * Restrict the read to the incoming order IDs.
           */
          (order) => order.orderId,
        ),
      );
    const previous = new Map<string, OrderSnapshot>();
    for (const row of rows) previous.set(row.orderId, JSON.parse(row.snapshot));

    return snapshots.flatMap(
      /**
       * Clear obsolete manual period warnings and preserve independently discovered refunds.
       */
      (order) => {
        const prior = previous.get(order.orderId);
        if (!prior || prior.timezone !== order.timezone) return [order];
        const trackingChanged =
          prior.customerId !== order.customerId ||
          prior.guestHash !== order.guestHash ||
          (!prior.productIds && !!order.productIds);
        // A later scan window can omit refunds discovered independently of an unchanged parent.
        if (
          prior.refundTotal > order.refundTotal &&
          (prior.orderHash ?? prior.sourceHash) ===
            (order.orderHash ?? order.sourceHash)
        )
          return trackingChanged
            ? [
                {
                  ...prior,
                  customerId: order.customerId,
                  guestHash: order.guestHash,
                  productIds: prior.productIds ?? order.productIds,
                },
              ]
            : [];
        return trackingChanged ||
          prior.outsideWindow !== order.outsideWindow ||
          prior.sourceHash !== order.sourceHash ||
          prior.refundTotal !== order.refundTotal
          ? [order]
          : [];
      },
    );
  }
}
