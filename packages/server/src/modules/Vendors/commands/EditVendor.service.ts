import {
  IVendorEventEditedPayload,
  IVendorEventEditingPayload,
} from '../types/Vendors.types';
import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { CreateEditVendorDTOService } from './CreateEditVendorDTO';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { Vendor } from '../models/Vendor';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditVendorDto } from '../dtos/EditVendor.dto';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from '../constants';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { Bill } from '@/modules/Bills/models/Bill';
import { BillPayment } from '@/modules/BillPayments/models/BillPayment';
import { RecurringJournalEntry } from '@/modules/EE/RecurringJournals/models/RecurringJournalEntry';
import { Expense } from '@/modules/Expenses/models/Expense.model';
import { ManualJournalEntry } from '@/modules/ManualJournals/models/ManualJournalEntry';
import { ManualJournalProject } from '@/modules/ManualJournals/models/ManualJournalProject';
import { VendorCredit } from '@/modules/VendorCredit/models/VendorCredit';

@Injectable()
export class EditVendorService {
  /**
   * @param {EventEmitter2} eventPublisher - Event emitter service.
   * @param {UnitOfWork} uow - Unit of work service.
   * @param {CreateEditVendorDTOService} transformDTO - Vendor DTO transformer.
   * @param {TenantModelProxy<typeof Vendor>} vendorModel - Vendor model.
   * @param {TenantModelProxy<typeof Bill>} billModel - Bill model.
   * @param {TenantModelProxy<typeof BillPayment>} billPaymentModel - Bill payment model.
   * @param {TenantModelProxy<typeof VendorCredit>} vendorCreditModel - Vendor credit model.
   * @param {TenantModelProxy<typeof AccountTransaction>} accountTransactionModel - Account transaction model.
   * @param {TenantModelProxy<typeof ManualJournalEntry>} manualJournalEntryModel - Manual journal entry model.
   * @param {TenantModelProxy<typeof Expense>} expenseModel - Expense model.
   * @param {TenantModelProxy<typeof RecurringJournalEntry>} recurringJournalEntryModel - Recurring journal entry model.
   * @param {TenantModelProxy<typeof ManualJournalProject>} manualJournalProjectModel - Manual journal project model.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly transformDTO: CreateEditVendorDTOService,

    @Inject(Vendor.name)
    private readonly vendorModel: TenantModelProxy<typeof Vendor>,

    @Inject(Bill.name)
    private readonly billModel: TenantModelProxy<typeof Bill>,

    @Inject(BillPayment.name)
    private readonly billPaymentModel: TenantModelProxy<typeof BillPayment>,

    @Inject(VendorCredit.name)
    private readonly vendorCreditModel: TenantModelProxy<typeof VendorCredit>,

    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(ManualJournalEntry.name)
    private readonly manualJournalEntryModel: TenantModelProxy<
      typeof ManualJournalEntry
    >,

    @Inject(Expense.name)
    private readonly expenseModel: TenantModelProxy<typeof Expense>,

    @Inject(RecurringJournalEntry.name)
    private readonly recurringJournalEntryModel: TenantModelProxy<
      typeof RecurringJournalEntry
    >,

    @Inject(ManualJournalProject.name)
    private readonly manualJournalProjectModel: TenantModelProxy<
      typeof ManualJournalProject
    >,
  ) {}

  /**
   * Edits details of the given vendor.
   * @param   {number} vendorId -
   * @param   {IVendorEditDTO} vendorDTO -
   * @returns {Promise<IVendor>}
   */
  public async editVendor(vendorId: number, vendorDTO: EditVendorDto) {
    // Retrieve the vendor or throw not found error.
    const oldVendor = await this.vendorModel()
      .query()
      .findById(vendorId)
      .throwIfNotFound();

    // Transforms vendor DTO to object.
    const vendorObj = this.transformDTO.transformEditDTO(vendorDTO);

    // Edits vendor contact under unit-of-work environment.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Prevents changing the currency when the vendor has financial history.
      await this.validateCurrencyChange(trx, oldVendor, vendorDTO);

      // Triggers `onVendorEditing` event.
      await this.eventPublisher.emitAsync(events.vendors.onEditing, {
        trx,
        vendorDTO,
      } as IVendorEventEditingPayload);

      // Edits the vendor contact.
      const vendor = await this.vendorModel()
        .query()
        .updateAndFetchById(vendorId, {
          ...vendorObj,
        });

      // Triggers `onVendorEdited` event.
      await this.eventPublisher.emitAsync(events.vendors.onEdited, {
        vendorId,
        vendor,
        trx,
      } as IVendorEventEditedPayload);

      return vendor;
    });
  }

  /**
   * Validates that the vendor currency can only change when there is no
   * existing financial history or balance.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {Vendor} oldVendor - Existing vendor.
   * @param {EditVendorDto} vendorDTO - Edit DTO.
   */
  private async validateCurrencyChange(
    trx: Knex.Transaction,
    oldVendor: Vendor,
    vendorDTO: EditVendorDto,
  ): Promise<void> {
    const nextCurrencyCode =
      typeof vendorDTO.currencyCode === 'string'
        ? vendorDTO.currencyCode.trim()
        : '';
    const isCurrencyChanged =
      Boolean(nextCurrencyCode) && nextCurrencyCode !== oldVendor.currencyCode;

    if (!isCurrencyChanged) {
      return;
    }
    const hasBalance =
      Number(oldVendor.balance ?? 0) !== 0 ||
      Number(oldVendor.openingBalance ?? 0) !== 0;

    if (hasBalance || (await this.hasFinancialHistory(trx, oldVendor.id))) {
      throw new ServiceError(
        ERRORS.VENDOR_CANNOT_CHANGE_CURRENCY,
        'Cannot change currency: the contact has existing transactions or financial history.',
      );
    }
  }

  /**
   * Checks whether the vendor is referenced by any financial model.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {number} vendorId - Vendor id.
   */
  private async hasFinancialHistory(
    trx: Knex.Transaction,
    vendorId: number,
  ): Promise<boolean> {
    const checks: Array<() => Promise<unknown>> = [
      () => this.billModel().query(trx).where('vendorId', vendorId).first('id'),
      () =>
        this.billPaymentModel()
          .query(trx)
          .where('vendorId', vendorId)
          .first('id'),
      () =>
        this.vendorCreditModel()
          .query(trx)
          .where('vendorId', vendorId)
          .first('id'),
      () =>
        this.accountTransactionModel()
          .query(trx)
          .where('contactId', vendorId)
          .first('id'),
      () =>
        this.manualJournalEntryModel()
          .query(trx)
          .where('contactId', vendorId)
          .first('id'),
      () =>
        this.expenseModel().query(trx).where('payeeId', vendorId).first('id'),
      () =>
        this.recurringJournalEntryModel()
          .query(trx)
          .where('contactId', vendorId)
          .first('id'),
      () =>
        this.manualJournalProjectModel()
          .query(trx)
          .where('contactId', vendorId)
          .first('id'),
    ];
    for (const check of checks) {
      if (await check()) {
        return true;
      }
    }
    return false;
  }
}
