import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { groupBy, keyBy } from 'lodash';
import * as moment from 'moment';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { MatchedBankTransaction } from '../BankingMatching/models/MatchedBankTransaction';
import { DeleteRefundCreditNoteService } from '../CreditNoteRefunds/commands/DeleteRefundCreditNote.service';
import { RefundCreditNote } from '../CreditNoteRefunds/models/RefundCreditNote';
import { DeleteCreditNoteService } from '../CreditNotes/commands/DeleteCreditNote.service';
import { CreditNote } from '../CreditNotes/models/CreditNote';
import { CreditNoteAppliedInvoice } from '../CreditNotesApplyInvoice/models/CreditNoteAppliedInvoice';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { ItemEntry } from '../TransactionItemEntry/models/ItemEntry';
import type { ChannelRules } from './ChannelConnector';
import type { ChannelRefund, OrderSnapshot } from './ChannelOrderPreview';
import {
  ChannelRefundService,
  type OriginalSale,
} from './ChannelRefund.service';
import { validateRefunds } from './ChannelRefunds';
import type { SalesChannelRecord } from './models/SalesChannelRecord';
import { SalesChannelRefund } from './models/SalesChannelRefund';

interface ReviewedRefund {
  order: OrderSnapshot;
  original: OriginalSale;
  claim: SalesChannelRefund;
  refund: ChannelRefund;
  reference: string;
}

@Injectable()
export class ChannelUndoRefundsService {
  /**
   * Reuses the original posting checks and the native deletion commands.
   */
  constructor(
    private readonly refunds: ChannelRefundService,
    private readonly payments: DeleteRefundCreditNoteService,
    private readonly credits: DeleteCreditNoteService,

    @Inject(CreditNote.name)
    private readonly creditNoteModel: TenantModelProxy<typeof CreditNote>,

    @Inject(ItemEntry.name)
    private readonly itemEntryModel: TenantModelProxy<typeof ItemEntry>,

    @Inject(RefundCreditNote.name)
    private readonly refundCreditNoteModel: TenantModelProxy<
      typeof RefundCreditNote
    >,

    @Inject(CreditNoteAppliedInvoice.name)
    private readonly creditNoteAppliedInvoiceModel: TenantModelProxy<
      typeof CreditNoteAppliedInvoice
    >,

    @Inject(MatchedBankTransaction.name)
    private readonly matchedBankTransactionModel: TenantModelProxy<
      typeof MatchedBankTransaction
    >,

    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(SalesChannelRefund.name)
    private readonly salesChannelRefundModel: TenantModelProxy<
      typeof SalesChannelRefund
    >,
  ) {}

  /**
   * Undo only the locked refund claims for this order, leaving unposted store refunds untouched.
   */
  async undo(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    reference: string,
    original: OriginalSale,
    claims: SalesChannelRefund[],
    rules: ChannelRules,
  ): Promise<void> {
    if (!claims.length) return;
    validateRefunds(order, claims, rules);
    const refunds = new Map<string, ChannelRefund>();
    for (const refund of order.refunds) refunds.set(refund.id, refund);
    const creditIds: number[] = [];
    const paymentIds: number[] = [];
    const references: [string, number][] = [];
    for (const claim of claims) {
      if (claim.channelId !== row.channelId || claim.recordId !== row.id)
        throw new ConflictException('Check the original refund links.');
      creditIds.push(claim.creditNoteId);
      references.push(['CreditNote', claim.creditNoteId]);
      if (claim.refundPaymentId) {
        paymentIds.push(claim.refundPaymentId);
        references.push(['RefundCreditNote', claim.refundPaymentId]);
      }
    }

    const credits = await this.creditNoteModel()
      .query(trx)
      .findByIds(creditIds)
      .orderBy('id')
      .forUpdate();
    const byId = keyBy(credits, 'id');
    const entries = await this.itemEntryModel()
      .query(trx)
      .where('referenceType', 'CreditNote')
      .whereIn('referenceId', creditIds.map(String))
      .orderBy('index')
      .forUpdate();
    const lines = groupBy(entries, 'referenceId');
    // Read all payments on the credits so an extra manual refund cannot be removed.
    const payments = await this.refundCreditNoteModel()
      .query(trx)
      .whereIn('creditNoteId', creditIds)
      .orderBy('id')
      .forUpdate();
    const returned = groupBy(payments, 'creditNoteId');
    const applied = await this.creditNoteAppliedInvoiceModel()
      .query(trx)
      .select('id')
      .whereIn('creditNoteId', creditIds)
      .forUpdate()
      .first();
    if (applied)
      throw new ConflictException(
        'Remove the credit note application before undoing this sale.',
      );
    const matched = await this.matchedBankTransactionModel()
      .query(trx)
      .select('id')
      .whereInComposite(['referenceType', 'referenceId'], references)
      .forUpdate()
      .first();
    if (matched)
      throw new ConflictException(
        'Unmatch the bank transaction before undoing this refund.',
      );

    for (const claim of claims) {
      const refund = refunds.get(claim.refundId);
      const reviewed = {
        order,
        original,
        claim,
        refund,
        reference: reference + ' refund #' + claim.refundId,
      };
      this.checkCredit(
        reviewed,
        byId[claim.creditNoteId],
        lines[claim.creditNoteId] ?? [],
      );
      this.checkPayment(reviewed, returned[claim.creditNoteId] ?? []);
      await this.refunds.verifyLedger(
        trx,
        'CreditNote',
        claim.creditNoteId,
        refund.amount,
      );
      if (claim.refundPaymentId)
        await this.refunds.verifyLedger(
          trx,
          'RefundCreditNote',
          claim.refundPaymentId,
          refund.amount,
        );
    }

    // Native credit deletion requires the returned payments to be removed first.
    for (const id of paymentIds)
      await this.payments.deleteCreditNoteRefund(id, trx);
    for (const id of creditIds) await this.credits.deleteCreditNote(id, trx);
    const outstanding = await this.accountTransactionModel()
      .query(trx)
      .select('id')
      .whereInComposite(['referenceType', 'referenceId'], references)
      .forUpdate()
      .first();
    if (outstanding)
      throw new ConflictException('The refund ledger could not be reversed.');
    const removed = await this.salesChannelRefundModel()
      .query(trx)
      .where({ channelId: row.channelId, recordId: row.id })
      .whereIn('creditNoteId', creditIds)
      .delete();
    if (removed !== claims.length)
      throw new ConflictException(
        'The refund links changed. Refresh the order.',
      );
  }

