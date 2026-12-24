import { bignumber, type BigNumber } from 'mathjs';
import * as moment from 'moment';
import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { chain, groupBy, isEqual, map, mapValues, sumBy, uniq } from 'lodash';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { InventoryCostLotTracker } from '@/modules/InventoryCost/models/InventoryCostLotTracker';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { ILedgerEntry } from '@/modules/Ledger/types/Ledger.types';
import { Ledger } from '@/modules/Ledger/Ledger';
import { SalesTransactionLockingGuard } from '@/modules/TransactionsLocking/guards/SalesTransactionLockingGuard';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { PaymentReceivedEntry } from '../models/PaymentReceivedEntry';
import { PaymentReceived } from '../models/PaymentReceived';
import {
  IInvoiceItemCost,
  PaymentReceivedCostCashGL,
} from './PaymentReceivedCostCashGL';

/**
 * Group of inventory cost lots that belong to the same invoice item and
 * cost account.
 */
interface IInvoiceItemCostGroup {
  invoiceId: number;
  itemCost: IInvoiceItemCost;
}

@Injectable()
export class PaymentReceivedCostGLEntries {
  constructor(
    private readonly ledgerStorage: LedgerStorageService,

    @Inject(PaymentReceived.name)
    private readonly paymentReceivedModel: TenantModelProxy<
      typeof PaymentReceived
    >,

    @Inject(InventoryCostLotTracker.name)
    private readonly inventoryCostLotTracker: TenantModelProxy<
      typeof InventoryCostLotTracker
    >,

    @Inject(PaymentReceivedEntry.name)
    private readonly paymentEntryModel: TenantModelProxy<
      typeof PaymentReceivedEntry
    >,

    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    private readonly salesLockingGuard: SalesTransactionLockingGuard,
  ) {}

  /**
   * Retrieves the aggregated item costs of the given sale invoices from
   * the inventory cost lots.
   * @param {number[]} invoicesIds - Sale invoices ids.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<Record<number, IInvoiceItemCost[]>>}
   */
  public getInvoicesItemCosts = async (
    invoicesIds: number[],
    trx?: Knex.Transaction,
  ): Promise<Record<number, IInvoiceItemCost[]>> => {
    if (invoicesIds.length === 0) {
      return {};
    }
    const inventoryCostLots = await this.inventoryCostLotTracker()
      .query(trx)
      .where('direction', 'OUT')
      .where('transaction_type', 'SaleInvoice')
      .whereIn('transaction_id', uniq(invoicesIds))
      .where('cost', '>', 0)
      .withGraphFetched('item')
      .withGraphFetched('itemEntry');

    return this.groupItemCostsByInvoice(
      this.getItemCostGroups(inventoryCostLots),
    );
  };

  /**
   * Retrieves the group key of the given inventory cost lot. The cost lots
   * that belong to the same invoice item and cost account are grouped.
   * @param {InventoryCostLotTracker} costLot - Inventory cost lot.
   * @returns {string}
   */
  private getCostLotGroupKey = (costLot: InventoryCostLotTracker): string => {
    const costAccountId = costLot.costAccountId || costLot.item.costAccountId;

    return `${costLot.transactionId}:${costLot.itemId}:${costAccountId}`;
  };

  /**
   * Merges the given inventory cost lots into a single invoice item cost.
   * @param {InventoryCostLotTracker[]} costLots - Inventory cost lots.
   * @returns {IInvoiceItemCostGroup}
   */
  private mergeCostLots = (
    costLots: InventoryCostLotTracker[],
  ): IInvoiceItemCostGroup => {
    const [firstCostLot] = costLots;
    const costAccountId =
      firstCostLot.costAccountId || firstCostLot.item.costAccountId;

    return {
      invoiceId: firstCostLot.transactionId,
      itemCost: {
        itemId: firstCostLot.itemId,
        cost: sumBy(costLots, 'cost'),
        costAccountId,
        inventoryAccountId: firstCostLot.item.inventoryAccountId,
        description: firstCostLot.itemEntry?.description || null,
      },
    };
  };

  /**
   * Groups the given inventory cost lots by invoice, item and cost account.
   * @param {InventoryCostLotTracker[]} costLots - Inventory cost lots.
   * @returns {IInvoiceItemCostGroup[]}
   */
  private getItemCostGroups = (
    costLots: InventoryCostLotTracker[],
  ): IInvoiceItemCostGroup[] => {
    return chain(costLots)
      .filter((costLot) => Boolean(costLot.item))
      .groupBy(this.getCostLotGroupKey)
      .map(this.mergeCostLots)
      .value();
  };

  /**
   * Groups the given invoice item costs by invoice id.
   * @param {IInvoiceItemCostGroup[]} itemCostGroups - Invoice item cost groups.
   * @returns {Record<number, IInvoiceItemCost[]>}
   */
  private groupItemCostsByInvoice = (
    itemCostGroups: IInvoiceItemCostGroup[],
  ): Record<number, IInvoiceItemCost[]> => {
    return mapValues(groupBy(itemCostGroups, 'invoiceId'), (groups) =>
      groups.map(({ itemCost }) => itemCost),
    );
  };

  /**
   * Retrieves the cash basis cost ledger of the given payment received.
   * @param {PaymentReceived} paymentReceive - Payment received.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<Ledger>}
   */
  public getPaymentCostLedger = async (
    paymentReceive: PaymentReceived,
    trx?: Knex.Transaction,
  ): Promise<Ledger> => {
    return this.getPaymentsCostLedger([paymentReceive], trx);
  };

