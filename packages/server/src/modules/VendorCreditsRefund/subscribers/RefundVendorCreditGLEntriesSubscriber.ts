import { events } from '@/common/events/events';
import { RefundVendorCreditGLEntries } from '../commands/RefundVendorCreditGLEntries';
import {
  IRefundVendorCreditCreatedPayload,
  IRefundVendorCreditDeletedPayload,
} from '../types/VendorCreditRefund.types';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class RefundVendorCreditGLEntriesSubscriber {
  constructor(
    private readonly refundVendorCreditGLEntries: RefundVendorCreditGLEntries,
  ) {}

  /**
   * Writes refund vendor credit GL entries once the transaction created.
   * @param {IRefundVendorCreditCreatedPayload} payload -
   */
  @OnEvent(events.vendorCredit.onRefundCreated, { suppressErrors: false })
  async writeRefundVendorCreditGLEntriesOnceCreated({
    trx,
    refundVendorCredit,
    vendorCredit: _vendorCredit,
  }: IRefundVendorCreditCreatedPayload) {
    await this.refundVendorCreditGLEntries.createRefundVendorCreditGLEntries(
      refundVendorCredit.id,
      trx,
    );
  }

  /**
   * Reverts refund vendor credit GL entries once the transaction deleted.
   * @param {IRefundVendorCreditDeletedPayload} payload -
   */
  @OnEvent(events.vendorCredit.onRefundDeleted, { suppressErrors: false })
  async revertRefundVendorCreditGLEntriesOnceDeleted({
    trx,
    refundCreditId,
    oldRefundCredit: _oldRefundCredit,
  }: IRefundVendorCreditDeletedPayload) {
    await this.refundVendorCreditGLEntries.revertRefundVendorCreditGLEntries(
      refundCreditId,
      trx,
    );
  }
}
