import { Model, fn, ref } from 'objection';
import { bignumber } from 'mathjs';
import { castArray, groupBy } from 'lodash';
import * as moment from 'moment';
import { getTransactionTypeLabel } from '@/modules/BankingTransactions/utils';
import { TInventoryTransactionDirection } from '../types/InventoryCost.types';
import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';
import { InventoryTransactionMeta } from './InventoryTransactionMeta';

interface ItemRateGroup {
  itemId: number;
  quantity: number | null;
  movementRate: number | null;
  entryRate: number | null;
  documentRate: number | null;
}

/** Combines price groups without rounding converted rates or quantities. */
function sumItemCosts(rows: ItemRateGroup[]) {
  return Object.values(groupBy(rows, 'itemId')).map(
    /** Returns one total per item for both reports. */
    (groups: ItemRateGroup[]) => {
      let quantity = bignumber(0);
      let cost = bignumber(0);
      for (const {
        quantity: units,
        movementRate,
        entryRate,
        documentRate,
      } of groups) {
        if (units == null) continue;
        const rate =
          entryRate != null
            ? bignumber(entryRate).times(documentRate || 1)
            : bignumber(movementRate ?? 0);
        quantity = quantity.plus(units);
        cost = cost.plus(rate.times(units));
      }
      return {
        itemId: groups[0].itemId,
        quantity: quantity.toNumber(),
        cost: cost.toNumber(),
      };
    },
  );
}

export class InventoryTransaction extends TenantBaseModel {
  date!: Date | string;
  direction!: TInventoryTransactionDirection;
  itemId!: number;
  quantity!: number | null;
  rate!: number;
  transactionType!: string;
  transactionId!: number;
  costAccountId?: number;
  entryId!: number;

  createdAt?: Date;
  updatedAt?: Date;

  warehouseId?: number;
  batchId?: number;
  meta?: InventoryTransactionMeta;

  /**
   * Table name
   */
  static get tableName() {
    return 'inventory_transactions';
  }

  /**
   * Model timestamps.
   */
  static get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Retrieve formatted reference type.
   * @return {string}
   */
  get transcationTypeFormatted(): string {
    return getTransactionTypeLabel(this.transactionType);
  }

  /**
   * Model modifiers.
   */
  static get modifiers() {
    return {
      filterDateRange(
        query,
        startDate,
        endDate,
        type: moment.unitOfTime.StartOf = 'day',
      ) {
        const dateFormat = 'YYYY-MM-DD';
        const fromDate = moment(startDate).startOf(type).format(dateFormat);
        const toDate = moment(endDate).endOf(type).format(dateFormat);

        if (startDate) {
          query.where('date', '>=', fromDate);
        }
        if (endDate) {
          query.where('date', '<=', toDate);
        }
      },

      /** Totals movement quantities at the original document rate in base currency. */
      itemsTotals(builder) {
        builder.leftJoin('items_entries as entry', {
          'entry.id': 'inventory_transactions.entryId',
          'entry.referenceType': 'inventory_transactions.transactionType',
          'entry.referenceId': 'inventory_transactions.transactionId',
        });

        // A batch can split one entry across movements, each with a rounded rate.
        const exchangeRates = [];
        for (const [type, table] of Object.entries({
          SaleInvoice: 'sales_invoices',
          SaleReceipt: 'sales_receipts',
          Bill: 'bills',
          CreditNote: 'credit_notes',
          VendorCredit: 'vendor_credits',
        })) {
          builder.leftJoin(
            table,
            /** Matches the entry to its own document even when IDs overlap. */
            (join) => {
              join
                .on(`${table}.id`, 'entry.referenceId')
                .onVal('entry.referenceType', type);
            },
          );
          exchangeRates.push(ref(`${table}.exchangeRate`));
        }

        builder.select(
          'inventory_transactions.itemId',
          'inventory_transactions.rate as movementRate',
          'entry.rate as entryRate',
          fn.coalesce(...exchangeRates).as('documentRate'),
        );
        builder.sum('inventory_transactions.quantity as quantity');
        builder.groupBy(
          'inventory_transactions.itemId',
          'movementRate',
          'entryRate',
          'documentRate',
        );
        builder.runAfter(sumItemCosts);
      },

      INDirection(builder) {
        builder.where('direction', 'IN');
      },

      OUTDirection(builder) {
        builder.where('direction', 'OUT');
      },

      /**
       * Filters transactions by the given branches.
       */
      filterByBranches(query, branchesIds) {
        const formattedBranchesIds = castArray(branchesIds);

        query.whereIn('branch_id', formattedBranchesIds);
      },

      /**
       * Filters transactions by the given warehosues.
       */
      filterByWarehouses(query, warehousesIds) {
        const formattedWarehousesIds = castArray(warehousesIds);

        query.whereIn('warehouse_id', formattedWarehousesIds);
      },
    };
  }

  /**
   * Relationship mapping.
   */
  static get relationMappings() {
    const { Item } = require('../../Items/models/Item');
    const {
      ItemEntry,
    } = require('../../TransactionItemEntry/models/ItemEntry');
    const { InventoryTransactionMeta } = require('./InventoryTransactionMeta');
    const { InventoryCostLotTracker } = require('./InventoryCostLotTracker');
    const { Batch } = require('../../EE/Batches/models/Batch');

    return {
      // Transaction meta.
      meta: {
        relation: Model.HasOneRelation,
        modelClass: InventoryTransactionMeta,
        join: {
          from: 'inventory_transactions.id',
          to: 'inventory_transaction_meta.inventoryTransactionId',
        },
      },
      // Item cost aggregated.
      itemCostAggregated: {
        relation: Model.HasOneRelation,
        modelClass: InventoryCostLotTracker,
        join: {
          from: 'inventory_transactions.itemId',
          to: 'inventory_cost_lot_tracker.itemId',
        },
        filter(query) {
          query.select('itemId');
          query.sum('cost as cost');
          query.sum('quantity as quantity');
          query.groupBy('itemId');
        },
      },
      costLotAggregated: {
        relation: Model.HasOneRelation,
        modelClass: InventoryCostLotTracker,
        join: {
          from: 'inventory_transactions.id',
          to: 'inventory_cost_lot_tracker.inventoryTransactionId',
        },
        filter(query) {
          query.sum('cost as cost');
          query.sum('quantity as quantity');
          query.groupBy('inventoryTransactionId');
        },
      },
      item: {
        relation: Model.BelongsToOneRelation,
        modelClass: Item,
        join: {
          from: 'inventory_transactions.itemId',
          to: 'items.id',
        },
      },
      itemEntry: {
        relation: Model.BelongsToOneRelation,
        modelClass: ItemEntry,
        join: {
          from: 'inventory_transactions.entryId',
          to: 'items_entries.id',
        },
      },

      batch: {
        relation: Model.BelongsToOneRelation,
        modelClass: Batch,
        join: {
          from: 'inventory_transactions.batchId',
          to: 'batches.id',
        },
      },
    };
  }
}
