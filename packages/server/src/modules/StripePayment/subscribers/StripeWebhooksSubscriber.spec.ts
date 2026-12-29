import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import type Stripe from 'stripe';
import { events } from '@/common/events/events';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { CreatePaymentReceiveStripePayment } from '../CreatePaymentReceivedStripePayment';
import { PaymentIntegration } from '../models/PaymentIntegration.model';
import { StripeWebhooksSubscriber } from './StripeWebhooksSubscriber';

describe('Stripe invoice payment checkout webhook', () => {
  const createPaymentReceived = jest.fn();
  const checkoutSession = {
    id: 'cs_invoice',
    metadata: { tenantId: '13', saleInvoiceId: '42' },
    amount_total: 1250,
    payment_intent: 'pi_invoice',
  } satisfies Partial<Stripe.Checkout.Session>;

  let module: TestingModule;
  let emitter: EventEmitter2;

  beforeEach(async () => {
    createPaymentReceived.mockReset();
    const tenantQuery = {
      findOne: jest.fn().mockReturnThis(),
      throwIfNotFound: jest
        .fn()
        .mockResolvedValue({ id: 13, organizationId: 'org' }),
    };
    const userQuery = {
      findOne: jest.fn().mockReturnThis(),
      modify: jest.fn().mockReturnThis(),
      throwIfNotFound: jest.fn().mockResolvedValue({ id: 7 }),
    };

    module = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        StripeWebhooksSubscriber,
        {
          provide: CreatePaymentReceiveStripePayment,
          useValue: { createPaymentReceived },
        },
        { provide: ClsService, useValue: { set: jest.fn() } },
        { provide: SystemUser.name, useValue: { query: () => userQuery } },
        { provide: TenantModel.name, useValue: { query: () => tenantQuery } },
        { provide: PaymentIntegration.name, useValue: {} },
      ],
    }).compile();
    await module.init();
    emitter = module.get(EventEmitter2);
  });

  afterEach(async () => {
    await module.close();
  });

  const emitCheckout = (session: Partial<Stripe.Checkout.Session>) =>
    emitter.emitAsync(events.stripeWebhooks.onCheckoutSessionCompleted, {
      event: { id: 'evt_invoice', data: { object: session } },
    });

  it('passes provider identifiers to the payment write', async () => {
    await emitCheckout(checkoutSession);

    expect(createPaymentReceived).toHaveBeenCalledWith({
      saleInvoiceId: 42,
      paidAmount: 12.5,
      stripeEventId: 'evt_invoice',
      stripeCheckoutSessionId: 'cs_invoice',
      stripePaymentIntentId: 'pi_invoice',
    });
  });

  it('propagates payment failures to the webhook controller for retry', async () => {
    createPaymentReceived.mockRejectedValueOnce(
      new Error('Payment write failed'),
    );

    await expect(emitCheckout(checkoutSession)).rejects.toThrow(
      'Payment write failed',
    );
  });
});
