import { castArray } from 'lodash';
import { Injectable } from '@nestjs/common';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { UncategorizeBankTransactionService } from './UncategorizeBankTransaction.service';

@Injectable()
export class UncategorizeBankTransactionsBulk {
  /**
   * Shares a transaction across the selected postings.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly uncategorizeTransactionService: UncategorizeBankTransactionService,
  ) {}

  /**
   * Reverses each posting once and rolls back the batch if any posting is locked.
   */
  public async uncategorizeBulk(uncategorizedTransactionId: number | number[]) {
    const ids = new Set<number>(castArray(uncategorizedTransactionId));
    return this.uow.withTransaction(
      async (trx) => {
        for (const id of ids) {
          const restored =
            await this.uncategorizeTransactionService.uncategorize(id, trx);
          for (const feedId of restored) ids.delete(feedId);
        }
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }
}
