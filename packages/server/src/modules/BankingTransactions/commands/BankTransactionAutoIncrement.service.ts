import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { AutoIncrementOrdersService } from '../../AutoIncrementOrders/AutoIncrementOrders.service';

@Injectable()
export class BankTransactionAutoIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Reads the next cashflow number without advancing the sequence.
   */
  public getNextTransactionNumber = (
    trx?: Knex.Transaction,
  ): Promise<string> => {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'cashflow',
      trx,
    );
  };

  /**
   * Advances the cashflow sequence when automatic numbering is enabled.
   */
  public incrementNextTransactionNumber = (trx?: Knex.Transaction) => {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'cashflow',
      trx,
    );
  };
}
