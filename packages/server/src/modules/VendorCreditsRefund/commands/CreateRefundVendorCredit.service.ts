import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';

import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  IRefundVendorCreditCreatedPayload,
  IRefundVendorCreditCreatingPayload,
} from '../types/VendorCreditRefund.types';
import { Account } from '@/modules/Accounts/models/Account.model';
import { VendorCredit } from '@/modules/VendorCredit/models/VendorCredit';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { RefundVendorCredit } from '../models/RefundVendorCredit';
import { BranchTransactionDTOTransformer } from '@/modules/Branches/integrations/BranchTransactionDTOTransform';
import { IVendorCreditCreatePayload } from '@/modules/VendorCredit/types/VendorCredit.types';
import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from '../constants';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { RefundVendorCreditDto } from '../dtos/RefundVendorCredit.dto';

@Injectable()
export class CreateRefundVendorCredit {
  /**
   * @param {UnitOfWork} uow - Unit of work.
   * @param {EventEmitter2} eventPublisher - Event emitter.
   * @param {BranchTransactionDTOTransformer} branchDTOTransform - Branch transaction DTO transformer.
   * @param {TenantModelProxy<typeof RefundVendorCredit>} refundVendorCreditModel - Refund vendor credit model.
   * @param {TenantModelProxy<typeof Account>} accountModel - Account model.
   * @param {TenantModelProxy<typeof VendorCredit>} vendorCreditModel - Vendor credit model.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,
    private readonly branchDTOTransform: BranchTransactionDTOTransformer,

    @Inject(RefundVendorCredit.name)
    private readonly refundVendorCreditModel: TenantModelProxy<
      typeof RefundVendorCredit
    >,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(VendorCredit.name)
    private readonly vendorCreditModel: TenantModelProxy<typeof VendorCredit>,
  ) {}

  /**
   * Creates a refund vendor credit.
   * @param {number} vendorCreditId
   * @param {RefundVendorCreditDto} refundVendorCreditDTO
   * @returns {Promise<IRefundVendorCredit>}
   */
  public createRefund = async (
    vendorCreditId: number,
    refundVendorCreditDTO: RefundVendorCreditDto,
    trx?: Knex.Transaction,
  ): Promise<RefundVendorCredit> => {
    // Saves refund vendor credit with associated transactions.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the refund operation against the locked vendor credit row.
      const { vendorCredit } = await this.validate(
        vendorCreditId,
        refundVendorCreditDTO,
        trx,
      );
      // Triggers `onVendorCreditRefundCreate` event.
      await this.eventPublisher.emitAsync(events.vendorCredit.onRefundCreate, {
        vendorCreditId,
        refundVendorCreditDTO,
      } as IVendorCreditCreatePayload);

      const refundCreditObj = await this.transformDTOToModel(
        vendorCredit,
        refundVendorCreditDTO,
      );
      const eventPayload = {
        vendorCredit,
        trx,
        refundVendorCreditDTO,
      } as IRefundVendorCreditCreatingPayload;

      // Triggers `onVendorCreditRefundCreating` event.
      await this.eventPublisher.emitAsync(
        events.vendorCredit.onRefundCreating,
        eventPayload as IRefundVendorCreditCreatingPayload,
      );
      // Inserts refund vendor credit to the storage layer.
      const refundVendorCredit = await this.refundVendorCreditModel()
        .query(trx)
        .insertAndFetch(refundCreditObj);

      // Triggers `onVendorCreditCreated` event.
      await this.eventPublisher.emitAsync(events.vendorCredit.onRefundCreated, {
        ...eventPayload,
        refundVendorCredit,
      } as IRefundVendorCreditCreatedPayload);

      return refundVendorCredit;
    }, trx);
  };

  /**
   * Validates the refund vendor credit operation against the locked vendor
   * credit row.
   * @param {number} vendorCreditId - The vendor credit id.
   * @param {RefundVendorCreditDto} refundVendorCreditDTO - The refund DTO.
   * @param {Knex.Transaction} trx - Locks the vendor credit row (FOR UPDATE).
   * @returns {Promise<{ vendorCredit: VendorCredit }>}
   */
  async validate(
    vendorCreditId: number,
    refundVendorCreditDTO: RefundVendorCreditDto,
    trx: Knex.Transaction,
  ): Promise<{ vendorCredit: VendorCredit }> {
    // Retrieve the deposit account or throw not found service error.
    const depositAccount = await this.accountModel()
      .query(trx)
      .findById(refundVendorCreditDTO.depositAccountId)
      .throwIfNotFound();

    // Validate refund deposit account type.
    this.validateRefundDepositAccountType(depositAccount);

    // Retrieve the vendor credit with a row lock or throw not found service error.
    const vendorCredit = await this.vendorCreditModel()
      .query(trx)
      .findById(vendorCreditId)
      .forUpdate()
      .throwIfNotFound();

    // Validate vendor credit has remaining credit against the locked row.
    this.validateVendorCreditRemainingCredit(
      vendorCredit,
      refundVendorCreditDTO.amount,
    );
    return { vendorCredit };
  }

  /**
   * Transformes the refund DTO to refund vendor credit model.
   * @param {VendorCredit} vendorCredit -
   * @param {RefundVendorCreditDto} vendorCreditDTO
   * @returns {IRefundVendorCredit}
   */
  public transformDTOToModel = async (
    vendorCredit: VendorCredit,
    vendorCreditDTO: RefundVendorCreditDto,
  ) => {
    const initialDTO = {
      vendorCreditId: vendorCredit.id,
      ...vendorCreditDTO,
      currencyCode: vendorCredit.currencyCode,
      exchangeRate: vendorCreditDTO.exchangeRate || 1,
    };
    return this.branchDTOTransform.transformDTO(initialDTO);
  };

  /**
   * Validate the deposit refund account type.
   * @param {Account} account
   */
  public validateRefundDepositAccountType(account: Account) {
    const supportedTypes = ['bank', 'cash', 'fixed-asset'];

    if (supportedTypes.indexOf(account.accountType) === -1) {
      throw new ServiceError(ERRORS.DEPOSIT_ACCOUNT_INVALID_TYPE);
    }
  }

  /**
   * Requires a published vendor credit with enough remaining credit to refund.
   * @param {VendorCredit} vendorCredit
   * @param {number} amount
   */
  public validateVendorCreditRemainingCredit(
    vendorCredit: VendorCredit,
    amount: number,
  ) {
    if (!vendorCredit.isPublished) {
      throw new ServiceError(ERRORS.VENDOR_CREDIT_NOT_PUBLISHED);
    }
    if (vendorCredit.creditsRemaining < amount) {
      throw new ServiceError(ERRORS.VENDOR_CREDIT_HAS_NO_CREDITS_REMAINING);
    }
  }
}
