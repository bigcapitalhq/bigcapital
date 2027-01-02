import * as moment from 'moment';
import { ILedgerEntry } from '@/modules/Ledger/types/Ledger.types';
import { ItemEntry } from '@/modules/TransactionItemEntry/models/ItemEntry';
import { Bill } from '../models/Bill';
import { AccountNormal } from '@/modules/Accounts/Accounts.types';
import { Ledger } from '@/modules/Ledger/Ledger';
import {
  IBillItemAllocatedCost,
  IBillLandedCostLedgerEntry,
} from '../integrations/BillLandedCostsBridge';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { getEntryTaxAmountWithheld } from '@/modules/TransactionItemEntry/utils';

export class BillGL {
  private bill: Bill;
  private itemAllocatedCosts: Map<number, number>;
  private landedCostLedgerEntries: IBillLandedCostLedgerEntry[];
  private payableAccountId: number;
  private taxPayableAccountId: number;
  private purchaseDiscountAccountId: number;
  private otherExpensesAccountId: number;

  constructor(
    bill: Bill,
    itemAllocatedCosts: IBillItemAllocatedCost[] = [],
    landedCostLedgerEntries: IBillLandedCostLedgerEntry[] = [],
  ) {
    this.bill = bill;
    this.itemAllocatedCosts = new Map(
      itemAllocatedCosts.map((item) => [item.entryId, item.amount]),
    );
    this.landedCostLedgerEntries = landedCostLedgerEntries;
  }

  setPayableAccountId(payableAccountId: number) {
    this.payableAccountId = payableAccountId;
    return this;
  }

  setTaxPayableAccountId(taxPayableAccountId: number) {
    this.taxPayableAccountId = taxPayableAccountId;
    return this;
  }

  setPurchaseDiscountAccountId(purchaseDiscountAccountId: number) {
    this.purchaseDiscountAccountId = purchaseDiscountAccountId;
    return this;
  }

  setOtherExpensesAccountId(otherExpensesAccountId: number) {
    this.otherExpensesAccountId = otherExpensesAccountId;
    return this;
  }

  /**
   * Retrieves the bill common entry.
   * @returns {ILedgerEntry}
   */
  private get billCommonEntry() {
    return {
      basis: AccountingBasis.Accrual,

      debit: 0,
      credit: 0,

      currencyCode: this.bill.currencyCode,
      exchangeRate: this.bill.exchangeRate || 1,

      transactionId: this.bill.id,
      transactionType: 'Bill',

      date: moment(this.bill.billDate).format('YYYY-MM-DD'),
      userId: this.bill.userId,

      referenceNumber: this.bill.referenceNo,
      transactionNumber: this.bill.billNumber,

      branchId: this.bill.branchId,
      projectId: this.bill.projectId,

      createdAt: this.bill.createdAt,
    };
  }

  /**
   * Retrieves the bill item inventory/cost entry.
   * @param {ItemEntry} entry -
   * @param {number} index -
   */
  private getBillItemEntry(entry: ItemEntry, index: number): ILedgerEntry {
    const commonJournalMeta = this.billCommonEntry;
    const totalLocal = this.bill.exchangeRate * entry.totalExcludingTax;
    const landedCostAmount = this.itemAllocatedCosts.get(entry.id) ?? 0;

    const isInventoryItem = entry.item?.type === 'inventory';

    return {
      ...commonJournalMeta,
      debit: totalLocal + landedCostAmount,
      accountId: isInventoryItem
        ? entry.item.inventoryAccountId
        : (entry.costAccountId ?? entry.item?.costAccountId),
      index: index + 1,
      indexGroup: 10,
      itemId: entry.itemId,
      accountNormal: AccountNormal.DEBIT,
    };
  }

