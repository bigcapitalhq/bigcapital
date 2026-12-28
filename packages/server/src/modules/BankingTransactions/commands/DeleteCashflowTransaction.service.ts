import { Knex } from 'knex';
import { ERRORS } from '../constants';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import { BankTransaction } from '../models/BankTransaction';
import { BankTransactionLine } from '../models/BankTransactionLine';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { ServiceError } from '@/modules/Items/ServiceError';
import { events } from '@/common/events/events';
import {
  ICommandCashflowDeletedPayload,
  ICommandCashflowDeletingPayload,
} from '../types/BankingTransactions.types';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class DeleteCashflowTransaction {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventEmitter: EventEmitter2,

    @Inject(BankTransaction.name)
    private readonly bankTransaction: TenantModelProxy<typeof BankTransaction>,

    @Inject(BankTransactionLine.name)
    private readonly bankTransactionLine: TenantModelProxy<
      typeof BankTransactionLine
    >,
  ) {}

  /**
   * Locks and deletes the cashflow and its journal entries in one transaction.
   */
  public deleteCashflowTransaction = async (
    cashflowTransactionId: number,
    trx?: Knex.Transaction,
  ): Promise<BankTransaction> => {
    return this.uow.withTransaction(
      async (trx: Knex.Transaction) => {
        const oldCashflowTransaction = await this.bankTransaction()
          .query(trx)
          .findById(cashflowTransactionId)
          .forUpdate();
        if (!oldCashflowTransaction) {
          throw new ServiceError(ERRORS.CASHFLOW_TRANSACTION_NOT_FOUND);
        }

        await this.eventEmitter.emitAsync(
          events.cashflow.onTransactionDeleting,
          {
            trx,
            oldCashflowTransaction,
          } as ICommandCashflowDeletingPayload,
        );

        // Delete cashflow transaction associated lines first.
        await this.bankTransactionLine()
          .query(trx)
          .where('cashflow_transaction_id', cashflowTransactionId)
          .delete();

        // Delete cashflow transaction.
        await this.bankTransaction()
          .query(trx)
          .findById(cashflowTransactionId)
          .delete();

        // Triggers `onCashflowTransactionDeleted` event.
        await this.eventEmitter.emitAsync(
          events.cashflow.onTransactionDeleted,
          {
            trx,
            cashflowTransactionId,
            oldCashflowTransaction,
          } as ICommandCashflowDeletedPayload,
        );

        return oldCashflowTransaction;
      },
      trx,
      IsolationLevel.READ_COMMITTED,
    );
  };
}
