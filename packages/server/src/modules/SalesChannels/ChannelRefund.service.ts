import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { bignumber } from 'mathjs';
import * as moment from 'moment-timezone';
import { ClsService } from 'nestjs-cls';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { CreateCreditNoteService } from '../CreditNotes/commands/CreateCreditNote.service';
import { CreateRefundCreditNoteService } from '../CreditNoteRefunds/commands/CreateRefundCreditNote.service';
import { getAbilityForRole } from '../Roles/TenantAbilities';
import { AbilitySubject } from '../Roles/Roles.types';
import { PreferencesAction } from '../Settings/Settings.types';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { TenantUser } from '../Tenancy/TenancyModels/models/TenantUser.model';
import { currencyDecimals } from './ChannelMoney';
import type { OrderSnapshot, ChannelRefund } from './ChannelOrderPreview';
import { canPostChannelLine } from './ChannelPosting.service';
import { acceptsPaymentAccount, paymentReference } from './ChannelPayments';
import {
  canRefund,
  creditHash,
  validateRefunds,
  type RefundClaim,
} from './ChannelRefunds';
import type { SalesChannelRecord } from './models/SalesChannelRecord';

interface OriginalSale {
  customerId: number;
  branchId?: number;
  clearingAccountId: number;
  entries: { sellAccountId: number; taxRateId?: number }[];
  rates: Map<number, number>;
}

export interface RefundConfirmation {
  refundId: string;
  refundDate: string;
}

@Injectable()
export class ChannelRefundService {
  /** Uses the same credit and cash commands as a user, inside the order's transaction. */
  constructor(
    private readonly credits: CreateCreditNoteService,
    private readonly payments: CreateRefundCreditNoteService,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
  ) {}

  /** Continues an approved import only while the original approver is still authorized. */
  async automatic(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    snapshot: OrderSnapshot,
    reference: string,
  ) {
    if (
      !row.actionBy ||
      snapshot.issues.length ||
      row.postedHash !== snapshot.financialHash
    )
      return;
    const user = await TenantUser.query(trx)
      .findOne({ systemUserId: row.actionBy, active: true })
      .withGraphFetched('role.permissions');
    if (!user?.role) return;
    const ability = getAbilityForRole(user.role);
    if (
      !ability.can(PreferencesAction.Mutate, AbilitySubject.Preferences) ||
      !canRefund(ability)
    )
      return;
    await this.cls.run(
      /** Restrict the posting identity and native model bindings to this order. */
      async () => {
        this.cls.set('userId', row.actionBy);
        if (!(await this.tenancy.getSystemUser())?.active) return;
        await this.cls.resolveProxyProviders();
        await this.apply(trx, row, snapshot, reference);
      },
    );
  }

