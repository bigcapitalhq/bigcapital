import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { sumBy } from 'lodash';
import {
  IVendorCreditApplyToBillsCreatedPayload,
  IVendorCreditApplyToInvoicesDTO,
  IVendorCreditApplyToInvoiceModel,
  IVendorCreditApplyToInvoicesModel,
} from '../types/VendorCreditApplyBills.types';
import { ERRORS } from '../VendorCreditsApplyBills.constants';
import { VendorCreditAppliedBill } from '../models/VendorCreditAppliedBill';
import { VendorCredit } from '@/modules/VendorCredit/models/VendorCredit';
import { BillPaymentValidators } from '@/modules/BillPayments/commands/BillPaymentValidators.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { Bill } from '@/modules/Bills/models/Bill';
import { ServiceError } from '@/modules/Items/ServiceError';
import { events } from '@/common/events/events';
import { VendorCreditDTOTransformService } from '@/modules/VendorCredit/commands/VendorCreditDTOTransform.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class ApplyVendorCreditToBillsService {
  /**
   * @param {UnitOfWork} uow - The unit of work service.
   * @param {EventEmitter2} eventPublisher - The event emitter service.
   * @param {BillPaymentValidators} billPaymentValidators - The bill payment validators service.
   * @param {TenantModelProxy<typeof VendorCreditAppliedBill>} vendorCreditAppliedBillModel - The vendor credit applied bill model.
   * @param {TenantModelProxy<typeof VendorCredit>} vendorCreditModel - The vendor credit model.
   */
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,
    private readonly billPaymentValidators: BillPaymentValidators,
    private readonly vendorCreditDTOTransform: VendorCreditDTOTransformService,

    @Inject(VendorCreditAppliedBill.name)
    private readonly vendorCreditAppliedBillModel: TenantModelProxy<
      typeof VendorCreditAppliedBill
    >,

    @Inject(VendorCredit.name)
    private readonly vendorCreditModel: TenantModelProxy<typeof VendorCredit>,
  ) {}

  /**
   * Apply credit note to the given invoices.
   * @param {number} creditNoteId
   * @param {IApplyCreditToInvoicesDTO} applyCreditToInvoicesDTO
   */
  public applyVendorCreditToBills = async (
    vendorCreditId: number,
    applyCreditToBillsDTO: IVendorCreditApplyToInvoicesDTO,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    // Saves vendor credit applied to bills under unit-of-work envirement.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the apply operation against the locked vendor credit
      // and bills rows.
      const { vendorCredit, vendorCreditAppliedModel } = await this.validate(
        vendorCreditId,
        applyCreditToBillsDTO,
        trx,
      );
      // Inserts vendor credit applied to bills graph to the storage layer.
      const vendorCreditAppliedBills = await this.vendorCreditAppliedBillModel()
        .query(trx)
        .insertGraph(vendorCreditAppliedModel.entries);

      // Triggers `IVendorCreditApplyToBillsCreatedPayload` event.
      await this.eventPublisher.emitAsync(
        events.vendorCredit.onApplyToInvoicesCreated,
        {
          trx,
          vendorCredit,
          vendorCreditAppliedBills,
        } as IVendorCreditApplyToBillsCreatedPayload,
      );
    }, trx);
  };

  /**
   * Validates the apply vendor credit to bills operation against the locked
   * vendor credit and bills rows.
   * @param {number} vendorCreditId - The vendor credit id.
   * @param {IVendorCreditApplyToInvoicesDTO} applyCreditToBillsDTO - Apply DTO.
   * @param {Knex.Transaction} trx - Locks the vendor credit and bill rows (FOR UPDATE).
   * @returns {Promise<{ vendorCredit: VendorCredit, vendorCreditAppliedModel: IVendorCreditApplyToInvoicesModel }>}
   */
  async validate(
    vendorCreditId: number,
    applyCreditToBillsDTO: IVendorCreditApplyToInvoicesDTO,
    trx: Knex.Transaction,
  ): Promise<{
    vendorCredit: VendorCredit;
    vendorCreditAppliedModel: IVendorCreditApplyToInvoicesModel;
  }> {
    // Retrieves the vendor credit with a row lock or throw not found service error.
    const vendorCredit = await this.vendorCreditModel()
      .query(trx)
      .findById(vendorCreditId)
      .forUpdate()
      .throwIfNotFound();

    // Transfomes credit apply to bills DTO to model object.
    const vendorCreditAppliedModel = this.transformApplyDTOToModel(
      applyCreditToBillsDTO,
      vendorCredit,
    );

    // Validate bills entries existance (locks the bill rows).
    const appliedBills =
      await this.billPaymentValidators.validateBillsExistance(
        vendorCreditAppliedModel.entries,
        vendorCredit.vendorId,
        trx,
      );

    // Validate bills has remaining amount to apply.
    this.validateBillsRemainingAmount(
      appliedBills,
      vendorCreditAppliedModel.entries,
    );
    // Validate vendor credit remaining credit amount against the locked row.
    this.vendorCreditDTOTransform.validateCreditRemainingAmount(
      vendorCredit,
      vendorCreditAppliedModel.amount,
    );
    return { vendorCredit, vendorCreditAppliedModel };
  }

  /**
   * Transformes apply DTO to model.
   * @param {IApplyCreditToInvoicesDTO} applyDTO
   * @param {ICreditNote} creditNote
   * @returns {IVendorCreditApplyToInvoicesModel}
   */
  private transformApplyDTOToModel = (
    applyDTO: IVendorCreditApplyToInvoicesDTO,
    vendorCredit: VendorCredit,
  ): IVendorCreditApplyToInvoicesModel => {
    const entries = applyDTO.entries.map((entry) => ({
      billId: entry.billId,
      amount: entry.amount,
      vendorCreditId: vendorCredit.id,
    }));
    const amount = sumBy(applyDTO.entries, 'amount');

    return {
      amount,
      entries,
    };
  };

  /**
   * Validate each bill has sufficient remaining amount for the credit
   * applied to it.
   * @param {Bill[]} bills
   * @param {IVendorCreditApplyToInvoiceModel[]} entries
   */
  private validateBillsRemainingAmount = (
    bills: Bill[],
    entries: IVendorCreditApplyToInvoiceModel[],
  ) => {
    const invalidBills = bills.filter((bill) => {
      const billEntries = entries.filter((entry) => entry.billId === bill.id);
      return bill.dueAmount < sumBy(billEntries, 'amount');
    });
    if (invalidBills.length > 0) {
      throw new ServiceError(ERRORS.BILLS_HAS_NO_REMAINING_AMOUNT);
    }
  };
}
