import { bignumber } from 'mathjs';
import { ILedgerEntry } from '@/modules/Ledger/types/Ledger.types';
import { AccountNormal } from '@/interfaces/Account';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { PaymentReceived } from '../models/PaymentReceived';
import { PaymentReceivedEntry } from '../models/PaymentReceivedEntry';
import { increment } from '@/utils/increment';

/**
 * Aggregated cost of a single invoice item retrieved from the inventory
 * cost lots of the sale invoice.
 */
export interface IInvoiceItemCost {
  itemId: number;
  cost: number;
  costAccountId: number;
  inventoryAccountId: number;
  description?: string | null;
}

/**
 * Records the cash basis cost (COGS) journal entries of the payment received.
 * The cash basis recognizes the cost of goods sold of the associated
 * invoice(s) once the payment is received instead of the invoice date.
 *
 * The entries mirror the cost composition of the invoice (the cost of goods
 * sold accounts and the inventory accounts) scaled by the paid proportion
 * of the invoice.
 */
export class PaymentReceivedCostCashGL {
  private readonly paymentReceived: PaymentReceived;
  private invoicesItemCosts: Record<number, IInvoiceItemCost[]> = {};

  /**
   * Constructor method.
   * @param {PaymentReceived} paymentReceived - Payment received.
   * @param paidBefore - Amount already paid on the invoice before each entry, keyed by entry ID.
   */
  constructor(
    paymentReceived: PaymentReceived,
    private readonly paidBefore = new Map<number, number>(),
  ) {
    this.paymentReceived = paymentReceived;
  }

  /**
   * Sets the aggregated item costs of the associated invoices.
   * @param {Record<number, IInvoiceItemCost[]>} invoicesItemCosts
   * @returns {PaymentReceivedCostCashGL}
   */
  setInvoicesItemCosts(invoicesItemCosts: Record<number, IInvoiceItemCost[]>) {
    this.invoicesItemCosts = invoicesItemCosts ?? {};
    return this;
  }

  /**
   * Retrieves the common journal entry of the cash basis cost entries.
   */
  private get costEntriesCommonEntry() {
    return {
      credit: 0,
      debit: 0,

      currencyCode: this.paymentReceived.currencyCode,
      exchangeRate: this.paymentReceived.exchangeRate,

      transactionId: this.paymentReceived.id,
      transactionType: 'PaymentReceive',

      transactionNumber: this.paymentReceived.paymentReceiveNo,
      referenceNumber: this.paymentReceived.referenceNo,

      date: this.paymentReceived.paymentDate,
      userId: this.paymentReceived.userId,
      createdAt: this.paymentReceived.createdAt,

      branchId: this.paymentReceived.branchId,

      indexGroup: 60,
      basis: AccountingBasis.Cash,
      costable: true,
    };
  }

  /**
   * Rounds the cumulative share of an item's cost at ledger precision.
   * Both amounts are in invoice currency so exchange gains and losses
   * cannot change the cost of the issued stock.
   */
  private cumulativeCost(cost: number, paid: number, total: number) {
    return bignumber(cost)
      .times(Math.min(paid, total))
      .div(total)
      .toDecimalPlaces(3);
  }

  /**
   * Retrieves the cash basis cost entries of the given payment entry
   * (invoice allocation).
   * -----
   * - Cost of goods sold -> Debit -> YYYY
   *    - Inventory assets -> Credit -> YYYY
   * -----
   * @param {PaymentReceivedEntry} entry - Payment received entry.
   * @returns {ILedgerEntry[]}
   */
  private getPaymentEntryCostEntries = (
    entry: PaymentReceivedEntry,
  ): ILedgerEntry[] => {
    const total = entry.invoice?.total ?? 0;
    const itemCosts = this.invoicesItemCosts[entry.invoiceId] || [];

    if (total <= 0 || entry.paymentAmount <= 0 || itemCosts.length === 0) {
      return [];
    }
    const paid = this.paidBefore.get(entry.id) ?? 0;
    const paidAfter = bignumber(paid).plus(entry.paymentAmount).toNumber();
    const commonEntry = this.costEntriesCommonEntry;
    const getIndexIncrement = increment(0);

    return itemCosts.flatMap((itemCost) => {
      const before = this.cumulativeCost(itemCost.cost, paid, total);
      const after = this.cumulativeCost(itemCost.cost, paidAfter, total);
      const cost = after.minus(before).toNumber();

      // XXX Debit - Cost account.
      const costEntry = {
        ...commonEntry,
        debit: cost,
        accountId: itemCost.costAccountId,
        accountNormal: AccountNormal.DEBIT,
        itemId: itemCost.itemId,
        note: itemCost.description || null,
        index: getIndexIncrement(),
      };
      // XXX Credit - Inventory account.
      const inventoryEntry = {
        ...commonEntry,
        credit: cost,
        accountId: itemCost.inventoryAccountId,
        accountNormal: AccountNormal.DEBIT,
        itemId: itemCost.itemId,
        note: itemCost.description || null,
        index: getIndexIncrement(),
      };
      return [costEntry, inventoryEntry];
    });
  };

  /**
   * Retrieves the payment received cash basis cost GL entries.
   * @returns {ILedgerEntry[]}
   */
  public GLEntries(): ILedgerEntry[] {
    return (this.paymentReceived.entries || []).flatMap(
      this.getPaymentEntryCostEntries,
    );
  }
}
