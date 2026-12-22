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

const VENDOR_FINANCIAL_HISTORY_TABLES = [
  ['bills', 'vendorId'],
  ['bills_payments', 'vendorId'],
  ['vendor_credits', 'vendorId'],
  ['accounts_transactions', 'contactId'],
  ['manual_journals_entries', 'contactId'],
  ['expenses_transactions', 'payeeId'],
  ['recurring_journal_entries', 'contactId'],
  ['projects', 'contactId'],
] as const;

@Injectable()
export class EditVendorService {
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly transformDTO: CreateEditVendorDTOService,

    @Inject(Vendor.name)
    private readonly vendorModel: TenantModelProxy<typeof Vendor>,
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
   * Checks whether the vendor is referenced by any financial table.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {number} vendorId - Vendor id.
   */
  private async hasFinancialHistory(
    trx: Knex.Transaction,
    vendorId: number,
  ): Promise<boolean> {
    for (const [table, column] of VENDOR_FINANCIAL_HISTORY_TABLES) {
      const record = await trx(table).where(column, vendorId).first('id');

      if (record) {
        return true;
      }
    }
    return false;
  }
}
