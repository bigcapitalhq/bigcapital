import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import { batchEvents } from '@/modules/EE/Batches/Batches.events';
import { budgetEvents } from '@/modules/EE/Budgets/Budgets.events';
import type { IBudgetCreatedPayload } from '@/modules/EE/Budgets/types/Budgets.types';
import type {
  IInventoryAdjustmentEventCreatedPayload,
  IInventoryAdjustmentEditedPayload,
} from '@/modules/InventoryAdjutments/types/InventoryAdjustments.types';
import type {
  IWarehouseTransferCreated,
  IWarehouseTransferTransferredPayload,
} from '@/modules/Warehouses/Warehouse.types';
import { EventTrackerService } from '../EventTracker.service';

@Injectable()
export class FeatureAdoptionEventsTracker {
  /** Keep feature usage tied to the same transaction and actor as the underlying operation. */
  constructor(private readonly tracker: EventTrackerService) {}

  /** Count the transition from draft to published, including adjustments published on creation. */
  @OnEvent(events.inventoryAdjustment.onQuickCreated)
  @OnEvent(events.inventoryAdjustment.onEdited)
  @OnEvent(events.inventoryAdjustment.onPublished)
  onAdjustment(
    payload:
      | IInventoryAdjustmentEventCreatedPayload
      | IInventoryAdjustmentEditedPayload,
  ) {
    if (!payload.inventoryAdjustment.publishedAt) return;
    if (
      'oldInventoryAdjustment' in payload &&
      payload.oldInventoryAdjustment.publishedAt
    )
      return;
    this.tracker.trackEventAfterCommit(payload.trx, {
      event: 'Inventory adjustment published',
    });
  }

  /** Measure activation of multi-warehouse inventory in a workspace. */
  @OnEvent(events.warehouse.onActivated)
  onWarehouseActivated({ trx }: { trx: Knex.Transaction }) {
    this.tracker.trackEventAfterCommit(trx, { event: 'Warehouse activated' });
  }

  /** Include transfers delivered immediately as well as deliveries of previously initiated transfers. */
  @OnEvent(events.warehouseTransfer.onCreated)
  @OnEvent(events.warehouseTransfer.onTransferred)
  onTransfer({
    trx,
    warehouseTransfer,
  }: IWarehouseTransferCreated | IWarehouseTransferTransferredPayload) {
    if (!warehouseTransfer.transferDeliveredAt) return;
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Warehouse transfer completed',
    });
  }

  /** Track each new batch, including those committed as part of a bulk save. */
  @OnEvent(batchEvents.onCreated)
  onBatchCreated({ trx }: { trx: Knex.Transaction }) {
    this.tracker.trackEventAfterCommit(trx, { event: 'Batch created' });
  }

  /** Capture the budget type without its name, periods, accounts, or amounts. */
  @OnEvent(budgetEvents.onCreated)
  onBudgetCreated({ trx, budget }: IBudgetCreatedPayload) {
    this.tracker.trackEventAfterCommit(trx, {
      event: 'Budget created',
      properties: { budgetType: budget.budgetType },
    });
  }

  /** Report successful interactive views without the report's filters or values. */
  @OnEvent(budgetEvents.onBudgetVsActualViewed)
  onBudgetViewed() {
    return this.tracker.trackEvent({ event: 'Budget vs actual viewed' });
  }
}