  /**
   * Match the imported financial lines to the original invoice accounts and taxes.
   */
  private checkCredit(
    { order, original, claim, refund, reference }: ReviewedRefund,
    credit: CreditNote | undefined,
    entries: ItemEntry[],
  ) {
    if (
      !credit?.openedAt ||
      credit.referenceNo !== reference ||
      moment(credit.creditNoteDate).format('YYYY-MM-DD') !== refund.date ||
      credit.customerId !== original.customerId ||
      credit.branchId !== original.branchId ||
      credit.currencyCode !== order.currency ||
      credit.exchangeRate !== 1 ||
      credit.amount !== refund.amount ||
      credit.refundedAmount !== (claim.refundPaymentId ? refund.amount : 0) ||
      credit.invoicesAmount ||
      credit.discount ||
      credit.adjustment ||
      entries.length !== refund.lines.length
    )
      throw new ConflictException(
        'The linked credit was changed, used or removed. Review it before undoing this sale.',
      );
    for (const [index, entry] of entries.entries()) {
      const { lineIndex, amount } = refund.lines[index];
      const line = original.entries[lineIndex];
      if (
        entry.index !== index + 1 ||
        entry.itemId != null ||
        entry.description !== order.lines[lineIndex].description ||
        entry.quantity !== 1 ||
        entry.rate !== amount ||
        entry.discount ||
        entry.isInclusiveTax ||
        entry.sellAccountId !== line.sellAccountId ||
        entry.taxRateId !== line.taxRateId ||
        (entry.taxRate ?? 0) !== (original.rates.get(line.taxRateId) ?? 0)
      )
        throw new ConflictException(
          'The original credit lines or taxes changed.',
        );
    }
  }

  /**
   * Check both gateway returns and manually confirmed payments against the saved return date.
   */
  private checkPayment(
    { order, original, claim, refund, reference }: ReviewedRefund,
    payments: RefundCreditNote[],
  ) {
    // An open manual credit has neither a return date nor a local payment.
    if (!claim.refundPaymentId && !claim.paymentDate && !payments.length)
      return;
    const [payment] = payments;
    if (
      payments.length !== 1 ||
      payment.id !== claim.refundPaymentId ||
      payment.referenceNo !== reference ||
      payment.fromAccountId !== original.clearingAccountId ||
      payment.branchId !== original.branchId ||
      payment.amount !== refund.amount ||
      payment.currencyCode !== order.currency ||
      payment.exchangeRate !== 1 ||
      !claim.paymentDate ||
      claim.paymentDate < refund.date ||
      moment(payment.date).format('YYYY-MM-DD') !== claim.paymentDate
    )
      throw new ConflictException(
        'The linked refund payment changed or is missing. Review it before undoing this sale.',
      );
  }
}
