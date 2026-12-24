import { StripePaymentService } from '../StripePayment/StripePaymentService';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import { ClsService } from 'nestjs-cls';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { PaymentLink } from './models/PaymentLink';
import { TenantModel } from '../System/models/TenantModel';
import { StripeInvoiceCheckoutSessionPOJO } from '../StripePayment/StripePayment.types';
import { ModelObject } from 'objection';
import { ConfigService } from '@nestjs/config';
import { assertPaymentLinkAccessible } from './payment-link.utils';

const origin = 'http://localhost';

@Injectable()
export class CreateInvoiceCheckoutSession {
  /** Resolve the link and create a hosted checkout on behalf of its owner. */
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly configService: ConfigService,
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
   * Creates a new Stripe checkout session from the given sale invoice.
   * @param {number} saleInvoiceId - Sale invoice id.
   * @returns {Promise<StripeInvoiceCheckoutSessionPOJO>}
   */
  async createInvoiceCheckoutSession(
    publicPaymentLinkId: string,
  ): Promise<StripeInvoiceCheckoutSessionPOJO> {
    // Retrieves the payment link from the given id.
    const paymentLink = await this.paymentLinkModel
      .query()
      .findOne('linkId', publicPaymentLinkId)
      .where('resourceType', 'SaleInvoice')
      .throwIfNotFound();

    const callerOrganizationId = this.clsService.get<string>('organizationId');

    const tenant = await this.systemTenantModel
      .query()
      .findById(paymentLink.tenantId)
      .throwIfNotFound();

    assertPaymentLinkAccessible(
      paymentLink,
      tenant.organizationId,
      callerOrganizationId,
    );

    // Resolves the tenant database of the payment link owner.
    this.clsService.set('organizationId', tenant.organizationId);

    // Retrieves the invoice from associated payment link.
    const invoice = await this.saleInvoiceModel()
      .query()
      .findById(paymentLink.resourceId)
      .withGraphFetched('paymentMethods')
      .throwIfNotFound();

    // It will be only one Stripe payment method associated to the invoice.
    const stripePaymentMethod = invoice.paymentMethods?.find(
      (method) => method.paymentIntegration?.service === 'Stripe',
    );
    const stripeAccountId = stripePaymentMethod?.paymentIntegration?.accountId;
    const _paymentIntegrationId = stripePaymentMethod?.paymentIntegration?.id;

    // Creates checkout session for the given invoice.
    const session = await this.createCheckoutSession(invoice, stripeAccountId, {
      tenantId: paymentLink.tenantId,
      paymentLinkId: paymentLink.id,
    });
    if (session.url) {
      trackWorkflow(this.eventEmitter, 'Checkout started', {
        tenantId: tenant.id,
        properties: { checkoutType: 'invoice' },
      });
    }
    return {
      sessionId: session.id,
      publishableKey: this.configService.get('stripePayment.publishableKey'),
      redirectTo: session.url,
    };
  }

  /**
   * Creates a new Stripe checkout session for the given sale invoice.
   * @param {ISaleInvoice} invoice - The sale invoice for which the checkout session is created.
   * @param {string} stripeAccountId - The Stripe account ID associated with the payment method.
   * @returns {Promise<any>} - The created Stripe checkout session.
   */
  private createCheckoutSession(
    invoice: ModelObject<SaleInvoice>,
    stripeAccountId?: string,
    metadata?: Record<string, any>,
  ) {
    return this.stripePaymentService.stripe.checkout.sessions.create(
      {
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: invoice.currencyCode,
              product_data: {
                name: invoice.invoiceNo,
              },
              unit_amount: invoice.total * 100, // Amount in cents
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${origin}/success`,
        cancel_url: `${origin}/cancel`,
        metadata: {
          saleInvoiceId: invoice.id,
          resource: 'SaleInvoice',
          ...metadata,
        },
      },
      { stripeAccount: stripeAccountId },
    );
  }
}
