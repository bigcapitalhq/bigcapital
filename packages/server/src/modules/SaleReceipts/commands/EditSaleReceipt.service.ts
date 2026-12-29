import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import {
  ISaleReceiptEditedPayload,
  ISaleReceiptEditingPayload,
} from '../types/SaleReceipts.types';
import { SaleReceiptValidators } from './SaleReceiptValidators.service';
import { SaleReceiptDTOTransformer } from './SaleReceiptDTOTransformer.service';
import { SaleReceipt } from '../models/SaleReceipt';
import { ItemsEntriesService } from '@/modules/Items/ItemsEntries.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { Customer } from '@/modules/Customers/models/Customer';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditSaleReceiptDto } from '../dtos/SaleReceipt.dto';

@Injectable()
export class EditSaleReceipt {
  constructor(
    private readonly itemsEntriesService: ItemsEntriesService,
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly validators: SaleReceiptValidators,
    private readonly dtoTransformer: SaleReceiptDTOTransformer,

    @Inject(SaleReceipt.name)
    private readonly saleReceiptModel: TenantModelProxy<typeof SaleReceipt>,

    @Inject(Customer.name)
    private readonly customerModel: TenantModelProxy<typeof Customer>,
  ) {}

  /**
   * Locks the receipt and validates its existing postings before preparing the edit.
   */
  private async validate(
    saleReceiptId: number,
    saleReceiptDTO: EditSaleReceiptDto,
    trx: Knex.Transaction,
  ) {
    const oldSaleReceipt = await this.saleReceiptModel()
      .query(trx)
      .findById(saleReceiptId)
      .forUpdate()
      .withGraphFetched('entries')
      .throwIfNotFound();

    await this.validators.validateReceiptNotReconciled(saleReceiptId, trx);

    // Retrieves the payment customer model.
    const paymentCustomer = await this.customerModel()
      .query(trx)
      .findById(saleReceiptDTO.customerId)
      .throwIfNotFound();

    // Transform sale receipt DTO to model.
    const saleReceiptObj = await this.dtoTransformer.transformDTOToModel(
      saleReceiptDTO,
      paymentCustomer,
      oldSaleReceipt,
      trx,
    );
    // Validate receipt deposit account existance and type.
    await this.validators.validateReceiptDepositAccountExistence(
      saleReceiptDTO.depositAccountId,
      trx,
    );
    // Validate items IDs existance on the storage.
    await this.itemsEntriesService.validateItemsIdsExistance(
      saleReceiptDTO.entries,
    );
    // Validate the sellable items.
    await this.itemsEntriesService.validateNonSellableEntriesItems(
      saleReceiptDTO.entries,
    );
    // Validate entries have an item or a description with a sell account.
    await this.itemsEntriesService.validateEntriesItemOrAccount(
      saleReceiptDTO.entries,
      'sellAccountId',
    );
    // Validate sale receipt number uniuqiness.
    if (saleReceiptDTO.receiptNumber) {
      await this.validators.validateReceiptNumberUnique(
        saleReceiptDTO.receiptNumber,
        saleReceiptId,
        trx,
      );
    }
    return { oldSaleReceipt, saleReceiptObj };
  }

  /**
   * Updates the receipt and its ledger entries in the same transaction.
   */
  public async editSaleReceipt(
    saleReceiptId: number,
    saleReceiptDTO: EditSaleReceiptDto,
  ) {
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const { oldSaleReceipt, saleReceiptObj } = await this.validate(
        saleReceiptId,
        saleReceiptDTO,
        trx,
      );

      // Triggers `onSaleReceiptsEditing` event.
      await this.eventPublisher.emitAsync(events.saleReceipt.onEditing, {
        oldSaleReceipt,
        saleReceiptDTO,
        trx,
      } as ISaleReceiptEditingPayload);

      // Upsert the receipt graph to the storage.
      const saleReceipt = await this.saleReceiptModel()
        .query(trx)
        .upsertGraphAndFetch({
          id: saleReceiptId,
          ...saleReceiptObj,
        });
      // Triggers `onSaleReceiptEdited` event.
      await this.eventPublisher.emitAsync(events.saleReceipt.onEdited, {
        oldSaleReceipt,
        saleReceipt,
        saleReceiptDTO,
        trx,
      } as ISaleReceiptEditedPayload);

      return saleReceipt;
    });
  }
}
