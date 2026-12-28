import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { events } from '@/common/events/events';
import type {
  IItemEventCreatedPayload,
  IItemEventEditedPayload,
  IItemEventActivatedPayload,
} from '@/interfaces/Item';
import { ImportAls } from '@/modules/Import/ImportALS';
import type {
  IInventoryTransactionsCreatedPayload,
  IInventoryTransactionsDeletedPayload,
} from '@/modules/InventoryCost/types/InventoryCost.types';
import { getChangedInventoryItemIds } from '@/modules/ItemReorderPoints/ItemReorderPoints.utils';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { isMissingChannelSchema } from '@/modules/SalesChannels/utils/isMissingChannelSchema';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { WooCommerceSyncQueue } from '../queues/WooCommerceSyncQueue.service';
import { wooCommerceProvider } from '../WooCommerceRules';

@Injectable()
export class WooCommerceStockSubscriber {
  private readonly logger = new Logger(WooCommerceStockSubscriber.name);
  private readonly scheduled = new WeakSet<Knex.Transaction>();

  /**
   * Schedules committed stock changes without delaying or rolling back accounting operations.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,

    private readonly tenancy: TenancyContext,
    private readonly imports: ImportAls,
    private readonly queue: WooCommerceSyncQueue,
  ) {}

  /**
   * Includes receipts, sales, adjustments and reversals while skipping zero-net transfers.
   */
  @OnEvent(events.inventory.onInventoryTransactionsCreated)
  @OnEvent(events.inventory.onInventoryTransactionsDeleted)
  onMovement(
    event:
      | IInventoryTransactionsCreatedPayload
      | IInventoryTransactionsDeletedPayload,
  ) {
    const changes =
      'inventoryTransactions' in event
        ? event.inventoryTransactions
        : event.oldInventoryTransactions;
    if (getChangedInventoryItemIds(changes).length) this.afterCommit(event.trx);
  }

  /**
   * Checks new or reactivated items and edits to either stock matching field.
   */
  @OnEvent(events.item.onCreated)
  @OnEvent(events.item.onEdited)
  @OnEvent(events.item.onActivated)
  onItem(
    event:
      | IItemEventCreatedPayload
      | IItemEventEditedPayload
      | IItemEventActivatedPayload,
  ) {
    const { item, trx } = event;
    if (item.type !== 'inventory' || !item.sellable) return;
    if (
      'oldItem' in event &&
      event.oldItem.code === item.code &&
      event.oldItem.name === item.name &&
      event.oldItem.type === item.type &&
      event.oldItem.active === item.active &&
      event.oldItem.sellable === item.sellable
    )
      return;
    this.afterCommit(trx);
  }

  /**
   * Coalesces the delete and create events of an edit into one post-commit check.
   */
  private afterCommit(trx: Knex.Transaction) {
    if (this.imports.isImportPreview || this.scheduled.has(trx)) return;
    if (trx) this.scheduled.add(trx);
    const organizationId = this.tenancy.getOrganizationId();
    // Capture the originating tenant before the post-commit callback runs.
    const salesChannel = this.salesChannelModel();
    runAfterTransaction(
      trx,
      /**
       * Skip disconnected, paused, disabled and not-yet-migrated workspaces.
       */
      async () => {
        try {
          const stores = await salesChannel
            .query()
            .select('id')
            .where({ provider: wooCommerceProvider.id, status: 'connected' })
            .whereNotNull('credentials')
            .whereNotNull('stockSyncVersion');
          await Promise.all(
            stores.map(
              /**
               * Publish the same inventory balance independently to each opted-in store.
               */
              (store) => this.queue.enqueueStock(organizationId, store.id),
            ),
          );
        } catch (error) {
          if (!isMissingChannelSchema(error, 'stockSyncVersion'))
            this.logger.warn(
              'Could not check WooCommerce stock preferences. The next scheduled scan will retry.',
            );
        }
      },
    );
  }
}
