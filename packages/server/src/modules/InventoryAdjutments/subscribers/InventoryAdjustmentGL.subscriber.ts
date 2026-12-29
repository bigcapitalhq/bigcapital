import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InventoryAdjustmentsGLEntries } from '../commands/ledger/InventoryAdjustmentsGLEntries';
import {
  IInventoryAdjustmentDeletingPayload,
  IInventoryAdjustmentEditedPayload,
} from '../types/InventoryAdjustments.types';
import { IInventoryAdjustmentEventCreatedPayload } from '../types/InventoryAdjustments.types';
import { events } from '@/common/events/events';

@Injectable()
export class InventoryAdjustmentsGLSubscriber {
  constructor(
    private readonly inventoryAdjustmentGL: InventoryAdjustmentsGLEntries,
  ) {}

  /**
   * Handles writing increment inventory adjustment GL entries.
   * @param {IInventoryAdjustmentEventCreatedPayload} payload -
   */
  @OnEvent(events.inventoryAdjustment.onQuickCreated, { suppressErrors: false })
  @OnEvent(events.inventoryAdjustment.onPublished, { suppressErrors: false })
  async handleGLEntriesOnceIncrementAdjustmentCreated({
    inventoryAdjustmentId,
    inventoryAdjustment,
    trx,
  }: IInventoryAdjustmentEventCreatedPayload) {
    // Can't continue if the inventory adjustment is not published.
    if (!inventoryAdjustment.isPublished) {
      return;
    }
    // Can't continue if the inventory adjustment direction is not `IN`.
    if (inventoryAdjustment.type !== 'increment') {
      return;
    }
    await this.inventoryAdjustmentGL.writeAdjustmentGLEntries(
      inventoryAdjustmentId,
      trx,
    );
  }

  /**
   * Rewrites the inventory adjustment GL entries once the transaction edited.
   * @param {IInventoryAdjustmentEditedPayload} payload -
   */
  @OnEvent(events.inventoryAdjustment.onEdited, { suppressErrors: false })
  async rewriteAdjustmentGLEntriesOnceEdited({
    inventoryAdjustmentId,
    inventoryAdjustment,
    oldInventoryAdjustment,
    trx,
  }: IInventoryAdjustmentEditedPayload) {
    // Can't continue if the old inventory adjustment was not published.
    if (oldInventoryAdjustment.isPublished) {
      await this.inventoryAdjustmentGL.revertAdjustmentGLEntries(
        inventoryAdjustmentId,
        trx,
      );
    }
    /*
     * Can't continue if the new inventory adjustment is not published or
     * the direction is not `IN`.
     */
    if (
      !inventoryAdjustment.isPublished ||
      inventoryAdjustment.type !== 'increment'
    ) {
      return;
    }
    await this.inventoryAdjustmentGL.writeAdjustmentGLEntries(
      inventoryAdjustmentId,
      trx,
    );
  }

  /**
   * Reverts the inventory adjustment GL entries once the transaction deleted.
   * @param {IInventoryAdjustmentDeletingPayload} payload -
   */
  @OnEvent(events.inventoryAdjustment.onDeleting, { suppressErrors: false })
  async revertAdjustmentGLEntriesOnceDeleted({
    inventoryAdjustment,
    trx,
  }: IInventoryAdjustmentDeletingPayload) {
    // Can't continue if the inventory adjustment is not published.
    if (!inventoryAdjustment.isPublished) {
      return;
    }
    await this.inventoryAdjustmentGL.revertAdjustmentGLEntries(
      inventoryAdjustment.id,
      trx,
    );
  }
}
