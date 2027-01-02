import * as moment from 'moment';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { TenantModelProxy } from '../../System/models/TenantBaseModel';
import { InventoryCostLotTracker } from '../models/InventoryCostLotTracker';

@Injectable()
export class InventoryItemOpeningAvgCostService {
  constructor(
    @Inject(InventoryCostLotTracker.name)
    private readonly inventoryCostLotTrackerModel: TenantModelProxy<
      typeof InventoryCostLotTracker
    >,
  ) {}

  /**
   * Calculates the item's opening quantity and average cost before the closing date.
   * @param {Date} closingDate - Closing date.
   * @param {number} itemId - Item id.
   * @param {Knex.Transaction} trx - Transaction used to replace the cost lots.
   * @return {Promise<{
   *    averageCost: number,
   *    openingCost: number,
   *    openingQuantity: number,
   * }>}
   */
  public async getOpeningAverageCost(
    closingDate: Date,
    itemId: number,
    trx?: Knex.Transaction,
  ) {
    /** Aggregates the item's cost lots before the closing date. */
    const commonBuilder = (builder: any) => {
      if (closingDate) {
        // Cuts off at the start of the day, where the cost replay begins.
        builder.where('date', '<', moment(closingDate).format('YYYY-MM-DD'));
      }
      builder.where('item_id', itemId);
      builder.sum('rate as rate');
      builder.sum('quantity as quantity');
      builder.sum('cost as cost');
      builder.first();
    };
    interface QueryResult {
      cost: number;
      quantity: number;
    }
    // Calculates the total inventory total quantity and rate `IN` transactions.
    const inInvSumationOper = this.inventoryCostLotTrackerModel()
      .query(trx)
      .onBuild(commonBuilder)
      .where('direction', 'IN');

    // Calculates the total inventory total quantity and rate `OUT` transactions.
    const outInvSumationOper = this.inventoryCostLotTrackerModel()
      .query(trx)
      .onBuild(commonBuilder)
      .where('direction', 'OUT');

    const [inInvSumation, outInvSumation] = (await Promise.all([
      inInvSumationOper,
      outInvSumationOper,
    ])) as unknown as [QueryResult, QueryResult];

    return this.computeItemAverageCost(
      inInvSumation?.cost || 0,
      inInvSumation?.quantity || 0,
      outInvSumation?.cost || 0,
      outInvSumation?.quantity || 0,
    );
  }

  /**
   * Computes the item average cost.
   * @static
   * @param {number} quantityIn
   * @param {number} rateIn
   * @param {number} quantityOut
   * @param {number} rateOut
   */
  public computeItemAverageCost(
    totalCostIn: number,
    totalQuantityIn: number,

    totalCostOut: number,
    totalQuantityOut: number,
  ) {
    const openingCost = totalCostIn - totalCostOut;
    const openingQuantity = totalQuantityIn - totalQuantityOut;

    const averageCost = openingQuantity ? openingCost / openingQuantity : 0;

    return { averageCost, openingCost, openingQuantity };
  }
}
