import { castArray, uniq } from 'lodash';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Knex } from 'knex';
import {
  ICashflowTransactionCategorizedPayload,
  ICashflowTransactionUncategorizingPayload,
} from '../types/BankingCategorize.types';
import {
  transformCategorizeTransToCashflow,
  validateUncategorizedTransactionsNotExcluded,
} from '../../BankingTransactions/utils';
import { CommandBankTransactionValidator } from '../../BankingTransactions/commands/CommandCasflowValidator.service';
import { CreateBankTransactionService } from '../../BankingTransactions/commands/CreateBankTransaction.service';
import { ERRORS } from '../../BankingTransactions/constants';
import { ServiceError } from '@/modules/Items/ServiceError';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { CategorizeBankTransactionDto } from '../dtos/CategorizeBankTransaction.dto';
import { BankCategorizationSuggestions } from '../suggestions/BankCategorizationSuggestions.service';
import { validateUncategorizedTransactionsNotMatched } from '@/modules/BankingMatching/_utils';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';

@Injectable()
export class CategorizeBankTransaction {
  /** Shares the posting transaction with optional suggestion review. */
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly commandValidators: CommandBankTransactionValidator,
    private readonly createBankTransaction: CreateBankTransactionService,
    private readonly suggestions: BankCategorizationSuggestions,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Posts one cashflow only if every selected feed row can be claimed.
   */
  public async categorize(
    uncategorizedTransactionId: number | Array<number>,
    categorizeDTO: CategorizeBankTransactionDto,
  ) {
    const ids = uniq(castArray(uncategorizedTransactionId));

    return this.uow.withTransaction(
      /** Lock each feed row before checking eligibility or recording a decision. */
      async (trx: Knex.Transaction) => {
        const feed = this.uncategorizedBankTransactionModel();
        // Overlapping batches must lock the same rows in the same order.
        const oldUncategorizedTransactions = await feed
          .query(trx)
          .whereIn('id', ids)
          .orderBy('id')
          .withGraphFetched('matchedBankTransactions')
          .forUpdate();

        if (!ids.length || oldUncategorizedTransactions.length !== ids.length) {
          throw new NotFoundException('Bank transaction not found.');
        }
        if (categorizeDTO.suggestionId != null) {
          await this.suggestions.review(
            oldUncategorizedTransactions,
            categorizeDTO,
            trx,
          );
        }
        validateUncategorizedTransactionsNotMatched(
          oldUncategorizedTransactions,
        );
        if (
          oldUncategorizedTransactions.some(
            /** Pending feed rows can be replaced when the bank settles the transaction. */
            (row) => row.isPending,
          )
        ) {
          throw new ServiceError(ERRORS.CANNOT_CATEGORIZE_PENDING_TRANSACTION);
        }
        validateUncategorizedTransactionsNotExcluded(
          oldUncategorizedTransactions,
        );
        this.commandValidators.validateTransactionsShouldNotCategorized(
          oldUncategorizedTransactions,
        );
        this.commandValidators.validateUncategorizeTransactionType(
          oldUncategorizedTransactions,
          categorizeDTO.transactionType,
        );

        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionCategorizing,
          {
            oldUncategorizedTransactions,
            trx,
          } as ICashflowTransactionUncategorizingPayload,
        );
        const cashflowTransactionDTO = transformCategorizeTransToCashflow(
          oldUncategorizedTransactions,
          categorizeDTO,
        );
        const cashflowTransaction =
          await this.createBankTransaction.newCashflowTransaction(
            cashflowTransactionDTO,
            undefined,
            trx,
          );

        const claimed = await feed
          .query(trx)
          .whereIn('id', ids)
          .where('categorized', false)
          .modify('notCategorized')
          .modify('notExcluded')
          .patch({
            categorized: true,
            categorizeRefType: 'CashflowTransaction',
            categorizeRefId: cashflowTransaction.id,
          });
        if (claimed !== ids.length) {
          throw new ServiceError(ERRORS.TRANSACTION_ALREADY_CATEGORIZED);
        }

        const uncategorizedTransactions = await feed
          .query(trx)
          .whereIn('id', ids);
        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionCategorized,
          {
            cashflowTransaction,
            uncategorizedTransactions,
            oldUncategorizedTransactions,
            categorizeDTO,
            trx,
          } as ICashflowTransactionCategorizedPayload,
        );
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }
}
