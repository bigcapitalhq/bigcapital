import { Injectable } from '@nestjs/common';
import {
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedDeletedPayload,
  IPaymentReceivedEditedPayload,
} from '../types/PaymentReceived.types';
import { PaymentReceivedCostGLEntries } from '../commands/PaymentReceivedCostGLEntries';
import { PaymentReceivedGLEntries } from '../commands/PaymentReceivedGLEntries';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';

@Injectable()
export class PaymentReceivedGLEntriesSubscriber {
  /**
   * @param {PaymentReceivedGLEntries} paymentReceivedGLEntries - Posts and reverses the receipt.
   * @param costs - Refreshes later receipts affected by allocation changes.
   */
  constructor(
    private readonly paymentReceivedGLEntries: PaymentReceivedGLEntries,
    private readonly costs: PaymentReceivedCostGLEntries,
  ) {}

  /**
   * Handle journal entries writing once the payment receive created.
   */
  @OnEvent(events.paymentReceive.onCreated, { suppressErrors: false })
  private async handleWriteJournalEntriesOnceCreated({
    paymentReceiveId,
    trx,
  }: IPaymentReceivedCreatedPayload) {
    await this.paymentReceivedGLEntries.writePaymentGLEntries(
      paymentReceiveId,
      trx,
    );
  }

  /**
   * Handle journal entries writing once the payment receive edited.
   */
  @OnEvent(events.paymentReceive.onEdited, { suppressErrors: false })
  private async handleOverwriteJournalEntriesOnceEdited({
    paymentReceive,
    oldPaymentReceive,
    trx,
  }: IPaymentReceivedEditedPayload) {
    await this.paymentReceivedGLEntries.rewritePaymentGLEntries(
      paymentReceive.id,
      trx,
    );
    await this.costs.refreshLaterCosts(oldPaymentReceive, paymentReceive, trx);
  }

  /**
   * Handles revert journal entries once deleted.
   */
  @OnEvent(events.paymentReceive.onDeleted, { suppressErrors: false })
  private async handleRevertJournalEntriesOnceDeleted({
    paymentReceiveId,
    oldPaymentReceive,
    trx,
  }: IPaymentReceivedDeletedPayload) {
    await this.paymentReceivedGLEntries.revertPaymentGLEntries(
      paymentReceiveId,
      trx,
    );
    await this.costs.refreshLaterCosts(oldPaymentReceive, null, trx);
  }
}
