import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';

@Injectable()
export class SaleReceiptIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Retrieve the next unique receipt number.
   * @param trx - The transaction that owns the receipt.
   * @return {string}
   */
  public getNextReceiptNumber(trx?: Knex.Transaction): Promise<string> {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'sales_receipts',
      trx,
    );
  }

  /**
   * Increment the receipt next number.
   * @param trx - The transaction that owns the receipt.
   */
  public incrementNextReceiptNumber(trx?: Knex.Transaction) {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'sales_receipts',
      trx,
    );
  }
}
