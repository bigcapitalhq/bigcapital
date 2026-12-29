import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { IBillCreatedPayload, IBillCreatingPayload } from '../Bills.types';
import { BillDTOTransformer } from './BillDTOTransformer.service';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BillsValidators } from './BillsValidators.service';
import { ItemsEntriesService } from '@/modules/Items/ItemsEntries.service';
import { Bill } from '../models/Bill';
import { Vendor } from '@/modules/Vendors/models/Vendor';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { SubscriptionAccessService } from '@/modules/Subscription/access/SubscriptionAccess.service';
import { CreateBillDto } from '../dtos/Bill.dto';
import { BatchAllocationsBridge } from '@/modules/TransactionItemEntry/integrations/BatchAllocationsBridge';

@Injectable()
export class CreateBill {
  constructor(
    private uow: UnitOfWork,
    private eventPublisher: EventEmitter2,
    private validators: BillsValidators,
    private itemsEntriesService: ItemsEntriesService,
    private transformerDTO: BillDTOTransformer,
    private subscriptionAccess: SubscriptionAccessService,
    private batchAllocationsBridge: BatchAllocationsBridge,

    @Inject(Bill.name)
    private billModel: TenantModelProxy<typeof Bill>,

    @Inject(Vendor.name)
    private vendorModel: TenantModelProxy<typeof Vendor>,
  ) {}

  /**
   * Creates a new bill and stored it to the storage.
   * ----
   * Precedures.
   * ----
   * - Insert bill transactions to the storage.
   * - Insert bill entries to the storage.
   * - Increment the given vendor id.
   * - Record bill journal transactions on the given accounts.
   * - Record bill items inventory transactions.
   * ----
   * @param  {IBillDTO} billDTO -
   * @return {Promise<IBill>}
   */
  public async createBill(
    billDTO: CreateBillDto,
    trx?: Knex.Transaction,
  ): Promise<Bill> {
    // Validate the organization can still write data (Cloud subscription access).
    await this.subscriptionAccess.assertCanWrite();

    // Retrieves the given bill vendor or throw not found error.
    const vendor = await this.vendorModel()
      .query(trx)
      .findById(billDTO.vendorId)
      .throwIfNotFound();

    /*
     * Validate the bill number uniqiness on the storage. Bills without a
     * number are skipped, as their number is optional.
     */
    if (billDTO.billNumber) {
      await this.validators.validateBillNumberExists(
        billDTO.billNumber,
        undefined,
        trx,
      );
    }

    // Validate items IDs existance.
    await this.itemsEntriesService.validateItemsIdsExistance(billDTO.entries);

    // Validate non-purchasable items.
    await this.itemsEntriesService.validateNonPurchasableEntriesItems(
      billDTO.entries,
    );
    // Validate entries have an item or a description with a cost account.
    await this.itemsEntriesService.validateEntriesItemOrAccount(
      billDTO.entries,
      'costAccountId',
    );
    // Validates the cost entries should be with inventory items.
    await this.validators.validateCostEntriesShouldBeInventoryItems(
      billDTO.entries,
    );
    // Transform the bill DTO to model object.
    const billObj = await this.transformerDTO.billDTOToModel(billDTO, vendor);

    // Write new bill transaction with associated transactions under UOW env.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Triggers `onBillCreating` event.
      await this.eventPublisher.emitAsync(events.bill.onCreating, {
        trx,
        billDTO,
      } as IBillCreatingPayload);

      // Inserts the bill graph object to the storage.
      const bill = await this.billModel()
        .query(trx)
        .upsertGraphAndFetch(billObj);

      // Replaces the batch allocations of the bill entries.
      await this.batchAllocationsBridge.syncEntriesAllocations(
        'Bill',
        bill.id,
        billDTO.entries,
        trx,
      );

      // Triggers `onBillCreated` event.
      await this.eventPublisher.emitAsync(events.bill.onCreated, {
        bill,
        billDTO,
        trx,
      } as IBillCreatedPayload);

      return bill;
    }, trx);
  }
}