  /** Reuses existing credits, creating only the missing legs of a verified refund. */
  async apply(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    reference: string,
    confirmation?: RefundConfirmation,
  ) {
    const actor = this.cls.get<number>('userId');
    if (!actor) throw new ForbiddenException();
    if (
      !row.invoiceId ||
      !row.paymentId ||
      row.excluded ||
      order.issues.length ||
      row.postedHash !== order.financialHash ||
      !order.refunds?.length
    )
      throw new ConflictException(
        'Review the original sale and refund details before syncing.',
      );
    const claims = await trx<RefundClaim>('sales_channel_refunds')
      .where({ recordId: row.id })
      .forUpdate();
    validateRefunds(order, claims);
    const metadata = await this.tenancy.getTenantMetadata();
    const timezone = metadata.timezone || 'UTC';
    if (metadata.baseCurrency !== order.currency || timezone !== order.timezone)
      throw new ConflictException(
        'The organization currency or timezone changed. Sync orders again.',
      );
    const today = moment.tz(timezone).format('YYYY-MM-DD');
    if (confirmation) {
      const refund = order.refunds.find(
        /** Match only the manual refund selected by the operator. */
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
    const original = await this.originalSale(trx, row, order, reference);
    for (const refund of order.refunds) {
      if (confirmation && confirmation.refundId !== refund.id) continue;
      if (
        !moment(refund.date, 'YYYY-MM-DD', true).isValid() ||
        refund.date > today
      )
        throw new ConflictException('Check the refund date.');
      const refundReference = reference + ' refund #' + refund.id;
      let claim = claims.find(
        /** Match each credit by provider ID, independently of payment confirmation. */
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
        claim = {
          channelId: row.channelId,
          recordId: row.id,
          refundId: refund.id,
          creditHash: creditHash(refund),
          creditNoteId,
          creditBy: actor,
        };
        await trx('sales_channel_refunds').insert(claim);
      }
      const credit = await trx('credit_notes')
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
        .first('id');
      if (!credit)
        throw new ConflictException(
          'The linked credit was changed, used or removed. Review it before syncing.',
        );
      if (claim.refundPaymentId) {
        const paid = await trx('refund_credit_note_transactions')
          .where({
            id: claim.refundPaymentId,
            creditNoteId: claim.creditNoteId,
            referenceNo: refundReference,
            fromAccountId: original.clearingAccountId,
            amount: refund.amount,
            date: claim.paymentDate,
          })
          .forUpdate()
          .first('id');
        if (!paid)
          throw new ConflictException(
            'Check the previously recorded refund payment.',
          );
        continue;
      }
      if (!refund.paid && !confirmation) continue;
      if (
        await trx('refund_credit_note_transactions')
          .where({ referenceNo: refundReference })
          .first('id')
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
      const updated = await trx('credit_notes')
        .where({ id: credit.id })
        .first('refundedAmount');
      if (updated.refundedAmount !== refund.amount)
        throw new ConflictException(
          'The refund payment did not settle the credit note.',
        );
      await trx('sales_channel_refunds')
        .where({ recordId: row.id, refundId: refund.id })
        .update({ refundPaymentId: payment.id, paymentBy: actor, paymentDate });
    }
  }

  /** Reverse the original document accounts even after a change to the store mappings. */
  private async originalSale(
    trx: Knex.Transaction,
    row: SalesChannelRecord,
    order: OrderSnapshot,
    reference: string,
  ): Promise<OriginalSale> {
    const sale = await trx('sales_invoices as i')
      .join('payment_receives_entries as e', 'e.invoiceId', 'i.id')
      .join('payment_receives as p', 'p.id', 'e.paymentReceiveId')
      .where({
        'i.id': row.invoiceId,
        'i.referenceNo': reference,
        'i.paymentAmount': order.total,
        'i.currencyCode': order.currency,
        'p.id': row.paymentId,
        'p.amount': order.total,
        'p.referenceNo': paymentReference(order, reference),
        'p.currencyCode': order.currency,
        'e.paymentAmount': order.total,
      })
      .whereRaw('?? = ??', ['i.customerId', 'p.customerId'])
      .whereNotNull('i.deliveredAt')
      .forUpdate()
      .first(
        'i.customerId',
        'i.branchId',
        'i.balance',
        'i.taxAmountWithheld',
        'p.depositAccountId',
      );
    if (
      !sale ||
      !bignumber(sale.balance)
        .plus(sale.taxAmountWithheld ?? 0)
        .eq(order.total) ||
      (sale.taxAmountWithheld ?? 0) !== order.tax
    )
      throw new ConflictException(
        'Review the original invoice and its payment before syncing refunds.',
      );
    const entries = await trx('items_entries')
      .where({ referenceType: 'SaleInvoice', referenceId: row.invoiceId })
      .orderBy('index')
      .forUpdate();
    if (entries.length !== order.lines.length)
      throw new ConflictException('The original invoice lines changed.');
    const rates = new Map<number, number>();
    const income = new Set<number>();
    for (const [index, entry] of entries.entries()) {
      const line = order.lines[index];
      const rate = order.taxRates[line.rateId] ?? 0;
      if (
        entry.itemId ||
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
    const accounts = await trx('accounts')
      .whereIn('id', [sale.depositAccountId, ...income])
      .where({ active: true, currencyCode: order.currency })
      .forUpdate()
      .select('id', 'accountType');
    let clearing = false;
    for (const account of accounts) {
      if (account.id === sale.depositAccountId)
        clearing = acceptsPaymentAccount(order.method, account.accountType);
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

  /** Credit only the original net amounts and reproducible tax, without returning inventory. */
  private async issueCredit(
    trx: Knex.Transaction,
    refund: ChannelRefund,
    referenceNo: string,
    original: OriginalSale,
    order: OrderSnapshot,
  ) {
    if (await trx('credit_notes').where({ referenceNo }).first('id'))
      throw new ConflictException(
        'A credit note already uses this refund reference.',
      );
    const entries = refund.lines.map(
      /** Post each allocated amount as one financial line, independently of stock quantities. */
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

  /** Reject any incomplete native ledger write before the order's transaction can commit. */
  private async verifyLedger(
    trx: Knex.Transaction,
    type: 'CreditNote' | 'RefundCreditNote',
    id: number,
    amount: number,
  ) {
    const expected = new Set([AccountingBasis.Accrual]);
    if (type === 'RefundCreditNote') expected.add(AccountingBasis.Cash);
    const totals = await trx('accounts_transactions')
      .where({ referenceType: type, referenceId: id })
      .groupBy('basis')
      .select('basis')
      .sum({ debit: 'debit', credit: 'credit' });
    for (const total of totals)
      if (Number(total.credit) === amount && Number(total.debit) === amount)
        expected.delete(total.basis);
    if (expected.size)
      throw new ConflictException('Refund ledger entries did not balance.');
  }
}