  /** Replaces only the cost postings of later receipts sharing a changed invoice. */
  public async refreshLaterCosts(
    oldPayment: PaymentReceived,
    payment: PaymentReceived | null,
    trx: Knex.Transaction,
  ) {
    const changes = new Map<number, BigNumber>();
    for (const { invoiceId, paymentAmount } of oldPayment.entries) {
      const amount = changes.get(invoiceId) ?? bignumber(0);
      changes.set(invoiceId, amount.minus(paymentAmount));
    }
    for (const { invoiceId, paymentAmount } of payment?.entries ?? []) {
      const amount = changes.get(invoiceId) ?? bignumber(0);
      changes.set(invoiceId, amount.plus(paymentAmount));
    }
    const affected: number[] = [];
    for (const [id, change] of changes) {
      if (!change.isZero()) affected.push(id);
    }
    if (!affected.length) return;

    const laterIds = this.paymentEntryModel()
      .query(trx)
      .select('payment_receive_id')
      .whereIn('invoice_id', affected)
      .where('payment_receive_id', '>', oldPayment.id);
    const payments = await this.paymentReceivedModel()
      .query(trx)
      .whereIn('id', laterIds)
      .withGraphFetched('entries.invoice');
    if (!payments.length) return;

    const rows = await this.accountTransactionModel()
      .query(trx)
      .where('reference_type', 'PaymentReceive')
      .whereIn('reference_id', map(payments, 'id'))
      .where('costable', true)
      .forUpdate()
      .withGraphFetched('account');
    const ledger = await this.getPaymentsCostLedger(payments, trx);
    const stored = groupBy(rows, 'referenceId');
    const calculated = groupBy(ledger.getEntries(), 'transactionId');
    const removed: AccountTransaction[] = [];
    const added: ILedgerEntry[] = [];

    for (const receipt of payments) {
      const before = stored[receipt.id] ?? [];
      const after = calculated[receipt.id] ?? [];
      if (
        isEqual(before.map(this.costKey).sort(), after.map(this.costKey).sort())
      ) {
        continue;
      }
      await this.salesLockingGuard.transactionLockingGuard(receipt.paymentDate);
      removed.push(...before);
      added.push(...after);
    }
    if (removed.length) {
      await this.ledgerStorage.delete(
        Ledger.fromTransactions(removed).reverse(),
        trx,
      );
    }
    if (added.length) await this.ledgerStorage.commit(new Ledger(added), trx);
  }

  /** Compares cost postings independently of row order and database IDs. */
  private costKey({
    accountId,
    itemId,
    debit,
    credit,
  }: Pick<ILedgerEntry, 'accountId' | 'itemId' | 'debit' | 'credit'>) {
    return [accountId, itemId, Number(debit), Number(credit)].join(':');
  }

  /**
   * Writes the cash basis cost entries of the payments received from the
   * given starting date. Runs once the inventory cost lots are written,
   * since the cash basis cost entries mirror the invoice costs scaled by
   * the paid proportion of each invoice.
   * @param {Date} startingDate - Starting date.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<void>}
   */
  public writePaymentsCostGLEntries = async (
    startingDate: Date,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    // Retrieves the payments received from the given starting date.
    const payments = await this.paymentReceivedModel()
      .query(trx)
      .where('payment_date', '>=', moment(startingDate).format('YYYY-MM-DD'))
      .withGraphFetched('entries.invoice');

    await this.commitPaymentsCost(payments, trx);
  };

  /** Includes earlier allocations even when only a later payment is being rebuilt. */
  private async getPaymentsCostLedger(
    payments: PaymentReceived[],
    trx?: Knex.Transaction,
  ) {
    const invoicesIds = uniq(
      payments.flatMap((payment) =>
        (payment.entries || []).map((entry) => entry.invoiceId),
      ),
    );
    const invoicesItemCosts = await this.getInvoicesItemCosts(invoicesIds, trx);
    if (!Object.keys(invoicesItemCosts).length) return new Ledger([]);

    const allocations = await this.paymentEntryModel()
      .query(trx)
      .whereIn('invoice_id', invoicesIds)
      .orderBy(['payment_receive_id', 'id']);
    const paidBefore = new Map<number, number>();
    const paidByInvoice = new Map<number, number>();
    for (const entry of allocations) {
      const paid = paidByInvoice.get(entry.invoiceId) ?? 0;
      paidBefore.set(entry.id, paid);
      paidByInvoice.set(
        entry.invoiceId,
        bignumber(paid).plus(entry.paymentAmount).toNumber(),
      );
    }

    return new Ledger(
      payments.flatMap((payment) =>
        new PaymentReceivedCostCashGL(payment, paidBefore)
          .setInvoicesItemCosts(invoicesItemCosts)
          .GLEntries(),
      ),
    );
  }

  /** Writes the selected receipts using their full allocation history. */
  private async commitPaymentsCost(
    payments: PaymentReceived[],
    trx?: Knex.Transaction,
  ) {
    const ledger = await this.getPaymentsCostLedger(payments, trx);
    if (!ledger.getEntries().length) return;
    // Commit the ledger entries to the storage.
    await this.ledgerStorage.commit(ledger, trx);
  }
}
