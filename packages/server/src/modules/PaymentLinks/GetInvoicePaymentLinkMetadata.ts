import { ClsService } from 'nestjs-cls';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v5 as uuidv5 } from 'uuid';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { TransformerInjectable } from '../Transformer/TransformerInjectable.service';
import { PaymentLink } from './models/PaymentLink';
import { assertPaymentLinkAccessible } from './payment-link.utils';
import { GetInvoicePaymentLinkMetaTransformer } from '../SaleInvoices/queries/GetInvoicePaymentLink.transformer';
import { TenantModel } from '../System/models/TenantModel';

@Injectable()
export class GetInvoicePaymentLinkMetadata {
  /** Resolve the link's owner before querying the invoice and recording access. */
  constructor(
    private readonly transformer: TransformerInjectable,
    private readonly clsService: ClsService,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(PaymentLink.name)
    private readonly paymentLinkModel: typeof PaymentLink,

    @Inject(TenantModel.name)
    private readonly systemTenantModel: typeof TenantModel,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Retrieves the invoice sharable link meta of the link id.
   * @param {string} linkId - Link id.
   */
  async getInvoicePaymentLinkMeta(linkId: string) {
    const paymentLink = await this.paymentLinkModel
      .query()
      .findOne('linkId', linkId)
      .where('resourceType', 'SaleInvoice')
      .throwIfNotFound();

    const callerOrganizationId = this.clsService.get<string>('organizationId');

    const tenant = await this.systemTenantModel
      .query()
      .findById(paymentLink.tenantId);

    assertPaymentLinkAccessible(
      paymentLink,
      tenant.organizationId,
      callerOrganizationId,
    );
    this.clsService.set('organizationId', tenant.organizationId);
    // this.clsService.set('userId', paymentLink.userId);

    const invoice = await this.saleInvoiceModel()
      .query()
      .findById(paymentLink.resourceId)
      .withGraphFetched('entries.item')
      .withGraphFetched('customer')
      .withGraphFetched('taxes.taxRate')
      .withGraphFetched('paymentMethods.paymentIntegration')
      .withGraphFetched('pdfTemplate')
      .throwIfNotFound();

    const metadata = await this.transformer.transform(
      invoice,
      new GetInvoicePaymentLinkMetaTransformer(),
    );

    // Count the first successful open of each shared link, including automatic refetches just once.
    if (paymentLink.publicity === 'public') {
      trackWorkflow(this.eventEmitter, 'Payment link opened', {
        tenantId: tenant.id,
        uuid: uuidv5(
          `urn:bigcapital:tenant:${tenant.id}:payment-link-opened:${paymentLink.id}`,
          uuidv5.URL,
        ),
      });
    }
    return metadata;
  }
}
