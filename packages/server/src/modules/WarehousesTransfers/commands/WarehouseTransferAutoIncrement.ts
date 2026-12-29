import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';
import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';

@Injectable()
export class WarehouseTransferAutoIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Retrieves the next warehouse transfer number.
   * @return {Promise<string>}
   */
  public getNextTransferNumber(): Promise<string> {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'warehouse_transfers',
    );
  }

  /**
   * Advances the next warehouse transfer number in the caller's transaction.
   */
  public incrementNextTransferNumber(trx?: Knex.Transaction) {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'warehouse_transfers',
      trx,
    );
  }
}
