import { IBillEditedPayload, IBillEditingPayload } from '../Bills.types';
import { Inject, Injectable } from '@nestjs/common';
import { BillsValidators } from './BillsValidators.service';
import { ItemsEntriesService } from '@/modules/Items/ItemsEntries.service';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BillDTOTransformer } from './BillDTOTransformer.service';
import { Bill } from '../models/Bill';
import { events } from '@/common/events/events';
import { Vendor } from '@/modules/Vendors/models/Vendor';
import { Knex } from 'knex';
import { BillLandedCostsBridge } from '../integrations/BillLandedCostsBridge';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditBillDto } from '../dtos/Bill.dto';
import { BatchAllocationsBridge } from '@/modules/TransactionItemEntry/integrations/BatchAllocationsBridge';

@Injectable()
export class EditBillService {
  constructor(
    private validators: BillsValidators,
    private itemsEntriesService: ItemsEntriesService,
    private uow: UnitOfWork,
    private eventPublisher: EventEmitter2,
    private landedCostsBridge: BillLandedCostsBridge,
    private transformerDTO: BillDTOTransformer,
    private batchAllocationsBridge: BatchAllocationsBridge,

    @Inject(Bill.name) private billModel: TenantModelProxy<typeof Bill>,
    @Inject(Vendor.name) private vendorModel: TenantModelProxy<typeof Vendor>,
  ) {}

  /**
   * Edits details of the given bill id with associated entries.
   *
   * Precedures:
   * -------
   * - Update the bill transaction on the storage.
   * - Update the bill entries on the storage and insert the not have id and delete
   *   once that not presented.
   * - Increment the diff amount on the given vendor id.
   * - Re-write the inventory transactions.
   * - Re-write the bill journal transactions.
   * ------
   * @param {Integer} billId - The given bill id.
   * @param {IBillEditDTO} billDTO - The given new bill details.
   * @return {Promise<IBill>}
   */
  public async editBill(billId: number, billDTO: EditBillDto): Promise<Bill> {
    // Edits bill transactions and associated transactions under UOW envirement.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the edit operation against the locked bill row.
      const { oldBill, billObj } = await this.validate(billId, billDTO, trx);
      // Triggers `onBillEditing` event.
      await this.eventPublisher.emitAsync(events.bill.onEditing, {
        oldBill,
        billDTO,
        trx,
      } as IBillEditingPayload);

      // Update the bill transaction.
      const bill = await this.billModel()
        .query(trx)
        .upsertGraphAndFetch({
          id: billId,
          ...billObj,
        });

      // Replaces the batch allocations of the bill entries.
      await this.batchAllocationsBridge.syncEntriesAllocations(
        'Bill',
        bill.id,
        billDTO.entries,
        trx,
      );

      // Triggers event `onBillEdited`.
      await this.eventPublisher.emitAsync(events.bill.onEdited, {
        oldBill,
        bill,
        billDTO,
        trx,
      } as IBillEditedPayload);

      return bill;
    });
  }

  /**
   * Validates the edit bill operation against the locked bill row: existence,
   * vendor, bill number uniqueness, items entries, landed cost entries and
   * the bill amount against the paid amount.
   * @param {number} billId - Bill id.
   * @param {EditBillDto} billDTO - Bill edit DTO.
   * @param {Knex.Transaction} trx - Locks the bill row (FOR UPDATE).
   * @returns {Promise<{ oldBill: Bill, billObj: Bill }>}
   */
  async validate(
    billId: number,
    billDTO: EditBillDto,
    trx: Knex.Transaction,
  ): Promise<{ oldBill: Bill; billObj: Bill }> {
    // Retrieve the given bill with a row lock or throw not found error.
    const oldBill = await this.billModel()
      .query(trx)
      .findById(billId)
      .forUpdate()
      .withGraphFetched('entries')
      .throwIfNotFound();

    // Retrieve vendor details or throw not found service error.
    const vendor = await this.vendorModel()
      .query(trx)
      .findById(billDTO.vendorId)
      .throwIfNotFound();

    // Validate bill number uniqiness on the storage.
    if (billDTO.billNumber) {
      await this.validators.validateBillNumberExists(
        billDTO.billNumber,
        billId,
        trx,
      );
    }
    // Validate the entries ids existance.
    await this.itemsEntriesService.validateEntriesIdsExistance(
      billId,
      'Bill',
      billDTO.entries,
    );
    // Validate the items ids existance on the storage.
    await this.itemsEntriesService.validateItemsIdsExistance(billDTO.entries);
    // Accept the purchasable items only.
    await this.itemsEntriesService.validateNonPurchasableEntriesItems(
      billDTO.entries,
    );
    // Validate entries have an item or a description with a cost account.
    await this.itemsEntriesService.validateEntriesItemOrAccount(
      billDTO.entries,
      'costAccountId',
    );

    // Transforms the bill DTO to model object.
    const billObj = await this.transformerDTO.billDTOToModel(
      billDTO,
      vendor,
      oldBill,
    );
    // Validate landed cost entries against the bill edit operation.
    this.landedCostsBridge.validateBillEditEntries(
      oldBill.entries,
      billObj.entries,
    );
    /*
     * Validate bill total amount should be bigger than paid amount
     * against the locked row.
     */
    this.validators.validateBillAmountBiggerPaidAmount(
      billObj.amount,
      oldBill.paymentAmount,
    );
    return { oldBill, billObj };
  }
}
