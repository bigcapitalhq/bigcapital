import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { bignumber } from 'mathjs';
import * as moment from 'moment-timezone';
import { ClsService } from 'nestjs-cls';
import { events } from '@/common/events/events';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '../Accounts/models/Account.model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { CreateCreditNoteService } from '../CreditNotes/commands/CreateCreditNote.service';
import { CreditNote } from '../CreditNotes/models/CreditNote';
import type { ICreditNoteEditingPayload } from '../CreditNotes/types/CreditNotes.types';
import { CreateRefundCreditNoteService } from '../CreditNoteRefunds/commands/CreateRefundCreditNote.service';
import { RefundCreditNote } from '../CreditNoteRefunds/models/RefundCreditNote';
import type { PaymentReceived } from '../PaymentReceived/models/PaymentReceived';
import { PaymentReceivedEntry } from '../PaymentReceived/models/PaymentReceivedEntry';
import type { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { ItemEntry } from '../TransactionItemEntry/models/ItemEntry';
import type { ChannelConnector, ChannelRules } from './ChannelConnector';
import { currencyDecimals } from './ChannelMoney';
import {
  matchesPostedSale,
  type OrderSnapshot,
  type ChannelRefund,
} from './ChannelOrderPreview';
import { canPostChannelLine } from './utils/ChannelPosting.utils';
import { ChannelProductService } from './ChannelProduct.service';
import { ChannelTrackingService } from './ChannelTracking.service';
import { acceptsPaymentAccount, resolvePayment } from './ChannelPayments';
import { canRefund, creditHash, validateRefunds } from './ChannelRefunds';
import { isMissingChannelSchema } from './utils/isMissingChannelSchema';
import type { SalesChannelRecord } from './models/SalesChannelRecord';
import { SalesChannelRefund } from './models/SalesChannelRefund';

type PaidInvoice = Pick<
  SaleInvoice,
  'customerId' | 'branchId' | 'balance' | 'taxAmountWithheld'
> &
  Pick<PaymentReceived, 'depositAccountId'>;

export interface OriginalSale {
  customerId: number;
  branchId?: number;
  clearingAccountId: number;
  entries: { sellAccountId: number; taxRateId?: number }[];
  rates: Map<number, number>;
}

interface RefundConfirmation {
  refundId: string;
  refundDate: string;
}

@Injectable()
export class ChannelRefundService {
  /**
   * Uses the same credit and cash commands as a user, inside the order's transaction.
   */
  constructor(
    private readonly credits: CreateCreditNoteService,
    private readonly payments: CreateRefundCreditNoteService,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly products: ChannelProductService,
    private readonly tracking: ChannelTrackingService,

    @Inject(SalesChannelRefund.name)
    private readonly salesChannelRefundModel: TenantModelProxy<
      typeof SalesChannelRefund
    >,

    @Inject(CreditNote.name)
    private readonly creditNoteModel: TenantModelProxy<typeof CreditNote>,

    @Inject(RefundCreditNote.name)
    private readonly refundCreditNoteModel: TenantModelProxy<
      typeof RefundCreditNote
    >,

    @Inject(PaymentReceivedEntry.name)
    private readonly paymentReceivedEntryModel: TenantModelProxy<
      typeof PaymentReceivedEntry
    >,

    @Inject(ItemEntry.name)
    private readonly itemEntryModel: TenantModelProxy<typeof ItemEntry>,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
  ) {}

  /**
   * Prevents native edits from replacing imported refund lines and their original taxes.
   */
  @OnEvent(events.creditNote.onEditing, { suppressErrors: false })
  async protectImportedCredit({
    oldCreditNote,
    trx,
  }: ICreditNoteEditingPayload) {
    try {
      const claim = await this.salesChannelRefundModel()
        .query(trx)
        .select('id')
        .findOne({ creditNoteId: oldCreditNote.id });
      if (claim)
        throw new ConflictException(
          'This credit note is linked to a sales channel refund. Review the refund in Sales Channels.',
        );
    } catch (error) {
      // Workspaces awaiting the refund migration have no linked credits.
      if (!isMissingChannelSchema(error)) throw error;
    }
  }

  /**
   * Returns new refund claims only while the original approver is still authorized.
   */
  async automatic(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    snapshot: OrderSnapshot,
    connector: ChannelConnector,
  ) {
    if (
      !row.actionBy ||
      snapshot.issues.length ||
      !matchesPostedSale(snapshot, row.postedHash)
    )
      return;
    return this.tracking.runAs(
      row.actionBy,
      canRefund,
      /**
       * Restrict the posting identity and native model bindings to this order.
       */
      () => this.apply(trx, row, snapshot, connector),
      trx,
    );
  }

  /**
   * Reuses existing credits, creates missing refund legs and counts newly claimed refunds.
   */
  async apply(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    connector: ChannelConnector,
    confirmation?: RefundConfirmation,
  ) {
    const actor = this.cls.get<number>('userId');
    if (!actor) throw new ForbiddenException();
    if (
      !row.invoiceId ||
      !row.paymentId ||
      row.excluded ||
      order.issues.length ||
      !matchesPostedSale(order, row.postedHash) ||
      !order.refunds?.length
    )
      throw new ConflictException(
        'Review the original sale and refund details before syncing.',
      );
    const claims = await this.salesChannelRefundModel()
      .query(trx)
      .where({ recordId: row.id, channelId: row.channelId })
      .forUpdate();
    validateRefunds(order, claims, connector.rules);
    const metadata = await this.tenancy.getTenantMetadata();
    const timezone = metadata.timezone || 'UTC';
    if (metadata.baseCurrency !== order.currency || timezone !== order.timezone)
      throw new ConflictException(
        'The organization currency or timezone changed. Sync orders again.',
      );
    const today = moment.tz(timezone).format('YYYY-MM-DD');
    if (confirmation) {
      const refund = order.refunds.find(
        /**
         * Match only the manual refund selected by the operator.
         */
        (item) => item.id === confirmation.refundId,
      );
      if (
        !refund ||
        refund.paid ||
        !moment(confirmation.refundDate, 'YYYY-MM-DD', true).isValid() ||
        confirmation.refundDate < refund.date ||
        confirmation.refundDate > today
      )
        throw new ConflictException(
          'Check the manual refund and the date funds were returned.',
        );
    }
    const reference = connector.invoiceReference(row.channelId, row.orderId);
    const original = await this.originalSale(
      trx,
      row,
      order,
      reference,
      connector.rules,
    );
    let newClaims = 0;
    for (const refund of order.refunds) {
      if (confirmation && confirmation.refundId !== refund.id) continue;
      if (
        !moment(refund.date, 'YYYY-MM-DD', true).isValid() ||
        refund.date > today
      )
        throw new ConflictException('Check the refund date.');
      const refundReference = reference + ' refund #' + refund.id;
      let claim = claims.find(
        /**
         * Match each credit by provider ID, independently of payment confirmation.
         */
        (item) => item.refundId === refund.id,
      );
      if (!claim) {
        if (confirmation)
          throw new ConflictException(
            'Sync the credit note before confirming the cash return.',
          );
        const creditNoteId = await this.issueCredit(
          trx,
          refund,
          refundReference,
          original,
          order,
        );
        claim = await this.salesChannelRefundModel()
          .query(trx)
          .insert({
            channelId: row.channelId,
            recordId: row.id,
            refundId: refund.id,
            creditHash: creditHash(refund),
            creditNoteId,
            creditBy: actor,
          });
        newClaims++;
      }
      const credit = await this.creditNoteModel()
        .query(trx)
        .select('id')
        .where({
          id: claim.creditNoteId,
          referenceNo: refundReference,
          customerId: original.customerId,
          currencyCode: order.currency,
          amount: refund.amount,
          refundedAmount: claim.refundPaymentId ? refund.amount : 0,
          invoicesAmount: 0,
        })
        .whereNotNull('openedAt')
        .forUpdate()
        .first();
      if (!credit)
        throw new ConflictException(
          'The linked credit was changed, used or removed. Review it before syncing.',
        );
      if (claim.refundPaymentId) {
        const paid = await this.refundCreditNoteModel()
          .query(trx)
          .select('id')
          .where({
            id: claim.refundPaymentId,
            creditNoteId: claim.creditNoteId,
            referenceNo: refundReference,
            fromAccountId: original.clearingAccountId,
            amount: refund.amount,
            date: claim.paymentDate,
          })
          .forUpdate()
          .first();
        if (!paid)
          throw new ConflictException(
            'Check the previously recorded refund payment.',
          );
        continue;
      }
      if (!refund.paid && !confirmation) continue;
      if (
        await this.refundCreditNoteModel()
          .query(trx)
          .select('id')
          .limit(1)
          .findOne({ referenceNo: refundReference })
      )
        throw new ConflictException(
          'This refund payment reference is already in use.',
        );
      const paymentDate = confirmation?.refundDate ?? refund.date;
      const payment = await this.payments.createCreditNoteRefund(
        claim.creditNoteId,
        {
          referenceNo: refundReference,
          description: refundReference,
          date: moment(paymentDate, 'YYYY-MM-DD', true).toDate(),
          amount: refund.amount,
          fromAccountId: original.clearingAccountId,
          branchId: original.branchId,
          exchangeRate: 1,
        },
        trx,
      );
      await this.verifyLedger(
        trx,
        'RefundCreditNote',
        payment.id,
        refund.amount,
      );
      const updated = await this.creditNoteModel()
        .query(trx)
        .select('refundedAmount')
        .findById(credit.id);
      if (updated?.refundedAmount !== refund.amount)
        throw new ConflictException(
          'The refund payment did not settle the credit note.',
        );
      await claim.$query(trx).patch({
        refundPaymentId: payment.id,
        paymentBy: actor,
        paymentDate,
      });
    }
    return newClaims;
  }

  /**
   * Reverse the original document accounts even after a change to the store mappings.
   */
  async originalSale(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    reference: string,
    rules: ChannelRules,
  ): Promise<OriginalSale> {
    const payment = resolvePayment(order, reference, rules);
    const sale = await this.paymentReceivedEntryModel()
      .query(trx)
      .alias('allocation')
      .joinRelated('[invoice, payment]')
      .where({
        'invoice.id': row.invoiceId,
        'invoice.referenceNo': reference,
        'invoice.paymentAmount': order.total,
        'invoice.currencyCode': order.currency,
        'payment.id': row.paymentId,
        'payment.amount': order.total,
        'payment.referenceNo': payment.reference,
        'payment.currencyCode': order.currency,
        'allocation.paymentAmount': order.total,
      })
      .whereColumn('invoice.customerId', 'payment.customerId')
      .whereNotNull('invoice.deliveredAt')
      .forUpdate()
      .select(
        'invoice.customerId',
        'invoice.branchId',
        'invoice.balance',
        'invoice.taxAmountWithheld',
        'payment.depositAccountId',
      )
      .limit(1)
      .first()
      .castTo<PaidInvoice>();
    if (
      !sale ||
      !bignumber(sale.balance)
        .plus(sale.taxAmountWithheld ?? 0)
        .eq(order.total) ||
      (sale.taxAmountWithheld ?? 0) !== order.tax
    )
      throw new ConflictException(
        'Review the original invoice and its payment before continuing.',
      );
    const entries = await this.itemEntryModel()
      .query(trx)
      .where({ referenceType: 'SaleInvoice', referenceId: row.invoiceId })
      .orderBy('index')
      .forUpdate();
    if (entries.length !== order.lines.length)
      throw new ConflictException('The original invoice lines changed.');
    // Only tracked invoices used product links, even if the store has since changed its preference.
    const items =
      row.postedHash !== order.financialHash
        ? await this.products.linkedItems(row.channelId, [order], 'refund', trx)
        : undefined;
    const rates = new Map<number, number>();
    const income = new Set<number>();
    for (const [index, entry] of entries.entries()) {
      const line = order.lines[index];
      const productId = line.kind === 'product' && order.productIds?.[index];
      const itemId = items && productId ? items.get(productId)?.id : null;
      const rate = order.taxRates[line.rateId] ?? 0;
      if (
        entry.itemId !== itemId ||
        entry.discount ||
        entry.isInclusiveTax ||
        entry.description !== line.description ||
        entry.quantity !== line.quantity ||
        !bignumber(entry.rate)
          .times(entry.quantity)
          .toDecimalPlaces(3)
          .eq(line.amount) ||
        !!entry.taxRateId !== !!line.rateId ||
        (entry.taxRate ?? 0) !== rate
      )
        throw new ConflictException(
          'The original invoice lines or taxes changed.',
        );
      income.add(entry.sellAccountId);
      if (entry.taxRateId) rates.set(entry.taxRateId, rate);
    }
    const accounts = await this.accountModel()
      .query(trx)
      .whereIn('id', [sale.depositAccountId, ...income])
      .where({ active: true, currencyCode: order.currency })
      .forUpdate()
      .select('id', 'accountType');
    let clearing = false;
    for (const account of accounts) {
      if (account.id === sale.depositAccountId)
        clearing = acceptsPaymentAccount(payment.kind, account.accountType);
      else if (
        [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME].includes(
          account.accountType,
        )
      )
        income.delete(account.id);
    }
    if (!clearing || income.size)
      throw new ConflictException(
        'Review the original payment and income accounts.',
      );
    return {
      customerId: sale.customerId,
      branchId: sale.branchId,
      clearingAccountId: sale.depositAccountId,
      entries,
      rates,
    };
  }

  /**
   * Credit only the original net amounts and reproducible tax, without returning inventory.
   */
  private async issueCredit(
    trx: Knex.Transaction,
    refund: ChannelRefund,
    referenceNo: string,
    original: OriginalSale,
    order: OrderSnapshot,
  ) {
    if (
      await this.creditNoteModel()
        .query(trx)
        .select('id')
        .limit(1)
        .findOne({ referenceNo })
    )
      throw new ConflictException(
        'A credit note already uses this refund reference.',
      );
    const entries = refund.lines.map(
      /**
       * Post each allocated amount as one financial line, independently of stock quantities.
       */
      ({ lineIndex, amount, tax }, index) => {
        const { sellAccountId, taxRateId } = original.entries[lineIndex];
        const description = order.lines[lineIndex].description;
        if (
          !canPostChannelLine(
            {
              description,
              quantity: 1,
              amount,
              tax,
              incomeAccountId: sellAccountId,
              taxRateId,
            },
            currencyDecimals(order.currency),
            original.rates.get(taxRateId),
          )
        )
          throw new ConflictException(
            'The original tax rate cannot reproduce this refund.',
          );
        return {
          index: index + 1,
          quantity: 1,
          rate: amount,
          discount: 0,
          description,
          sellAccountId,
          ...(taxRateId ? { taxRateId } : { taxRate: 0 }),
        };
      },
    );
    const credit = await this.credits.creditCreditNote(
      {
        customerId: original.customerId,
        branchId: original.branchId,
        referenceNo,
        creditNoteDate: moment(refund.date, 'YYYY-MM-DD', true).toDate(),
        open: true,
        adjustment: 0,
        discount: 0,
        exchangeRate: 1,
        entries,
      },
      trx,
      { taxRates: original.rates },
    );
    await this.verifyLedger(trx, 'CreditNote', credit.id, refund.amount);
    return credit.id;
  }

  /**
   * Reject any incomplete native ledger write before the order's transaction can commit.
   */
  async verifyLedger(
    trx: Knex.Transaction,
    type: 'CreditNote' | 'RefundCreditNote',
    id: number,
    amount: number,
  ) {
    const expected = new Set([AccountingBasis.Accrual]);
    if (type === 'RefundCreditNote') expected.add(AccountingBasis.Cash);
    const totals = await this.accountTransactionModel()
      .query(trx)
      .where({ referenceType: type, referenceId: id })
      .groupBy('basis')
      .select('basis')
      .modify('creditDebitSummation');
    for (const total of totals)
      if (Number(total.credit) === amount && Number(total.debit) === amount)
        expected.delete(total.basis);
    if (expected.size)
      throw new ConflictException('Refund ledger entries did not balance.');
  }
}
