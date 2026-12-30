import { Knex } from 'knex';
import {
  GetMatchedTransactionsFilter,
  IMatchTransactionDTO,
  MatchedTransactionPOJO,
} from '../types';
import PromisePool from '@supercharge/promise-pool';
import { MatchedBankTransaction } from '../models/MatchedBankTransaction';
import { Inject } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

export abstract class GetMatchedTransactionsByType {
  @Inject(MatchedBankTransaction.name)
  matchedBankTransactionModel: TenantModelProxy<typeof MatchedBankTransaction>;

  /**
   * Retrieves the matched transactions.
   * @param _filter - Date, amount and source constraints.
   * @param _trx - The active transaction when checking a locked feed row.
   * @returns {Promise<MatchedTransactionPOJO[]>}
   */
  public async getMatchedTransactions(
    _filter: Partial<GetMatchedTransactionsFilter>,
    _trx?: Knex.Transaction,
  ): Promise<MatchedTransactionPOJO[]> {
    throw new Error(
      'The `getMatchedTransactions` method is not defined for the transaction type.',
    );
  }

  /**
   * Retrieves the matched transaction details.
   * @param {number} tenantId -
   * @param {number} transactionId -
   * @returns {Promise<MatchedTransactionPOJO>}
   */
  public async getMatchedTransaction(
    _transactionId: number,
    _trx?: Knex.Transaction,
  ): Promise<MatchedTransactionPOJO> {
    throw new Error(
      'The `getMatchedTransaction` method is not defined for the transaction type.',
    );
  }

  /**
   * Creates the common matched transaction.
   * @param {number} tenantId
   * @param {Array<number>} uncategorizedTransactionIds
   * @param {IMatchTransactionDTO} matchTransactionDTO
   * @param {Knex.Transaction} trx
   */
  public async createMatchedTransaction(
    uncategorizedTransactionIds: Array<number>,
    matchTransactionDTO: IMatchTransactionDTO,
    trx?: Knex.Transaction,
  ) {
    const creationResult = await PromisePool.withConcurrency(2)
      .for(uncategorizedTransactionIds)
      .process(async (uncategorizedTransactionId) => {
        await this.matchedBankTransactionModel().query(trx).insert({
          uncategorizedTransactionId,
          referenceType: matchTransactionDTO.referenceType,
          referenceId: matchTransactionDTO.referenceId,
        });
      });
    // Throws the first error to prevent partial matched transactions.
    if (creationResult.errors?.length > 0) {
      throw creationResult.errors[0].raw;
    }
  }
}
