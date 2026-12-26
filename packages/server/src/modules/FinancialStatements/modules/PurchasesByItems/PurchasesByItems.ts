import { get, isEmpty } from 'lodash';
import { flow } from 'fp-ts/function';
import { when } from '@/common/fp';
import { allPassedConditionsPass } from '@/utils/all-conditions-passed';
import { decimalSumBy } from '@/utils/decimal-sum-by';
import {
  IPurchasesByItemsItem,
  IPurchasesByItemsReportQuery,
  IPurchasesByItemsSheetData,
  IPurchasesByItemsTotal,
} from './types/PurchasesByItems.types';
import { FinancialSheet } from '../../common/FinancialSheet';
import { transformToMap } from '@/utils/transform-to-key';
import { Item } from '@/modules/Items/models/Item';
import { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import {
  IFinancialReportMeta,
  DEFAULT_REPORT_META,
} from '../../types/Report.types';

export class PurchasesByItems extends FinancialSheet {
  readonly baseCurrency: string;
  readonly items: Item[];
  readonly itemsTransactions: Map<number, InventoryTransaction>;
  readonly query: IPurchasesByItemsReportQuery;

  /**
   * Constructor method.
   * @param {IPurchasesByItemsReportQuery} query
   * @param {IItem[]} items
   * @param {IAccountTransaction[]} itemsTransactions
   * @param {string} baseCurrency
   */
  constructor(
    query: IPurchasesByItemsReportQuery,
    items: Item[],
    itemsTransactions: InventoryTransaction[],
    meta: IFinancialReportMeta,
  ) {
    super();
    this.baseCurrency = meta.baseCurrency;
    this.items = items;
    this.itemsTransactions = transformToMap(itemsTransactions, 'itemId');
    this.query = query;
    this.numberFormat = this.query.numberFormat;
    this.dateFormat = meta.dateFormat || DEFAULT_REPORT_META.dateFormat;
  }

  /**
   * Retrieve the item purchase item, cost and average cost price.
   * @param {number} itemId
   */
  getItemTransaction(itemId: number): {
    quantity: number;
    cost: number;
    average: number;
  } {
    const transaction = this.itemsTransactions.get(itemId);

    const quantity = get(transaction, 'quantity', 0);
    const cost = get(transaction, 'cost', 0);

    const average = cost / quantity;

    return { quantity, cost, average };
  }

  /**
   * Detarmines whether the purchase node is active.
   * @param {} node
   * @returns {boolean}
   */
  private filterPurchaseOnlyActive = (node) => {
    return node.quantityPurchased !== 0 && node.purchaseCost !== 0;
  };

  /**
   * Determines whether the purchase node is not none transactions.
   * @param node
   * @returns {boolean}
   */
  private filterPurchaseNoneTransaction = (node) => {
    const anyTransaction = this.itemsTransactions.get(node.id);

    return !isEmpty(anyTransaction);
  };

  /**
   * Filters sales by items nodes based on the report query.
   * @param {ISalesByItemsItem} saleItem -
   * @return {boolean}
   */
  private purchaseByItemFilter = (node): boolean => {
    const { noneTransactions, onlyActive } = this.query;

    const conditions = [
      [noneTransactions, this.filterPurchaseNoneTransaction],
      [onlyActive, this.filterPurchaseOnlyActive],
    ];
    return allPassedConditionsPass(conditions)(node);
  };

  /**
   * Mapping the given item section.
   * @param {IInventoryValuationItem} item
   * @returns
   */
  private itemSectionMapper = (item: Item): IPurchasesByItemsItem => {
    const meta = this.getItemTransaction(item.id);

    return {
      id: item.id,
      name: item.name,
      code: item.code,

      quantityPurchased: meta.quantity,
      purchaseCost: meta.cost,
      averageCostPrice: meta.average,

      quantityPurchasedFormatted: this.formatNumber(meta.quantity, {
        money: false,
      }),
      purchaseCostFormatted: this.formatNumber(meta.cost),
      averageCostPriceFormatted: this.formatNumber(meta.average),

      currencyCode: this.baseCurrency,
    };
  };

  /**
   * Detarmines whether the items post filter is active.
   * @returns {boolean}
   */
  private isItemsPostFilter = (): boolean => {
    return isEmpty(this.query.itemsIds);
  };

  /**
   * Filters purchase by items nodes.
   * @param {} nodes -
   * @returns
   */
  private itemsFilter = (nodes) => {
    return nodes.filter(this.purchaseByItemFilter);
  };

  /**
   * Mappes purchase by items nodes.
   * @param items
   * @returns
   */
  private itemsMapper = (items) => {
    return items.map(this.itemSectionMapper);
  };

  /**
   * Retrieve the items sections.
   * @returns {IPurchasesByItemsItem[]}
   */
  private itemsSection = (): IPurchasesByItemsItem[] => {
    return flow(
      this.itemsMapper,
      when(this.isItemsPostFilter, this.itemsFilter),
    )(this.items);
  };

  /**
   * Retrieve the total section of the sheet.
   * @param {IPurchasesByItemsItem[]} items
   * @returns {IPurchasesByItemsTotal}
   */
  private totalSection(items: IPurchasesByItemsItem[]): IPurchasesByItemsTotal {
    // Sums exactly, so the totals don't depend on how they split into items.
    const quantityPurchased = decimalSumBy(
      items,
      /** Picks the purchased quantity of the item. */
      (item) => item.quantityPurchased,
    );
    const purchaseCost = decimalSumBy(
      items,
      /** Picks the purchase cost of the item. */
      (item) => item.purchaseCost,
    );

    return {
      quantityPurchased,
      purchaseCost,
      quantityPurchasedFormatted: this.formatTotalNumber(quantityPurchased, {
        money: false,
      }),
      purchaseCostFormatted: this.formatTotalNumber(purchaseCost),
      currencyCode: this.baseCurrency,
    };
  }

  /**
   * Retrieve the sheet data.
   * @returns {IInventoryValuationStatement}
   */
  public reportData(): IPurchasesByItemsSheetData {
    const items = this.itemsSection();
    const total = this.totalSection(items);

    return { items, total };
  }
}
