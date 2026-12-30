import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BankTransactionAutoIncrement } from '../commands/BankTransactionAutoIncrement.service';
import { BankTransactionGLEntriesService } from '../commands/BankTransactionGLEntries';
import { events } from '@/common/events/events';
import {
  ICommandCashflowCreatedPayload,
  ICommandCashflowDeletedPayload,
} from '../types/BankingTransactions.types';

@Injectable()
export class BankingTransactionGLEntriesSubscriber {
  /**
   * Connects cashflow events to the ledger and numbering services.
   */
  constructor(
    private readonly bankTransactionGLEntries: BankTransactionGLEntriesService,
    private readonly cashflowTransactionAutoIncrement: BankTransactionAutoIncrement,
  ) {}

  /**
   * Posts journal entries for a newly created cashflow if it is published.
   */
  @OnEvent(events.cashflow.onTransactionCreated, { suppressErrors: false })
  public async writeJournalEntriesOnceTransactionCreated({
    cashflowTransaction,
    trx,
  }: ICommandCashflowCreatedPayload) {
    // Can't write GL entries if the transaction not published yet.
    if (!cashflowTransaction.isPublished) return;

    await this.bankTransactionGLEntries.writeJournalEntries(
      cashflowTransaction.id,
      trx,
    );
  }

  /**
   * Advances the cashflow number in the same transaction as the new cashflow.
   */
  @OnEvent(events.cashflow.onTransactionCreated, { suppressErrors: false })
  public async incrementTransactionNumberOnceTransactionCreated({
    trx,
  }: ICommandCashflowCreatedPayload) {
    await this.cashflowTransactionAutoIncrement.incrementNextTransactionNumber(
      trx,
    );
  }

  /**
   * Reverses the journal entries when a cashflow is deleted.
   */
  @OnEvent(events.cashflow.onTransactionDeleted, { suppressErrors: false })
  public async revertGLEntriesOnceTransactionDeleted({
    cashflowTransactionId,
    trx,
  }: ICommandCashflowDeletedPayload) {
    await this.bankTransactionGLEntries.revertJournalEntries(
      cashflowTransactionId,
      trx,
    );
  }
}
