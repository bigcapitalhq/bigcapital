import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { AutoIncrementOrdersService } from '../../AutoIncrementOrders/AutoIncrementOrders.service';

@Injectable()
export class BankTransactionAutoIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /** Reserves the cashflow number without advancing the sequence. */
  public resolveTransactionNumber = (
    requestedNumber: string | undefined,
    trx: Knex.Transaction,
  ): Promise<string> => {
    return this.autoIncrementOrdersService.resolveTransactionNumber(
      'cashflow',
      requestedNumber,
      trx,
    );
  };

  /** Advances the cashflow sequence when automatic numbering is enabled. */
  public incrementNextTransactionNumber = (trx?: Knex.Transaction) => {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'cashflow',
      trx,
    );
  };
}
