import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { ERRORS } from '../constants';
import { SaleReceipt } from '../models/SaleReceipt';
import { Account } from '@/modules/Accounts/models/Account.model';
import { ServiceError } from '@/modules/Items/ServiceError';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { ACCOUNT_PARENT_TYPE } from '@/constants/accounts';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class SaleReceiptValidators {
  /**
   * Provides access to the receipt, its deposit account and its current postings.
   */
  constructor(
    private readonly ledgerStorage: LedgerStorageService,

    @Inject(SaleReceipt.name)
    private saleReceiptModel: TenantModelProxy<typeof SaleReceipt>,

    @Inject(Account.name)
    private accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Rejects changes to receipts with a reconciled posting.
   */
  public validateReceiptNotReconciled(
    saleReceiptId: number,
    trx: Knex.Transaction,
  ): Promise<void> {
    return this.ledgerStorage.validateReferenceNotReconciled(
      saleReceiptId,
      'SaleReceipt',
      trx,
    );
  }

  /**
   * Validates the sale receipt existence.
   * @param {SaleEstimate | undefined | null} estimate
   */
  public validateReceiptExistence(receipt: SaleReceipt | undefined | null) {
    if (!receipt) {
      throw new ServiceError(ERRORS.SALE_RECEIPT_NOT_FOUND);
    }
  }

  /**
   * Validates the receipt not closed.
   * @param {SaleReceipt} receipt
   */
  public validateReceiptNotClosed(receipt: SaleReceipt) {
    if (receipt.isClosed) {
      throw new ServiceError(ERRORS.SALE_RECEIPT_IS_ALREADY_CLOSED);
    }
  }

  /**
   * Validate whether sale receipt deposit account exists on the storage.
   * @param {number} accountId - Account id.
   */
  public async validateReceiptDepositAccountExistence(
    accountId: number,
    trx?: Knex.Transaction,
  ) {
    const depositAccount = await this.accountModel()
      .query(trx)
      .findById(accountId);

    if (!depositAccount) {
      throw new ServiceError(ERRORS.DEPOSIT_ACCOUNT_NOT_FOUND);
    }
    if (!depositAccount.isParentType(ACCOUNT_PARENT_TYPE.CURRENT_ASSET)) {
      throw new ServiceError(ERRORS.DEPOSIT_ACCOUNT_NOT_CURRENT_ASSET);
    }
  }

  /**
   * Validate sale receipt number uniqueness on the storage.
   * @param {string} receiptNumber -
   * @param {number} notReceiptId -
   */
  public async validateReceiptNumberUnique(
    receiptNumber: string,
    notReceiptId?: number,
    trx?: Knex.Transaction,
  ) {
    const saleReceipt = await this.saleReceiptModel()
      .query(trx)
      .findOne('receipt_number', receiptNumber)
      .onBuild((builder) => {
        if (notReceiptId) {
          builder.whereNot('id', notReceiptId);
        }
      });

    if (saleReceipt) {
      throw new ServiceError(ERRORS.SALE_RECEIPT_NUMBER_NOT_UNIQUE);
    }
  }

  /**
   * Validate the sale receipt number require.
   * @param {ISaleReceipt} saleReceipt
   */
  public validateReceiptNoRequire(receiptNumber: string) {
    if (!receiptNumber) {
      throw new ServiceError(ERRORS.SALE_RECEIPT_NO_IS_REQUIRED);
    }
  }

  /**
   * Validate the given customer has no sales receipts.
   * @param {number} customerId - Customer id.
   */
  public async validateCustomerHasNoReceipts(customerId: number) {
    const receipts = await this.saleReceiptModel()
      .query()
      .where('customer_id', customerId);

    if (receipts.length > 0) {
      throw new ServiceError(ERRORS.CUSTOMER_HAS_SALES_INVOICES);
    }
  }
}
