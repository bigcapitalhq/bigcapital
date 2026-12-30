import { Knex } from 'knex';
import { DBError, UniqueViolationError } from 'objection';
import {
  IUncategorizedTransactionCreatedEventPayload,
  IUncategorizedTransactionCreatingEventPayload,
} from '../types/BankingCategorize.types';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UncategorizedBankTransaction } from '../../BankingTransactions/models/UncategorizedBankTransaction';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UncategorizedBankTransactionDto } from '../dtos/CreateUncategorizedBankTransaction.dto';

const PLAID_ID_CONSTRAINT =
  'uncategorized_cashflow_trans_plaid_trans_id_unique';

@Injectable()
export class CreateUncategorizedTransactionService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransaction: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Creates an uncategorized cashflow transaction.
   * @param {UncategorizedBankTransactionDto} createDTO - Create uncategorized transaction DTO.
   * @param {Knex.Transaction} trx - Knex transaction.
   * @returns {Promise<UncategorizedBankTransaction>}
   */
  public create(
    createDTO: UncategorizedBankTransactionDto,
    trx?: Knex.Transaction,
  ) {
    return this.uow.withTransaction(
      /** Publish a creation event only for the writer that inserted the feed row. */
      async (trx: Knex.Transaction) => {
        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionUncategorizedCreating,
          {
            createUncategorizedTransactionDTO: createDTO,
            trx,
          } as IUncategorizedTransactionCreatingEventPayload,
        );

        const feed = this.uncategorizedBankTransaction();
        let uncategorizedTransaction: UncategorizedBankTransaction;
        try {
          uncategorizedTransaction = await feed
            .query(trx)
            .insertAndFetch(createDTO);
        } catch (error: unknown) {
          // A duplicated Plaid transaction id means the transaction was already
          // synced (e.g. by a concurrent sync run), so treat it as a no-op and
          // return the existing row to keep the sync idempotent. It is not
          // announced as created again, which would count it twice.
          const { plaidTransactionId, accountId } = createDTO;
          if (
            !plaidTransactionId ||
            !this.isDuplicatePlaidTransactionError(error)
          ) {
            throw error;
          }
          const existing = await feed
            .query(trx)
            .findOne({ plaidTransactionId, accountId })
            .forUpdate();
          if (existing?.plaidTransactionId !== plaidTransactionId) throw error;
          return existing;
        }

        await this.eventPublisher.emitAsync(
          events.cashflow.onTransactionUncategorizedCreated,
          {
            uncategorizedTransaction,
            createUncategorizedTransactionDTO: createDTO,
            trx,
          } as IUncategorizedTransactionCreatedEventPayload,
        );
        return uncategorizedTransaction;
      },
      trx,
    );
  }

  /**
   * Determines whether the given error is a duplicate key violation on the
   * unique `plaid_transaction_id` index.
   * @param error - The insert error.
   * @returns {boolean}
   */
  private isDuplicatePlaidTransactionError(error: unknown): boolean {
    // Objection wraps the driver error (UniqueViolationError), the MySQL code
    // is on its native error.
    if (!(error instanceof Error)) return false;
    const nativeError: NodeJS.ErrnoException & { sqlMessage?: string } =
      error instanceof DBError ? error.nativeError : error;
    const constraint =
      error instanceof UniqueViolationError
        ? error.constraint
        : nativeError.sqlMessage?.match(/for key '([^']+)'$/i)?.[1];

    return (
      nativeError.code === 'ER_DUP_ENTRY' &&
      nativeError.errno === 1062 &&
      constraint?.split('.').pop() === PLAID_ID_CONSTRAINT
    );
  }
}
