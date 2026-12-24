import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { ImportAls } from '@/modules/Import/ImportALS';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { ClsModule, ClsService } from 'nestjs-cls';
import { POSTHOG_PROVIDER } from '../PostHog.constants';
import { EventTrackerService } from '../EventTracker.service';
import { PaymentReceivedEventsTracker } from './PaymentReceivedEventsTracker';
import { SaleEstimateEventsTracker } from './SaleEstimateEventsTracker';

/** Exercise committed estimate and invoice transitions through the production listeners. */
describe('Sales conversion events', () => {
  let module: TestingModule;
  const capture = jest.fn();
  const invoicesBeforePayment = [
    { id: 11, paymentAmount: 0, dueAmount: 100 },
    { id: 12, paymentAmount: 70, dueAmount: 30 },
    { id: 13, paymentAmount: 0, dueAmount: 20 },
  ];
  const entries = [
    { invoiceId: 11, paymentAmount: 20 },
    { invoiceId: 11, paymentAmount: 10 },
    { invoiceId: 12, paymentAmount: 15 },
    { invoiceId: 13, paymentAmount: 20 },
  ];

  /** Replace the PostHog transport and workspace lookups with local fixtures. */
  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot(), ClsModule.forRoot()],
      providers: [
        PaymentReceivedEventsTracker,
        SaleEstimateEventsTracker,
        EventTrackerService,
        ImportAls,
        { provide: POSTHOG_PROVIDER, useValue: { capture } },
        {
          provide: TenancyContext,
          useValue: {
            getTenant: jest.fn().mockResolvedValue({ id: 9 }),
            getSystemUser: jest.fn().mockResolvedValue({ id: 3 }),
          },
        },
      ],
    }).compile();
    await module.init();
  });

  /** Release the event bus and request context. */
  afterAll(async () => {
    await module.close();
  });

  /** Isolate captures for each operation. */
  afterEach(() => {
    capture.mockClear();
  });

  /** Dispatch a single transaction and allow post-commit callbacks to finish. */
  async function emit(name: string, payload: object, rollback = false) {
    const cls = module.get(ClsService);
    await cls.run(
      /** Use an authenticated request for each transaction. */
      async () => {
        cls.set('userId', 3);
        const executionPromise = rollback
          ? Promise.reject(new Error('rollback'))
          : Promise.resolve();
        await module
          .get(EventEmitter2)
          .emitAsync(name, { ...payload, trx: { executionPromise } });
        await setImmediate();
      },
    );
  }

  /** A split payment may lead to multiple distinct outcomes in a single write. */
  it('counts one first partial and one full settlement without private data', async () => {
    await emit(events.paymentReceive.onCreated, {
      invoicesBeforePayment,
      paymentReceive: { entries, referenceNo: 'private' },
    });
    expect(
      capture.mock.calls.map(
        /** Select names and properties to check the complete analytics payload. */
        ([{ event, properties }]) => [event, properties],
      ),
    ).toEqual([
      ['Payment received created', { tenantId: 9, userId: 3 }],
      ['Invoice partially paid', { tenantId: 9, userId: 3 }],
      ['Invoice fully paid', { tenantId: 9, userId: 3 }],
    ]);
  });

  /** Editing an earlier receipt must only count the additional amount applied to each invoice. */
  it('ignores unchanged or reduced allocations and counts settlement on edit', async () => {
    await emit(events.paymentReceive.onEdited, {
      invoicesBeforePayment,
      oldPaymentReceive: { entries },
      paymentReceive: {
        entries: [
          { invoiceId: 11, paymentAmount: 30 },
          { invoiceId: 12, paymentAmount: 45 },
          { invoiceId: 13, paymentAmount: 10 },
        ],
      },
    });
    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'Invoice fully paid' }),
    );
  });

  /** Estimate conversions use the original validated invoice DTO, never a simple form visit. */
  it('reports changes to an estimate and excludes unrelated invoices', async () => {
    await emit(events.saleEstimate.onApproved, {});
    await emit(events.saleEstimate.onRejected, {});
    await emit(events.saleInvoice.onCreated, { saleInvoiceDTO: {} });
    await emit(events.saleInvoice.onCreated, {
      saleInvoiceDTO: { fromEstimateId: 12 },
    });
    expect(
      capture.mock.calls.map(
        /** Extract just the lifecycle labels. */
        ([{ event }]) => event,
      ),
    ).toEqual([
      'Estimate approved',
      'Estimate rejected',
      'Estimate converted to invoice',
    ]);
  });

  /** No state transition should appear if the encompassing transaction fails. */
  it('discards rolled-back payment and estimate activity', async () => {
    await emit(
      events.paymentReceive.onCreated,
      { invoicesBeforePayment, paymentReceive: { entries } },
      true,
    );
    await emit(events.saleEstimate.onRejected, {}, true);
    await emit(
      events.saleInvoice.onCreated,
      { saleInvoiceDTO: { fromEstimateId: 12 } },
      true,
    );
    expect(capture).not.toHaveBeenCalled();
  });

  /** Linking to an existing invoice is a separate command from invoice creation. */
  it('counts an explicit conversion once across a replay of the same link', async () => {
    await emit(events.saleEstimate.onConvertedToInvoice, {
      alreadyLinked: false,
    });
    await emit(events.saleEstimate.onConvertedToInvoice, {
      alreadyLinked: true,
    });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'Estimate converted to invoice' }),
    );
  });
});
