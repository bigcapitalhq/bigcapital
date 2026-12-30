import { AutoIncrementOrdersService } from '@/modules/AutoIncrementOrders/AutoIncrementOrders.service';
import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';

@Injectable()
export class VendorCreditAutoIncrementService {
  /**
   * @param {AutoIncrementOrdersService} autoIncrementOrdersService - Auto increment orders service.
   */
  constructor(private autoIncrementOrdersService: AutoIncrementOrdersService) {}

  /**
   * Retrieve the next unique credit number.
   * @param trx - Transaction containing earlier counter increments.
   * @return {Promise<string>}
   */
  public getNextCreditNumber = (trx?: Knex.Transaction): Promise<string> => {
    return this.autoIncrementOrdersService.getNextTransactionNumber(
      'vendor_credit',
      trx,
    );
  };

  /**
   * Increment the vendor credit serial next number.
   */
  public incrementSerialNumber = (trx?: Knex.Transaction) => {
    return this.autoIncrementOrdersService.incrementSettingsNextNumber(
      'vendor_credit',
      trx,
    );
  };
}
