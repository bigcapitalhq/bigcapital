import { Inject, Injectable } from '@nestjs/common';
import { SaleInvoicePdf } from '../SaleInvoices/queries/SaleInvoicePdf.service';
import { PaymentLink } from './models/PaymentLink';
import { ClsService } from 'nestjs-cls';
import { TenantModel } from '../System/models/TenantModel';
import { assertPaymentLinkAccessible } from './payment-link.utils';

@Injectable()
export class GetPaymentLinkInvoicePdf {
  constructor(
    private readonly getSaleInvoicePdfService: SaleInvoicePdf,
    private readonly clsService: ClsService,

    @Inject(PaymentLink.name)
    private readonly paymentLinkModel: typeof PaymentLink,

    @Inject(TenantModel.name)
    private readonly systemTenantModel: typeof TenantModel,
  ) {}

  /**
   * Retrieves the linked invoice PDF and records a successful download.
   * @param paymentLinkId - The payment link to authorize.
   * @returns The PDF buffer and filename.
   */
  async getPaymentLinkInvoicePdf(
    paymentLinkId: string,
  ): Promise<[Buffer, string]> {
    const paymentLink = await this.paymentLinkModel
      .query()
      .findOne('linkId', paymentLinkId)
      .where('resourceType', 'SaleInvoice')
      .throwIfNotFound();

    const saleInvoiceId = paymentLink.resourceId;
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

    return this.getSaleInvoicePdfService.downloadSaleInvoicePdf(saleInvoiceId);
  }
}
