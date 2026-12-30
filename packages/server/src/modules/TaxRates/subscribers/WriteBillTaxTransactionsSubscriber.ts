import {
  IBIllEventDeletedPayload,
  IBillCreatedPayload,
  IBillEditedPayload,
} from '@/modules/Bills/Bills.types';
import { WriteTaxTransactionsItemEntries } from '../WriteTaxTransactionsItemEntries';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { Inject, Injectable } from '@nestjs/common';

@Injectable()
export class WriteBillTaxTransactionsSubscriber {
  constructor(
    @Inject()
    private readonly writeTaxTransactions: WriteTaxTransactionsItemEntries,
  ) {}

  /**
   * Writes the tax transactions when a bill is created.
   * @param {IBillCreatedPayload}
   */
  @OnEvent(events.bill.onCreated, { suppressErrors: false })
  async writeInvoiceTaxTransactionsOnCreated({
    bill,
    trx,
  }: IBillCreatedPayload) {
    await this.writeTaxTransactions.writeTaxTransactionsFromItemEntries(
      bill.entries,
      trx,
    );
  }

  /**
   * Replaces the tax transactions when a bill is edited.
   * @param {IBillEditedPayload} payload -
   */
  @OnEvent(events.bill.onEdited, { suppressErrors: false })
  async rewriteInvoiceTaxTransactionsOnEdited({
    bill,
    trx,
  }: IBillEditedPayload) {
    await this.writeTaxTransactions.rewriteTaxRateTransactionsFromItemEntries(
      bill.entries,
      'Bill',
      bill.id,
      trx,
    );
  }

  /**
   * Removes the tax transactions when a bill is deleted.
   * @param {IBIllEventDeletedPayload}
   */
  @OnEvent(events.bill.onDeleted, { suppressErrors: false })
  async removeInvoiceTaxTransactionsOnDeleted({
    oldBill,
    trx,
  }: IBIllEventDeletedPayload) {
    await this.writeTaxTransactions.removeTaxTransactionsFromItemEntries(
      oldBill.id,
      'Bill',
      trx,
    );
  }
}
