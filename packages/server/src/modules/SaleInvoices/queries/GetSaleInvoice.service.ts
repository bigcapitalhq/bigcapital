import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { SaleInvoice } from '../models/SaleInvoice';
import { SaleInvoiceTransformer } from './SaleInvoice.transformer';
import { attachInvoiceSalesChannels } from './attachInvoiceSalesChannels';
import { CommandSaleInvoiceValidators } from '../commands/CommandSaleInvoiceValidators.service';
import { events } from '@/common/events/events';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { SalesChannelRecord } from '@/modules/SalesChannels/models/SalesChannelRecord';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { SaleInvoiceResponseDto } from '../dtos/SaleInvoiceResponse.dto';

@Injectable()
export class GetSaleInvoice {
  /**
   * Loads the invoice and its posting channel from the same tenant.
   */
  constructor(
    private transformer: TransformerInjectable,
    private validators: CommandSaleInvoiceValidators,
    private eventPublisher: EventEmitter2,
    private featuresManager: FeaturesManager,

    @Inject(SaleInvoice.name)
    private saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,
  ) {}

  /**
   * Retrieves invoice details for internal use without counting a view.
   * @param saleInvoiceId - The invoice to load.
   * @param trx - The transaction used for the lookup, when available.
   * @return The invoice and its associated entries.
   */
  public async getSaleInvoice(
    saleInvoiceId: number,
    trx?: Knex.Transaction,
  ): Promise<SaleInvoiceResponseDto> {
    const saleInvoice = await this.saleInvoiceModel()
      .query(trx)
      .findById(saleInvoiceId)
      .withGraphFetched('entries.item')
      .withGraphFetched('entries.batch')
      .withGraphFetched('entries.batches.batch')
      .withGraphFetched('entries.tax')
      .withGraphFetched('customer')
      .withGraphFetched('branch')
      .withGraphFetched('taxes.taxRate')
      .withGraphFetched('attachments')
      .withGraphFetched('paymentMethods');

    // Validates the given sale invoice existance.
    this.validators.validateInvoiceExistance(saleInvoice);

    // Only exposes the batch movements when batch tracking is enabled.
    const isBatchTrackingEnabled = await this.featuresManager.accessible(
      Features.BATCH_TRACKING,
    );
    const transformed = await this.transformer.transform(
      saleInvoice,
      new SaleInvoiceTransformer(),
      { includeBatches: Boolean(isBatchTrackingEnabled) },
    );
    await attachInvoiceSalesChannels(
      this.salesChannelRecordModel,
      [transformed],
      trx,
    );
    return transformed;
  }

  /**
   * Counts a successful request for the invoice details once.
   */
  public async viewSaleInvoice(saleInvoiceId: number) {
    const invoice = await this.getSaleInvoice(saleInvoiceId);
    // Triggers the `onSaleInvoiceItemViewed` event.
    await this.eventPublisher.emitAsync(events.saleInvoice.onViewed, {
      saleInvoiceId,
    });
    return invoice;
  }
}
