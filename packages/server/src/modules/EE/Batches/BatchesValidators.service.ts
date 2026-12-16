import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import * as moment from 'moment';
import { Batch } from './models/Batch';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { Item } from '@/modules/Items/models/Item';
import { ServiceError } from '@/modules/Items/ServiceError';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { BatchesBalanceService } from './BatchesBalance.service';
import { BATCHES_ERRORS } from './types/Batches.types';

export interface IEntryBatchAllocation {
  batchId?: number | null;
  quantity?: number;
}

export interface IEntryBatchReference {
  index?: number;
  itemId?: number | null;
  warehouseId?: number;
  batchId?: number | null;
  quantity?: number;
  batches?: IEntryBatchAllocation[];
}

interface IValidateBatchesEntriesOptions {
  trx?: Knex.Transaction;
  checkAvailability?: boolean;
  referenceType?: string;
  referenceId?: number;
  warehouseId?: number;
}

@Injectable()
export class BatchesValidators {
  /**
   * @param {TenantModelProxy<typeof Batch>} batchModel
   * @param {TenantModelProxy<typeof Item>} itemModel
   * @param {BatchesBalanceService} batchesBalance
   * @param {FeaturesManager} features
   */
  constructor(
    @Inject(Batch.name)
    private readonly batchModel: TenantModelProxy<typeof Batch>,

    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,

    private readonly batchesBalance: BatchesBalanceService,
    private readonly features: FeaturesManager,
  ) {}

  /**
   * Validates the batch existence.
   */
  public validateBatchExistance(batch: Batch | undefined): void {
    if (!batch) {
      throw new ServiceError(BATCHES_ERRORS.BATCH_NOT_FOUND);
    }
  }

  /**
   * Validates the inventory item existence of the batch.
   */
  public async validateBatchItem(itemId: number): Promise<Item> {
    const item = await this.itemModel().query().findById(itemId);

    if (!item) {
      throw new ServiceError(BATCHES_ERRORS.BATCH_ITEM_NOT_FOUND);
    }
    if (item.type !== 'inventory') {
      throw new ServiceError(BATCHES_ERRORS.BATCH_ITEM_NOT_INVENTORY);
    }
    return item;
  }

  /**
   * Validates the batch number uniqueness within the given item.
   */
  public async validateBatchNumberUnique(
    itemId: number,
    batchNumber: string,
    excludeBatchId?: number,
  ): Promise<void> {
    const query = this.batchModel()
      .query()
      .findOne({ itemId, batchNumber: batchNumber.trim() });

    if (excludeBatchId) {
      query.whereNot('id', excludeBatchId);
    }
    const existingBatch = await query;

    if (existingBatch) {
      throw new ServiceError(BATCHES_ERRORS.BATCH_NUMBER_EXISTS);
    }
  }

  /**
   * Validates the manufactured and expiry dates.
   */
  public validateBatchDates(
    manufacturedDate?: Date | string | null,
    expiryDate?: Date | string | null,
  ): void {
    if (
      manufacturedDate &&
      expiryDate &&
      moment(expiryDate).isBefore(moment(manufacturedDate), 'day')
    ) {
      throw new ServiceError(BATCHES_ERRORS.BATCH_INVALID_EXPIRY_DATE);
    }
  }

  /** Checks feature access for submitted allocations before validating the stock movement. */
  public async validateSubmittedBatches(
    entries: IEntryBatchReference[],
    options: IValidateBatchesEntriesOptions = {},
  ): Promise<void> {
    const hasAllocations = entries.some(
      /** Accepts both single-batch identifiers and split allocations. */
      (entry) => entry.batchId != null || !!entry.batches?.length,
    );
    if (
      hasAllocations &&
      !(await this.features.accessible(Features.BATCH_TRACKING))
    ) {
      throw new ServiceError(
        BATCHES_ERRORS.BATCH_FEATURE_NOT_ENABLED,
        'The batch tracking feature is not enabled.',
      );
    }
    return this.validateEntriesBatches(entries, options);
  }

