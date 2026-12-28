import {
  IExpenseCreatedPayload,
  IExpenseEventDeletePayload,
  IExpenseEventEditPayload,
  IExpenseEventPublishedPayload,
} from '../Expenses.types';
import { ExpenseGLEntriesStorageService } from './ExpenseGLEntriesStorage.sevice';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';

@Injectable()
export class ExpensesWriteGLSubscriber {
  /**
   * Connects expense events to the ledger in the originating transaction.
   */
  constructor(
    private readonly expenseGLEntries: ExpenseGLEntriesStorageService,
  ) {}

  /**
   * Posts a newly created expense when it is published.
   */
  @OnEvent(events.expenses.onCreated, { suppressErrors: false })
  public async handleWriteGLEntriesOnceCreated({
    expense,
    trx,
  }: IExpenseCreatedPayload) {
    if (!expense.publishedAt) return;

    await this.expenseGLEntries.writeExpenseGLEntries(expense.id, trx);
  }

  /**
   * Replaces the postings for an edited, published expense.
   */
  @OnEvent(events.expenses.onEdited, { suppressErrors: false })
  public async handleRewriteGLEntriesOnceEdited({
    expense,
    trx,
  }: IExpenseEventEditPayload) {
    if (!expense.publishedAt) return;

    await this.expenseGLEntries.rewriteExpenseGLEntries(expense.id, trx);
  }

  /**
   * Reverses the postings for a deleted expense.
   */
  @OnEvent(events.expenses.onDeleted, { suppressErrors: false })
  public async handleRevertGLEntriesOnceDeleted({
    expenseId,
    trx,
  }: IExpenseEventDeletePayload) {
    await this.expenseGLEntries.revertExpenseGLEntries(expenseId, trx);
  }

  /**
   * Writes the journal entries when a draft is published.
   */
  @OnEvent(events.expenses.onPublished, { suppressErrors: false })
  public async handleWriteGLEntriesOncePublished({
    expense,
    trx,
  }: IExpenseEventPublishedPayload) {
    if (!expense.publishedAt) return;

    await this.expenseGLEntries.rewriteExpenseGLEntries(expense.id, trx);
  }
}
