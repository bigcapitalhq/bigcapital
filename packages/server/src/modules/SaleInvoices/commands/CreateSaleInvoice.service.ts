import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import {
  ISaleInvoiceCreatedPayload,
  ISaleInvoiceCreatingPaylaod,
} from '../SaleInvoice.types';
import { ItemsEntriesService } from '@/modules/Items/ItemsEntries.service';
import { CommandSaleInvoiceValidators } from './CommandSaleInvoiceValidators.service';
import { SaleInvoiceIncrement } from './SaleInvoiceIncrement.service';
import { CommandSaleInvoiceDTOTransformer } from './CommandSaleInvoiceDTOTransformer.service';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { SaleEstimateValidators } from '@/modules/SaleEstimates/commands/SaleEstimateValidators.service';
import { SaleInvoice } from '../models/SaleInvoice';
import { SaleEstimate } from '@/modules/SaleEstimates/models/SaleEstimate';
import { Customer } from '@/modules/Customers/models/Customer';
import { Account } from '@/modules/Accounts/models/Account.model';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { SubscriptionAccessService } from '@/modules/Subscription/access/SubscriptionAccess.service';
import { CreateSaleInvoiceDto } from '../dtos/SaleInvoice.dto';
import { BatchAllocationsBridge } from '@/modules/TransactionItemEntry/integrations/BatchAllocationsBridge';

@Injectable()
export class CreateSaleInvoice {
  /**
   * Provides the validators, models and transaction services needed to create an invoice.
   * @param {ItemsEntriesService} itemsEntriesService - Items entries service.
   * @param {CommandSaleInvoiceValidators} validators - Command sale invoice validators.
   * @param {SaleInvoiceIncrement} invoiceIncrement - Reserves invoice numbers.
   * @param {CommandSaleInvoiceDTOTransformer} transformerDTO - Command sale invoice DTO transformer.
   * @param {EventEmitter2} eventPublisher - Event emitter.
   * @param {SaleEstimateValidators} commandEstimateValidators - Command sale estimate validators.
   * @param {UnitOfWork} uow - Unit of work.
   * @param {TenantModelProxy<typeof SaleInvoice>} saleInvoiceModel - Sale invoice model.
   * @param {TenantModelProxy<typeof SaleEstimate>} saleEstimateModel - Sale estimate model.
   * @param {TenantModelProxy<typeof Customer>} customerModel - Customer model.
   * @param {TenantModelProxy<typeof Account>} accountModel - Account model.
   */
  constructor(
    private readonly itemsEntriesService: ItemsEntriesService,
    private readonly validators: CommandSaleInvoiceValidators,
    private readonly invoiceIncrement: SaleInvoiceIncrement,
    private readonly transformerDTO: CommandSaleInvoiceDTOTransformer,
    private readonly eventPublisher: EventEmitter2,
    private readonly commandEstimateValidators: SaleEstimateValidators,
    private readonly uow: UnitOfWork,
    private readonly subscriptionAccess: SubscriptionAccessService,
    private readonly batchAllocationsBridge: BatchAllocationsBridge,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(SaleEstimate.name)
    private readonly saleEstimateModel: TenantModelProxy<typeof SaleEstimate>,

    @Inject(Customer.name)
    private readonly customerModel: TenantModelProxy<typeof Customer>,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Creates the invoice, its lines and its journal entries in one transaction.
   * @async
   * @param {CreateSaleInvoiceDto} saleInvoiceDTO - Sale invoice object DTO.
   * @param {Knex.Transaction} trx - Optional transaction supplied by the caller.
   * @return {Promise<SaleInvoice>}
   */
  public createSaleInvoice = async (
    saleInvoiceDTO: CreateSaleInvoiceDto,
    trx?: Knex.Transaction,
  ): Promise<SaleInvoice> => {
    // Validate the organization can still write data (Cloud subscription access).
    await this.subscriptionAccess.assertCanWrite();

    // Validate customer existence.
    const customer = await this.customerModel()
      .query(trx)
      .findById(saleInvoiceDTO.customerId)
      .throwIfNotFound();

    // Validate the from estimate id exists on the storage.
    if (saleInvoiceDTO.fromEstimateId) {
      const fromEstimate = await this.saleEstimateModel()
        .query(trx)
        .findById(saleInvoiceDTO.fromEstimateId)
        .throwIfNotFound();

      // Validate the sale estimate is not already converted to invoice.
      this.commandEstimateValidators.validateEstimateNotConverted(fromEstimate);
    }
    // Validate items ids existance.
    await this.itemsEntriesService.validateItemsIdsExistance(
      saleInvoiceDTO.entries,
    );
    // Validate items should be sellable items.
    await this.itemsEntriesService.validateNonSellableEntriesItems(
      saleInvoiceDTO.entries,
    );
    // Validate entries have an item or a description with a sell account.
    await this.itemsEntriesService.validateEntriesItemOrAccount(
      saleInvoiceDTO.entries,
      'sellAccountId',
    );
    // Transform the create DTO to a model before acquiring the posting locks.
    const saleInvoiceObj = await this.transformerDTO.transformDTOToModel(
      customer,
      saleInvoiceDTO,
    );
    // Create the invoice and associated transactions in the same unit of work.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validate the invoice number's uniqueness in the transaction that assigns it.
      saleInvoiceObj.invoiceNo =
        await this.invoiceIncrement.resolveInvoiceNumber(
          saleInvoiceDTO.invoiceNo,
          trx,
        );
      this.validators.validateInvoiceNoRequire(saleInvoiceObj.invoiceNo);
      await this.validators.validateInvoiceNumberUnique(
        saleInvoiceObj.invoiceNo,
        undefined,
        trx,
      );

      // Triggers `onSaleInvoiceCreating` event.
      await this.eventPublisher.emitAsync(events.saleInvoice.onCreating, {
        saleInvoiceDTO,
        trx,
      } as ISaleInvoiceCreatingPaylaod);

      if (saleInvoiceObj.deliveredAt) {
        await this.lockPostingRows(saleInvoiceObj, trx);
      }

      // Create sale invoice graph to the storage.
      const saleInvoice = await this.saleInvoiceModel()
        .query(trx)
        .upsertGraph(saleInvoiceObj);

      // Replaces the batch allocations of the invoice entries.
      await this.batchAllocationsBridge.syncEntriesAllocations(
        'SaleInvoice',
        saleInvoice.id,
        saleInvoiceDTO.entries,
        trx,
      );

      const eventPayload: ISaleInvoiceCreatedPayload = {
        saleInvoice,
        saleInvoiceDTO,
        saleInvoiceId: saleInvoice.id,
        trx,
      };
      // Triggers the event `onSaleInvoiceCreated`.
      await this.eventPublisher.emitAsync(
        events.saleInvoice.onCreated,
        eventPayload,
      );
      return saleInvoice;
    }, trx);
  };

  /** Locks the balances before invoice and line inserts take shared foreign key locks. */
  private async lockPostingRows(invoice: SaleInvoice, trx: Knex.Transaction) {
    await this.customerModel()
      .query(trx)
      .findById(invoice.customerId)
      .select('id')
      .forUpdate()
      .throwIfNotFound();

    // Transformed entries include the item's default income account as well as overrides.
    const accountIds = invoice.entries.map(
      /** Reads the account credited by the invoice ledger. */
      (entry) => entry.sellAccountId,
    );
    await this.accountModel().lockForPosting(accountIds, trx);
  }
}
