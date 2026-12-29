import { castArray, uniq } from 'lodash';
import { ExcludeBankTransactionService } from './ExcludeBankTransaction.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ExcludeBankTransactionsService {
  constructor(
    private readonly excludeBankTransaction: ExcludeBankTransactionService,
  ) {}

  /**
   * Exclude bank transactions in bulk.
   * @param {Array<number> | number} bankTransactionIds - The IDs of the bank transactions to exclude.
   * @returns {Promise<void>}
   */
  public async excludeBankTransactions(
    bankTransactionIds: Array<number> | number,
  ) {
    for (const bankTransactionId of uniq(castArray(bankTransactionIds))) {
      await this.excludeBankTransaction.excludeBankTransaction(
        bankTransactionId,
      );
    }
  }
}
