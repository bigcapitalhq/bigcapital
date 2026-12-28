import type { Ability } from '@casl/ability';
import { ConflictException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import * as moment from 'moment';
import { events } from '@/common/events/events';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { CreditNoteAction } from '../CreditNotes/types/CreditNotes.types';
import { InventoryTransaction } from '../InventoryCost/models/InventoryTransaction';
import { DeletePaymentReceivedService } from '../PaymentReceived/commands/DeletePaymentReceived.service';
import { PaymentReceived } from '../PaymentReceived/models/PaymentReceived';
import { PaymentReceivedEntry } from '../PaymentReceived/models/PaymentReceivedEntry';
import { PaymentReceiveAction } from '../PaymentReceived/types/PaymentReceived.types';
import { AbilitySubject } from '../Roles/Roles.types';
import { DeleteSaleInvoice } from '../SaleInvoices/commands/DeleteSaleInvoice.service';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { SaleInvoiceAction } from '../SaleInvoices/SaleInvoice.types';
import { TaxRateTransaction } from '../TaxRates/models/TaxRateTransaction.model';
import { ItemEntry } from '../TransactionItemEntry/models/ItemEntry';
import type { ChannelConnector } from './ChannelConnector';
import {
  fingerprint,
  matchesPostedSale,
  type ChannelContext,
  type OrderSnapshot,
} from './ChannelOrderPreview';
import { paymentReference } from './ChannelPayments';
import {
  ChannelRefundService,
  type OriginalSale,
} from './ChannelRefund.service';
import type { RefundLink } from './ChannelRefunds';
import { ChannelUndoRefundsService } from './ChannelUndoRefunds.service';
import type { SalesChannel } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import type { SalesChannelRefund } from './models/SalesChannelRefund';

type Posting = Pick<SalesChannelRecord, 'invoiceId' | 'paymentId'>;

/**
 * Require native deletion permissions only for the documents this order created.
 */
export function canUndoPosting(
  ability: Ability,
  claims: Pick<SalesChannelRefund, 'refundPaymentId'>[],
): boolean {
  if (
    !ability.can(SaleInvoiceAction.Delete, AbilitySubject.SaleInvoice) ||
    !ability.can(PaymentReceiveAction.Delete, AbilitySubject.PaymentReceive)
  )
    return false;
  if (!claims.length) return true;
  if (!ability.can(CreditNoteAction.Delete, AbilitySubject.CreditNote))
    return false;
  for (const claim of claims)
    if (
      claim.refundPaymentId &&
      !ability.can(CreditNoteAction.Refund, AbilitySubject.CreditNote)
    )
      return false;
  return true;
}

/**
 * Explain known blockers without running native deletion queries for each register row.
 */
export function undoAvailability(
  ability: Ability,
  store: SalesChannel,
  row: SalesChannelRecord,
  claims: RefundLink[],
  blockedReason?: string,
) {
  if (!canUndoPosting(ability, claims)) return {};
  if (store.status !== 'connected' || !store.credentials)
    return { undoBlockedReason: 'Connect or resume the store first.' };
  if (blockedReason) return { undoBlockedReason: blockedReason };
  if (!row.invoiceId || !row.paymentId || !row.paymentClaim)
    return {
      undoBlockedReason:
        'Review the original sale, invoice and payment before undoing this posting.',
    };
  return { canUndo: true };
}

/** Identify an undo in the audit log even after the original links have been cleared. */
export interface ChannelPostingUndone {
  trx: Knex.Transaction;
  recordId: number;
  metadata: {
    channelId: number;
    orderId: string;
    postedBy: number;
    invoiceId: number;
    paymentId: number;
    refunds: Pick<
      SalesChannelRefund,
      'refundId' | 'creditNoteId' | 'refundPaymentId'
    >[];
  };
}

@Injectable()
export class ChannelUndoService {
  /**
   * Reverse native documents inside the transaction holding the order lock.
   */
  constructor(
    private readonly refunds: ChannelRefundService,
    private readonly undoRefunds: ChannelUndoRefundsService,
    private readonly payments: DeletePaymentReceivedService,
    private readonly invoices: DeleteSaleInvoice,
    private readonly publisher: EventEmitter2,
  ) {}

  /**
   * Capture persisted financial fields so later mapping changes do not mask local edits.
   */
  async documentHash(trx: Knex.Transaction, { invoiceId, paymentId }: Posting) {
    const payment = await PaymentReceived.query(trx)
      .select(
        'customerId',
        'paymentDate',
        'paymentReceiveNo',
        'referenceNo',
        'amount',
        'currencyCode',
        'exchangeRate',
        'depositAccountId',
        'branchId',
      )
      .findById(paymentId)
      .forUpdate();
    const invoice = await SaleInvoice.query(trx)
      .select(
        'customerId',
        'invoiceDate',
        'dueDate',
        'invoiceNo',
        'referenceNo',
        'balance',
        'paymentAmount',
        'taxAmountWithheld',
        'exchangeRate',
        'currencyCode',
        'branchId',
        'warehouseId',
        'discount',
        'adjustment',
        'isInclusiveTax',
        'creditedAmount',
        'writtenoffAmount',
        'writtenoffAt',
      )
      .findById(invoiceId)
      .forUpdate();
    const allocations = await PaymentReceivedEntry.query(trx)
      .where('paymentReceiveId', paymentId)
      .orWhere('invoiceId', invoiceId)
      .forUpdate();
    if (
      !invoice ||
      !payment ||
      invoice.writtenoffAt ||
      invoice.writtenoffAmount ||
      invoice.creditedAmount ||
      allocations.length !== 1 ||
      allocations[0].invoiceId !== invoiceId ||
      allocations[0].paymentReceiveId !== paymentId ||
      allocations[0].paymentAmount !== payment.amount
    )
      throw new ConflictException(
        'Check the original invoice and its payment allocations.',
      );
    const entries = await ItemEntry.query(trx)
      .where({ referenceType: 'SaleInvoice', referenceId: invoiceId })
      .select(
        'index',
        'itemId',
        'quantity',
        'rate',
        'sellAccountId',
        'description',
        'discount',
        'taxRateId',
        'taxRate',
        'isInclusiveTax',
        'warehouseId',
        'batchId',
      )
      .orderBy('index')
      .forUpdate();
    return fingerprint(
      invoiceId,
      paymentId,
      payment.$toDatabaseJson(),
      invoice.$toDatabaseJson(),
      entries.map(
        /**
         * Exclude virtual totals and unrelated timestamps.
         */
        (line) => line.$toDatabaseJson(),
      ),
    );
  }

  /**
   * Validate the source, exclusive ownership and native documents before releasing any claims.
   */
  async undo(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    claims: SalesChannelRefund[],
    connector: ChannelConnector,
    context: ChannelContext,
  ) {
    const { invoiceId, paymentId, channelId, orderId } = row;
    const reference = connector.invoiceReference(channelId, orderId);
    if (
      !invoiceId ||
      !paymentId ||
      row.excluded ||
      order.issues.length ||
      order.orderId !== orderId ||
      order.currency !== context.currency ||
      order.timezone !== context.timezone ||
      !matchesPostedSale(order, row.postedHash) ||
      row.paymentClaim !==
        connector.transactionClaim(paymentReference(order, reference))
    )
      throw new ConflictException(
        'Review the original sale and its linked documents before undoing this posting.',
      );

    const shared = await SalesChannelRecord.query(trx)
      .select('id')
      .whereNot('id', row.id)
      .where(
        /**
         * Check all channels, including records outside the current preview.
         */
        (query) => query.where({ invoiceId }).orWhere({ paymentId }),
      )
      .forUpdate()
      .first();
    if (shared)
      throw new ConflictException(
        'Another order links to this invoice or payment.',
      );

    const hash = await this.documentHash(trx, row);
    if (row.postedDocumentHash && row.postedDocumentHash !== hash)
      throw new ConflictException(
        'The original invoice or payment changed. Review both documents.',
      );
    const original = await this.refunds.originalSale(
      trx,
      row,
      order,
      reference,
    );
    if (!row.postedDocumentHash)
      await this.checkLegacyPosting(trx, row, order, original, context);

    await this.undoRefunds.undo(trx, row, order, reference, original, claims);
    await this.payments.deletePaymentReceive(paymentId, trx);
    await this.invoices.deleteSaleInvoice(invoiceId, trx);
    await this.verifyRemoval(trx, invoiceId, paymentId);
    await this.publisher.emitAsync(events.salesChannel.onPostingUndone, {
      trx,
      recordId: row.id,
      metadata: {
        channelId,
        orderId,
        postedBy: row.actionBy,
        invoiceId,
        paymentId,
        refunds: claims.map(
          /**
           * Retain only the original references, without storing buyer information.
           */
          ({ refundId, creditNoteId, refundPaymentId }) => ({
            refundId,
            creditNoteId,
            refundPaymentId,
          }),
        ),
      },
    } satisfies ChannelPostingUndone);
  }

  /**
   * Verify pre-migration documents only when the original mappings still explain them.
   */
  private async checkLegacyPosting(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    original: OriginalSale,
    { mappings }: ChannelContext,
  ) {
    const snapshot: OrderSnapshot = JSON.parse(row.snapshot);
    const gateway = mappings?.gateways.find(
      /**
       * Resolve the exact payment method used by this order.
       */
      (entry) => entry.method === order.method,
    );
    const invoice = await SaleInvoice.query(trx)
      .findById(row.invoiceId)
      .forUpdate();
    const payment = await PaymentReceived.query(trx)
      .findById(row.paymentId)
      .forUpdate();
    if (
      !mappings ||
      (snapshot.customerId ?? mappings.customerId) !== original.customerId ||
      (mappings.branchId ?? null) !== (original.branchId ?? null) ||
      payment.branchId !== invoice.branchId ||
      original.clearingAccountId !== gateway?.clearingAccountId ||
      moment(invoice.invoiceDate).format('YYYY-MM-DD') !== order.date ||
      moment(invoice.dueDate).format('YYYY-MM-DD') !== order.date ||
      moment(payment.paymentDate).format('YYYY-MM-DD') !== order.date ||
      invoice.exchangeRate !== 1 ||
      payment.exchangeRate !== 1 ||
      invoice.isInclusiveTax ||
      invoice.discount ||
      invoice.adjustment
    )
      throw new ConflictException(
        'The original posting no longer matches this store’s settings.',
      );
    for (const [index, line] of order.lines.entries()) {
      const income =
        line.kind === 'product'
          ? mappings.salesAccountId
          : line.kind === 'shipping'
            ? mappings.shippingAccountId
            : mappings.feeAccountId;
      const tax = mappings.taxes.find(
        /**
         * Compare the mapped tax identity as well as the original percentage.
         */
        (entry) => entry.rateId === line.rateId,
      );
      const entry = original.entries[index];
      if (
        entry.sellAccountId !== income ||
        (entry.taxRateId ?? null) !== (tax?.taxRateId ?? null)
      )
        throw new ConflictException(
          'Check the original invoice accounts and taxes.',
        );
    }
  }

  /**
   * Abort the whole reversal if a native subscriber left financial or stock records behind.
   */
  private async verifyRemoval(
    trx: Knex.Transaction,
    invoiceId: number,
    paymentId: number,
  ) {
    const ledger = await AccountTransaction.query(trx)
      .select('id')
      .where({ referenceType: 'SaleInvoice', referenceId: invoiceId })
      .orWhere({ referenceType: 'PaymentReceive', referenceId: paymentId })
      .forUpdate()
      .first();
    const tax = await TaxRateTransaction.query(trx)
      .select('id')
      .where({ referenceType: 'SaleInvoice', referenceId: invoiceId })
      .forUpdate()
      .first();
    const stock = await InventoryTransaction.query(trx)
      .select('id')
      .where({ transactionType: 'SaleInvoice', transactionId: invoiceId })
      .forUpdate()
      .first();
    if (ledger || tax || stock)
      throw new ConflictException(
        'The accounting or inventory entries could not be reversed.',
      );
  }
}
