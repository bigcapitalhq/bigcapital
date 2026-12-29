import { events } from '@/common/events/events';
import { ERRORS } from '../constants';
import { OnEvent } from '@nestjs/event-emitter';
import { ServiceError } from '@/modules/Items/ServiceError';
import { Injectable } from '@nestjs/common';
import { ICommandCashflowDeletingPayload } from '../types/BankingTransactions.types';

@Injectable()
export class PreventDeleteTransactionOnDeleteSubscriber {
  /**
   * Only Uncategorize may remove a generated cashflow, after clearing all feed links.
   */
  @OnEvent(events.cashflow.onTransactionDeleting, { suppressErrors: false })
  public async preventDeleteCategorizedTransaction({
    oldCashflowTransaction,
    trx,
  }: ICommandCashflowDeletingPayload) {
    const linked = await oldCashflowTransaction
      .$relatedQuery('categorizedBankTransactions', trx)
      .select('id')
      .first();

    if (linked) {
      throw new ServiceError(
        ERRORS.CANNOT_DELETE_TRANSACTION_CONVERTED_FROM_UNCATEGORIZED,
        'Uncategorize this bank transaction to remove it and restore its bank feed entries.',
      );
    }
  }
}
