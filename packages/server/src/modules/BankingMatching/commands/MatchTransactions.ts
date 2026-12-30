import { castArray } from 'lodash';
import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { PromisePool } from '@supercharge/promise-pool';
import {
  ERRORS,
  IBankTransactionMatchedEventPayload,
  IBankTransactionMatchingEventPayload,
  IMatchTransactionDTO,
} from '../types';
import { MatchTransactionsTypes } from './MatchTransactionsTypes';
import {
  sumMatchTranasctions,
  sumUncategorizedTransactions,
  validateUncategorizedTransactionsExcluded,
  validateUncategorizedTransactionsNotMatched,
  validateUncategorizedTransactionsNotPending,
} from '../_utils';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { ServiceError } from '@/modules/Items/ServiceError';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { MatchTransactionEntryDto } from '../dtos/MatchBankTransaction.dto';
import { CommandBankTransactionValidator } from '@/modules/BankingTransactions/commands/CommandCasflowValidator.service';

@Injectable()
export class MatchBankTransactions {
  /** Shares feed eligibility checks with the posting command. */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,
    private readonly matchedBankTransactions: MatchTransactionsTypes,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
    private readonly validator: CommandBankTransactionValidator,
  ) {}

  /**
   * Checks feed eligibility and matching totals before creating any matches.
   * @param uncategorizedTransactionId - Bank feed row ID or IDs to match.
   * @param matchedTransactions - Accounting transactions to match against the feed.
   * @param trx - Locks the selected feed rows for update when supplied.
   */
  async validate(
    uncategorizedTransactionId: number | Array<number>,
    matchedTransactions: Array<IMatchTransactionDTO>,
    trx?: Knex.Transaction,
  ) {
    const uncategorizedTransactionIds = castArray(uncategorizedTransactionId);

    // Validates the uncategorized transaction existance (locks the rows
    // when running inside a transaction).
    const uncategorizedTransactionsQuery =
      this.uncategorizedBankTransactionModel()
        .query(trx)
        .whereIn('id', uncategorizedTransactionIds)
        .orderBy('id')
        .withGraphFetched('matchedBankTransactions')
        .throwIfNotFound();

    if (trx) {
      uncategorizedTransactionsQuery.forUpdate();
    }
    const uncategorizedTransactions = await uncategorizedTransactionsQuery;

    // A concurrent categorization may have committed while this request waited for its lock.
    this.validator.validateTransactionsShouldNotCategorized(
      uncategorizedTransactions,
    );

    // Validates the uncategorized transaction is not already matched.
    validateUncategorizedTransactionsNotMatched(uncategorizedTransactions);

    // Validate the uncategorized transaction is not excluded.
    validateUncategorizedTransactionsExcluded(uncategorizedTransactions);

    // Plaid replaces pending rows when they post, so they cannot hold match links.
    validateUncategorizedTransactionsNotPending(uncategorizedTransactions);

    // Validates the given matched transaction.
    const validateMatchedTransaction = async (matchedTransaction) => {
      const getMatchedTransactionsService =
        this.matchedBankTransactions.registry.get(
          matchedTransaction.referenceType,
        );
      if (!getMatchedTransactionsService) {
        throw new ServiceError(
          ERRORS.RESOURCE_TYPE_MATCHING_TRANSACTION_INVALID,
        );
      }
      const foundMatchedTransaction =
        await getMatchedTransactionsService.getMatchedTransaction(
          matchedTransaction.referenceId,
          trx,
        );
      if (!foundMatchedTransaction) {
        throw new ServiceError(ERRORS.RESOURCE_ID_MATCHING_TRANSACTION_INVALID);
      }
      return foundMatchedTransaction;
    };
    // Matches the given transactions under promise pool concurrency controlling.
    const validatationResult = await PromisePool.withConcurrency(10)
      .for(matchedTransactions)
      .process(validateMatchedTransaction);

    if (validatationResult.errors?.length > 0) {
      const error = validatationResult.errors.map((er) => er.raw)[0];
      throw new ServiceError(error);
    }
    // Calculate the total given matching transactions.
    const totalMatchedTranasctions = sumMatchTranasctions(
      validatationResult.results,
    );
    const totalUncategorizedTransactions = sumUncategorizedTransactions(
      uncategorizedTransactions,
    );
    // Validates the total given matching transcations whether is not equal
    // uncategorized transaction amount.
    // Use tolerance-based comparison to handle floating-point precision issues
    const tolerance = 0.01; // Allow 0.01 difference for floating-point precision
    const difference = Math.abs(
      totalUncategorizedTransactions - totalMatchedTranasctions,
    );
    if (difference > tolerance) {
      throw new ServiceError(ERRORS.TOTAL_MATCHING_TRANSACTIONS_INVALID);
    }
  }

  /**
   * Matches the given uncategorized transaction to the given references.
   * @param {number} uncategorizedTransactionId
   * @returns {Promise<void>}
   */
  public async matchTransaction(
    uncategorizedTransactionId: number | Array<number>,
    matchedTransactionsDto:
      | MatchTransactionEntryDto
      | Array<MatchTransactionEntryDto>,
  ): Promise<void> {
    const uncategorizedTransactionIds = castArray(uncategorizedTransactionId);
    const matchedTransactions = castArray(matchedTransactionsDto);

    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the given matching transactions DTO against locked
      // uncategorized transaction rows.
      await this.validate(
        uncategorizedTransactionIds,
        matchedTransactions,
        trx,
      );

      // Triggers the event `onBankTransactionMatching`.
      await this.eventPublisher.emitAsync(events.bankMatch.onMatching, {
        uncategorizedTransactionIds,
        matchedTransactions,
        trx,
      } as IBankTransactionMatchingEventPayload);

      // Matches the given transactions under promise pool concurrency controlling.
      const matchingResult = await PromisePool.withConcurrency(10)
        .for(matchedTransactions)
        .process(async (matchedTransaction: MatchTransactionEntryDto) => {
          const getMatchedTransactionsService =
            this.matchedBankTransactions.registry.get(
              matchedTransaction.referenceType,
            );
          await getMatchedTransactionsService.createMatchedTransaction(
            uncategorizedTransactionIds,
            matchedTransaction,
            trx,
          );
        });
      // Throws the first error to rollback the transaction and prevent
      // emitting the matched event on partial failures.
      if (matchingResult.errors?.length > 0) {
        throw matchingResult.errors[0].raw;
      }
      // Triggers the event `onBankTransactionMatched`.
      await this.eventPublisher.emitAsync(events.bankMatch.onMatched, {
        uncategorizedTransactionIds,
        matchedTransactions,
        trx,
      } as IBankTransactionMatchedEventPayload);
    });
  }
}
