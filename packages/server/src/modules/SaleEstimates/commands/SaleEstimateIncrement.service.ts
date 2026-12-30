import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';
import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';

@Injectable()
export class SaleEstimateIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Retrieve the next unique estimate number.
   * @return {Promise<string>}
   */
  public getNextEstimateNumber(trx?: Knex.Transaction): Promise<string> {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'sales_estimates',
      trx,
    );
  }

  /**
   * Increment the estimate next number.
   */
  public incrementNextEstimateNumber(trx?: Knex.Transaction) {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'sales_estimates',
      trx,
    );
  }
}