  /**
   * Validates the given line item entries batches: existence, item ownership
   * and (optionally) the available quantity of each batch.
   */
  public async validateEntriesBatches(
    entries: IEntryBatchReference[],
    options: IValidateBatchesEntriesOptions = {},
  ): Promise<void> {
    const unassigned = entries
      .map((entry, position) => ({ entry, index: entry.index ?? position + 1 }))
      .filter(
        ({ entry }) =>
          entry.itemId != null && !entry.batchId && !entry.batches?.length,
      );

    if (unassigned.length) {
      const trackedItems = await this.itemModel()
        .query(options.trx)
        .select('id')
        .where({ type: 'inventory', inventoryTracking: 'batches' })
        .whereIn(
          'id',
          unassigned.map(({ entry }) => entry.itemId),
        );
      const trackedIds = new Set(trackedItems.map((item) => item.id));
      const entryIndexes = unassigned
        .filter(({ entry }) => trackedIds.has(entry.itemId))
        .map(({ index }) => index);

      if (entryIndexes.length) {
        throw new ServiceError(
          BATCHES_ERRORS.BATCH_ALLOCATIONS_REQUIRED,
          'Make sure you have added batches for the items that have batch tracking enabled.',
          { entryIndexes },
        );
      }
    }
    const normalizedEntries = entries.map((entry) => {
      const allocations = entry.batches?.length
        ? entry.batches
        : entry.batchId !== null && entry.batchId !== undefined
          ? [{ batchId: entry.batchId, quantity: entry.quantity }]
          : [];

      if (entry.batches?.length && entry.quantity !== undefined) {
        if (
          allocations.some((allocation) => !(Number(allocation.quantity) > 0))
        ) {
          throw new ServiceError(
            BATCHES_ERRORS.BATCH_ALLOCATION_INVALID_QUANTITY,
          );
        }
        if (
          new Set(allocations.map((allocation) => allocation.batchId)).size !==
          allocations.length
        ) {
          throw new ServiceError(BATCHES_ERRORS.BATCH_ALLOCATION_DUPLICATE);
        }
        const allocatedQuantity = allocations.reduce(
          (sum, allocation) => sum + Number(allocation.quantity ?? 0),
          0,
        );
        if (Math.abs(allocatedQuantity - Number(entry.quantity)) > 0.0001) {
          throw new ServiceError(
            BATCHES_ERRORS.BATCH_ALLOCATION_QUANTITY_MISMATCH,
            undefined,
            {
              entryQuantity: Number(entry.quantity),
              allocatedQuantity,
              itemId: entry.itemId,
            },
          );
        }
      }
      return { entry, allocations };
    });

    const batchesReferences = normalizedEntries.flatMap(
      ({ entry, allocations }) =>
        allocations.map((allocation) => ({
          itemId: entry.itemId,
          warehouseId: entry.warehouseId || options.warehouseId,
          batchId: allocation.batchId,
          quantity: allocation.quantity,
        })),
    );
    const batchesEntries = batchesReferences.filter(
      (entry) => entry.batchId !== null && entry.batchId !== undefined,
    );

    if (batchesEntries.length === 0) {
      return;
    }
    const batchesIds = [
      ...new Set(batchesEntries.map((entry) => Number(entry.batchId))),
    ];
    const query = this.batchModel()
      .query(options.trx)
      .whereIn('id', batchesIds)
      .orderBy('id');
    const batches = await (options.trx ? query.forUpdate() : query);

    if (batches.length !== batchesIds.length) {
      throw new ServiceError(BATCHES_ERRORS.BATCH_NOT_FOUND);
    }
    const batchesMap = new Map(batches.map((batch) => [batch.id, batch]));

    batchesEntries.forEach((entry) => {
      const batch = batchesMap.get(Number(entry.batchId));

      if (!batch) {
        throw new ServiceError(BATCHES_ERRORS.BATCH_NOT_FOUND);
      }
      if (Number(batch.itemId) !== Number(entry.itemId)) {
        throw new ServiceError(BATCHES_ERRORS.BATCH_ITEM_MISMATCH);
      }
    });

    if (!options.checkAvailability) {
      return;
    }
    const requestedByWarehouse = new Map<
      number | undefined,
      Map<number, number>
    >();
    for (const entry of batchesEntries) {
      const quantities =
        requestedByWarehouse.get(entry.warehouseId) ??
        new Map<number, number>();
      const batchId = Number(entry.batchId);
      quantities.set(
        batchId,
        (quantities.get(batchId) ?? 0) + Number(entry.quantity ?? 0),
      );
      requestedByWarehouse.set(entry.warehouseId, quantities);
    }

    const excludeTransaction =
      options.referenceType && options.referenceId
        ? {
            transactionType: options.referenceType,
            transactionId: options.referenceId,
          }
        : undefined;

    for (const [warehouseId, requestedQuantities] of requestedByWarehouse) {
      const availableQuantities =
        await this.batchesBalance.getAvailableQuantities(
          batches,
          excludeTransaction,
          warehouseId,
          options.trx,
        );

      for (const [
        batchId,
        requestedQuantity,
      ] of requestedQuantities.entries()) {
        const batch = batchesMap.get(batchId)!;
        const availableQuantity = availableQuantities.get(batchId) ?? 0;

        if (requestedQuantity - availableQuantity > 0.0001) {
          throw new ServiceError(
            BATCHES_ERRORS.BATCH_INSUFFICIENT_QUANTITY,
            undefined,
            {
              batchId,
              batchNumber: batch.batchNumber,
              warehouseId,
              requestedQuantity,
              availableQuantity,
            },
          );
        }
      }
    }
  }
}
