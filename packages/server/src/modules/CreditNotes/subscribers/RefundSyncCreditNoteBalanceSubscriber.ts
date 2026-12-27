import { events } from '@/common/events/events';
import { RefundSyncCreditNoteBalanceService } from '@/modules/CreditNoteRefunds/commands/RefundSyncCreditNoteBalance';
import {
  IRefundCreditNoteCreatedPayload,
  IRefundCreditNoteDeletedPayload,
} from '@/modules/CreditNoteRefunds/types/CreditNoteRefunds.types';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class RefundSyncCreditNoteBalanceSubscriber {
  constructor(
    private readonly refundSyncCreditBalance: RefundSyncCreditNoteBalanceService,
  ) {}

  /**
   * Increment credit note refunded amount once associated refund transaction created.
   * @param {IRefundCreditNoteCreatedPayload} payload -
   */
  @OnEvent(events.creditNote.onRefundCreated, { suppressErrors: false })
  async incrementRefundedAmountOnceRefundCreated({
    trx,
    refundCreditNote,
  }: IRefundCreditNoteCreatedPayload) {
    await this.refundSyncCreditBalance.incrementCreditNoteRefundAmount(
      refundCreditNote.creditNoteId,
      refundCreditNote.amount,
      trx,
    );
  }

  /**
   * Decrement the credit note's refunded amount when a refund is deleted.
   * @param {IRefundCreditNoteDeletedPayload} payload -
   */
  @OnEvent(events.creditNote.onRefundDeleted, { suppressErrors: false })
  async decrementRefundedAmountOnceRefundDeleted({
    trx,
    oldRefundCredit,
  }: IRefundCreditNoteDeletedPayload) {
    await this.refundSyncCreditBalance.decrementCreditNoteRefundAmount(
      oldRefundCredit.creditNoteId,
      oldRefundCredit.amount,
      trx,
    );
  }
}
