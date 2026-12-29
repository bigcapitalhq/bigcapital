import { Injectable } from '@nestjs/common';
import { castArray, uniq } from 'lodash';
import { UnexcludeBankTransactionService } from './UnexcludeBankTransaction.service';

@Injectable()
export class UnexcludeBankTransactionsService {
  constructor(
    private readonly unexcludeBankTransaction: UnexcludeBankTransactionService,
  ) {}

  /**
   * Unexclude bank transactions in bulk.
   * @param {Array<number> | number} bankTransactionIds - The IDs of the bank transactions to unexclude.
   */
  public async unexcludeBankTransactions(
    bankTransactionIds: Array<number> | number,
  ) {
    for (const bankTransactionId of uniq(castArray(bankTransactionIds))) {
      await this.unexcludeBankTransaction.unexcludeBankTransaction(
        bankTransactionId,
      );
    }
  }
}