  /**
   * Retrieves the bill landed cost entry.
   * @param {IBillLandedCostLedgerEntry} landedCost - Landed cost
   * @param {number} index - Index
   */
  private getBillLandedCostEntry(
    landedCost: IBillLandedCostLedgerEntry,
    _index: number,
  ): ILedgerEntry {
    const commonJournalMeta = this.billCommonEntry;

    return {
      ...commonJournalMeta,
      credit: landedCost.amount,
      accountId: landedCost.costAccountId,
      accountNormal: AccountNormal.DEBIT,
      index: 1,
      indexGroup: 20,
    };
  }

  /**
   * Retrieves the bill payable entry.
   * @returns {ILedgerEntry}
   */
  private get billPayableEntry(): ILedgerEntry {
    const commonJournalMeta = this.billCommonEntry;

    return {
      ...commonJournalMeta,
      credit: this.bill.totalLocal,
      accountId: this.payableAccountId,
      contactId: this.bill.vendorId,
      accountNormal: AccountNormal.CREDIT,
      index: 1,
      indexGroup: 5,
    };
  }

  /**
   * Retrieves the bill tax GL entry.
   * @param {IBill} bill -
   * @param {number} taxPayableAccountId -
   * @param {IItemEntry} entry -
   * @param {number} index -
   * @returns {ILedgerEntry}
   */
  private getBillTaxEntry(entry: ItemEntry, index: number): ILedgerEntry {
    const commonJournalMeta = this.billCommonEntry;

    return {
      ...commonJournalMeta,
      debit:
        getEntryTaxAmountWithheld(this.bill, entry) *
        (this.bill.exchangeRate || 1),
      index,
      indexGroup: 30,
      accountId: this.taxPayableAccountId,
      accountNormal: AccountNormal.CREDIT,
      taxRateId: entry.taxRateId,
      taxRate: entry.taxRate,
    };
  }

  /**
   * Retrieves the bill tax GL entries.
   * @returns {ILedgerEntry[]}
   */
  private getBillTaxEntries = (): ILedgerEntry[] => {
    return this.bill.entries
      .filter((entry) => entry.taxAmount > 0)
      .map((entry, index) => this.getBillTaxEntry(entry, index));
  };

  /**
   * Retrieves the purchase discount GL entry.
   * @returns {ILedgerEntry}
   */
  private get purchaseDiscountEntry(): ILedgerEntry {
    const commonEntry = this.billCommonEntry;

    return {
      ...commonEntry,
      credit: this.bill.discountAmountLocal,
      accountId: this.purchaseDiscountAccountId,
      accountNormal: AccountNormal.DEBIT,
      index: 1,
      indexGroup: 40,
    };
  }

  /**
   * Retrieves the purchase other charges GL entry.
   * @returns {ILedgerEntry}
   */
  private get adjustmentEntry(): ILedgerEntry {
    const commonEntry = this.billCommonEntry;
    const adjustmentAmount = Math.abs(this.bill.adjustmentLocal);

    return {
      ...commonEntry,
      debit: this.bill.adjustmentLocal > 0 ? adjustmentAmount : 0,
      credit: this.bill.adjustmentLocal < 0 ? adjustmentAmount : 0,
      accountId: this.otherExpensesAccountId,
      accountNormal: AccountNormal.DEBIT,
      index: 1,
      indexGroup: 40,
    };
  }

  /**
   * Retrieves the given bill GL entries.
   * @returns {ILedgerEntry[]}
   */
  private getBillGLEntries = (): ILedgerEntry[] => {
    const payableEntry = this.billPayableEntry;

    const itemsEntries = this.bill.entries.map((entry, index) =>
      this.getBillItemEntry(entry, index),
    );
    const landedCostEntries = this.landedCostLedgerEntries.map(
      (landedCost, index) => this.getBillLandedCostEntry(landedCost, index),
    );

    return [
      payableEntry,
      ...itemsEntries,
      ...landedCostEntries,
      ...this.getBillTaxEntries(),
      this.purchaseDiscountEntry,
      this.adjustmentEntry,
    ];
  };

  /**
   * Retrieves the given bill ledger.
   * @returns {Ledger}
   */
  public getBillLedger = () => {
    const entries = this.getBillGLEntries();

    return new Ledger(entries);
  };
}
