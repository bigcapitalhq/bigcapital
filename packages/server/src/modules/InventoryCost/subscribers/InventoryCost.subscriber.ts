import { map, head } from 'lodash';
import * as moment from 'moment';
import { OnEvent } from '@nestjs/event-emitter';
import {
  IComputeItemCostJobCompletedPayload,
  IInventoryTransactionsCreatedPayload,
  IInventoryTransactionsDeletedPayload,
} from '../types/InventoryCost.types';
import { ImportAls } from '@/modules/Import/ImportALS';
import { InventoryItemsQuantitySyncService } from '../commands/InventoryItemsQuantitySync.service';
import { SaleInvoicesCost } from '@/modules/SaleInvoices/SalesInvoicesCost';
import { events } from '@/common/events/events';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { Injectable, Logger } from '@nestjs/common';
import { InventoryComputeCostService } from '../commands/InventoryComputeCost.service';

@Injectable()
export class InventoryCostSubscriber {
  constructor(
    private readonly saleInvoicesCost: SaleInvoicesCost,
    private readonly itemsQuantitySync: InventoryItemsQuantitySyncService,
    private readonly inventoryService: InventoryComputeCostService,
    private readonly importAls: ImportAls,
  ) {}

  /**
   * Sync inventory items quantity once inventory transactions created.
   * @param {IInventoryTransactionsCreatedPayload} payload -
   */
  @OnEvent(events.inventory.onInventoryTransactionsCreated, {
    suppressErrors: false,
  })
  async syncItemsQuantityOnceInventoryTransactionsCreated({
    inventoryTransactions,
    trx,
  }: IInventoryTransactionsCreatedPayload) {
    const itemsQuantityChanges = this.itemsQuantitySync.getItemsQuantityChanges(
      inventoryTransactions,
    );
    await this.itemsQuantitySync.changeItemsQuantity(itemsQuantityChanges, trx);
  }

  /**
   * Schedule item costing only after the stock movement commits.
   * @param {IInventoryTransactionsCreatedPayload} payload -
   */
  @OnEvent(events.inventory.onInventoryTransactionsCreated)
  handleScheduleItemsCostOnInventoryTransactionsCreated({
    inventoryTransactions,
    trx,
  }: IInventoryTransactionsCreatedPayload) {
    const inImportPreviewScope = this.importAls.isImportPreview;

    // Avoid running the cost items job if the async process is in import preview.
    if (inImportPreviewScope) return;

    runAfterTransaction(
      trx,
      /**
       * A rolled-back invoice must not enqueue work or replace another sale's pending cost job.
       */
      async () => {
        try {
          await this.saleInvoicesCost.computeItemsCostByInventoryTransactions(
            inventoryTransactions,
          );
        } catch (error) {
          Logger.error(error, InventoryCostSubscriber.name);
        }
      },
    );
  }

  /**
   * Mark the cost calculation pending in the transaction that changed inventory.
   */
  @OnEvent(events.inventory.onInventoryTransactionsCreated)
  async markGlobalSettingsComputeItems({
    trx,
  }: IInventoryTransactionsCreatedPayload) {
    await this.inventoryService.markItemsCostComputeRunning(true, trx);
  }

  /**
   * Marks items cost compute as completed.
   */
  @OnEvent(events.inventory.onInventoryCostEntriesWritten)
  async markGlobalSettingsComputeItemsCompeted({}) {
    await this.inventoryService.markItemsCostComputeRunning(false);
  }

  /**
   * Handle run writing the journal entries once the compute items jobs completed.
   */
  @OnEvent(events.inventory.onComputeItemCostJobCompleted, {
    suppressErrors: false,
  })
  async onComputeItemCostJobFinished({
    startingDate,
  }: IComputeItemCostJobCompletedPayload) {
    // Convert startingDate to Date if it's a string
    const startingDateObj =
      startingDate instanceof Date ? startingDate : new Date(startingDate);

    // Write GL entries for inventory cost lots after cost computation completes
    await this.saleInvoicesCost.writeCostLotsGLEntries(startingDateObj);
  }

  /**
   * Sync inventory items quantity once inventory transactions deleted.
   */
  @OnEvent(events.inventory.onInventoryTransactionsDeleted, {
    suppressErrors: false,
  })
  async syncItemsQuantityOnceInventoryTransactionsDeleted({
    oldInventoryTransactions,
    trx,
  }: IInventoryTransactionsDeletedPayload) {
    const itemsQuantityChanges =
      this.itemsQuantitySync.getReverseItemsQuantityChanges(
        oldInventoryTransactions,
      );
    await this.itemsQuantitySync.changeItemsQuantity(itemsQuantityChanges, trx);
  }

  /**
   * Schedules compute items cost once the inventory transactions deleted.
   */
  @OnEvent(events.inventory.onInventoryTransactionsDeleted)
  async handleScheduleItemsCostOnInventoryTransactionsDeleted({
    transactionType,
    oldInventoryTransactions,
    trx,
  }: IInventoryTransactionsDeletedPayload) {
    // Ignore compute item cost with theses transaction types.
    const ignoreWithTransactionTypes = ['OpeningItem'];

    if (ignoreWithTransactionTypes.indexOf(transactionType) !== -1) {
      return;
    }
    const inventoryItemsIds = map(oldInventoryTransactions, 'itemId');
    const startingDates = map(oldInventoryTransactions, 'date');
    const startingDate = moment(head(startingDates)).toDate();

    runAfterTransaction(trx, async () => {
      try {
        await this.saleInvoicesCost.scheduleComputeCostByItemsIds(
          inventoryItemsIds,
          startingDate,
        );
      } catch (error) {
        console.error(error);
      }
    });
  }
}
