import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DeleteCashflowTransaction } from '../commands/DeleteCashflowTransaction.service';
import { events } from '@/common/events/events';
import { ICashflowTransactionUncategorizedPayload } from '@/modules/BankingCategorize/types/BankingCategorize.types';

@Injectable()
export class DeleteCashflowTransactionOnUncategorizeSubscriber {
  constructor(
    private readonly deleteCashflowTransactionService: DeleteCashflowTransaction,
  ) {}

  /**
   * Rolls back the feed changes if the generated cashflow cannot be removed.
   */
  @OnEvent(events.cashflow.onTransactionUncategorized, {
    suppressErrors: false,
  })
  public async deleteCashflowTransactionOnUncategorize({
    oldMainUncategorizedTransaction,
    trx,
  }: ICashflowTransactionUncategorizedPayload) {
    // Cannot continue if the main transaction does not reference to cashflow type.
    if (
      oldMainUncategorizedTransaction.categorizeRefType !==
      'CashflowTransaction'
    ) {
      return;
    }
    await this.deleteCashflowTransactionService.deleteCashflowTransaction(
      oldMainUncategorizedTransaction.categorizeRefId,
      trx,
    );
  }
}
