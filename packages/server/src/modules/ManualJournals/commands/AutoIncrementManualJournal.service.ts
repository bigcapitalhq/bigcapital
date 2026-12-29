import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';

@Injectable()
export class AutoIncrementManualJournal {
  /**
   *
   * @param autoIncrementOrdersService
   */
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   *
   * @returns {boolean}
   */
  public autoIncrementEnabled = () => {
    return this.autoIncrementOrdersService.autoIncrementEnabled(
      'manual_journals',
    );
  };

  /**
   * Retrieve the next journal number.
   * @returns {Promise<string>}
   */
  public getNextJournalNumber = (trx?: Knex.Transaction): Promise<string> => {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'manual_journals',
      trx,
    );
  };

  /**
   * Increment the manual journal number.
   * @param trx - Transaction creating the journal.
   */
  public incrementNextJournalNumber = (trx?: Knex.Transaction) => {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'manual_journals',
      trx,
    );
  };
}
