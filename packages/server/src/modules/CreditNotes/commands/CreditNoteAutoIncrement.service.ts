import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';
import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';

@Injectable()
export class CreditNoteAutoIncrementService {
  constructor(
    private readonly autoIncrementOrdersService: AutoIncrementOrdersService,
  ) {}

  /**
   * Retrieve the next unique credit number.
   * @return {string}
   */
  public getNextCreditNumber(trx?: Knex.Transaction): Promise<string> {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'credit_note',
      trx,
    );
  }

  /**
   * Increment the credit note serial next number.
   */
  public incrementSerialNumber(trx?: Knex.Transaction) {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'credit_note',
      trx,
    );
  }
}
