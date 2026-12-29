import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { AutoIncrementOrdersService } from '../../AutoIncrementOrders/AutoIncrementOrders.service';

@Injectable()
export class SaleInvoiceIncrement {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Retrieves the next unique invoice number.
   * @param {number} tenantId - Tenant id.
   * @return {Promise<string>}
   */
  public getNextInvoiceNumber(trx?: Knex.Transaction): Promise<string> {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'sales_invoices',
      trx,
    );
  }

  /**
   * Increment the invoice next number.
   * @param {number} tenantId -
   */
  public incrementNextInvoiceNumber(trx?: Knex.Transaction) {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'sales_invoices',
      trx,
    );
  }
}
