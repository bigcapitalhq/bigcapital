import { Module } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { ClsModule, ClsService } from 'nestjs-cls';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { ImportAls } from '../Import/ImportALS';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { EventTrackerModule } from './EventTracker.module';
import { POSTHOG_PROVIDER } from './PostHog.constants';

const tenancy = {
  getTenant: jest.fn().mockResolvedValue({ id: 22 }),
  getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
};

@Module({
  providers: [{ provide: TenancyContext, useValue: tenancy }],
  exports: [TenancyContext],
})
class TestTenancyModule {}

/** Exercise the production subscriber registrations without contacting PostHog or the database. */
describe('EventTrackerModule', () => {
  let moduleRef: TestingModule;
  let cls: ClsService;
  const capture = jest.fn();

  /** Register the listeners with the same Nest event bus used by the server. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ClsModule.forRoot({ global: true }),
        EventEmitterModule.forRoot(),
        EventTrackerModule,
      ],
    })
      .overrideModule(TenancyModule)
      .useModule(TestTenancyModule)
      .overrideProvider(POSTHOG_PROVIDER)
      .useValue({ capture })
      .compile();
    await moduleRef.init();
    cls = moduleRef.get(ClsService);
  });

  /** Clear activity between requests. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Release all event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /**
   * Wait for both immediate subscribers and post-commit captures.
   */
  async function emit(event: string, payload: object = {}) {
    await moduleRef.get(EventEmitter2).emitAsync(event, payload);
    await setImmediate();
  }

  /** A dry run and the subsequent commit can emit the same creation events. */
  it('ignores preview rows and counts the committed customer once', async () => {
    const imports = moduleRef.get(ImportAls);
    await cls.run(
      /**
       * Run both stages under the same signed-in user.
       */
      async () => {
        cls.set('userId', 11);
        /**
         * Simulate the customer creation performed by both import stages.
         */
        const createCustomer = () => emit(events.customers.onCreated);
        await imports.runPreview(createCustomer);
        expect(capture).not.toHaveBeenCalled();
        expect(tenancy.getTenant).not.toHaveBeenCalled();
        await imports.runCommit(createCustomer);
      },
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith({
      event: 'Customer created',
      distinctId: 'tenant-22-user-11',
      properties: { tenantId: 22, userId: 11 },
    });
  });

  /** Automated jobs and subscription webhooks must never require a workspace member. */
  it('scopes automated events to the owning tenant without a user lookup', async () => {
    await cls.run(
      /**
       * Simulate a verified integration job with no user identity.
       */
      async () => {
        cls.set('tenantId', 22);
        await emit(events.accounts.onCreated);
      },
    );
    await emit(events.subscription.onSubscriptionPaymentFailed, {
      tenantId: 33,
      subscriptionSlug: 'main',
    });
    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenCalledWith({
      event: 'Account created',
      distinctId: 'tenant-22-system',
      properties: {
        tenantId: 22,
        actorType: 'system',
        $process_person_profile: false,
      },
    });
    expect(capture).toHaveBeenCalledWith({
      event: 'Subscription payment failed',
      distinctId: 'tenant-33-system',
      properties: expect.objectContaining({
        tenantId: 33,
        actorType: 'system',
      }),
    });
    expect(tenancy.getTenant).not.toHaveBeenCalled();
    expect(tenancy.getSystemUser).not.toHaveBeenCalled();
  });

  /** Check listener registration and distinguish opposite operations under the same identity. */
  it.each([
    [events.saleInvoice.onDelivered, 'Sale invoice delivered'],
    [events.saleInvoice.onWrittenoff, 'Sale invoice written off'],
    [
      events.saleInvoice.onWrittenoffCanceled,
      'Sale invoice write-off cancelled',
    ],
    [events.saleInvoice.onMailReminderSent, 'Sale invoice reminder mail sent'],
    [events.saleEstimate.onDelivered, 'Sale estimate delivered'],
    [events.saleEstimate.onApproved, 'Sale estimate approved'],
    [events.saleEstimate.onRejected, 'Sale estimate rejected'],
    [
      events.saleEstimate.onConvertedToInvoice,
      'Sale estimate converted to invoice',
    ],
    [events.bill.onOpened, 'Bill opened'],
    [events.bill.onViewed, 'Bill viewed'],
    [events.expenses.onPublished, 'Expense published'],
    [events.expenses.onViewed, 'Expense viewed'],
    [events.manualJournals.onPublished, 'Manual journal published'],
    [events.paymentReceive.onViewed, 'Payment received viewed'],
    [events.billPayment.onViewed, 'Payment made viewed'],
    [events.saleReceipt.onPdfViewed, 'Sale receipt PDF viewed'],
    [events.saleReceipt.onMailSent, 'Sale receipt mail sent'],
    [events.creditNote.onPdfViewed, 'Credit note PDF viewed'],
    [events.creditNote.onMailSent, 'Credit note mail sent'],
    [events.reports.onCashflowStatementViewed, 'Cashflow statement viewed'],
    [events.bankMatch.onMatched, 'Bank transaction matched'],
    [events.bankMatch.onUnmatched, 'Bank transaction unmatched'],
    [events.transactionsLocking.locked, 'Transactions locking locked'],
  ])(
    'captures %s once as %s',
    /**
     * Only the intended action should be emitted.
     */
    async (event, name) => {
      await cls.run(
        /**
         * Trigger the action as a workspace member.
         */
        async () => {
          cls.set('userId', 11);
          await emit(event, { module: 'all' });
        },
      );
      expect(capture).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith(
        expect.objectContaining({
          event: name,
          distinctId: 'tenant-22-user-11',
        }),
      );
    },
  );

  /** Avoid recording a bank match that another listener caused to roll back. */
  it('discards a rolled-back match', async () => {
    await cls.run(
      /**
       * Reject the transaction only after the listener has received the match.
       */
      async () => {
        cls.set('userId', 11);
        const trx = { executionPromise: Promise.reject(new Error('rollback')) };
        await emit(events.bankMatch.onMatched, { trx });
      },
    );
    expect(capture).not.toHaveBeenCalled();
  });

  /** Exercise direct saves and later edits through the production listeners. */
  it('counts delivery and estimate conversion only on transition', async () => {
    await cls.run(
      /** Simulate a delivered invoice followed by an unrelated edit. */
      async () => {
        cls.set('userId', 11);
        const saleInvoice = { isDelivered: true };
        await emit(events.saleInvoice.onCreated, {
          saleInvoice,
          saleInvoiceDTO: { fromEstimateId: 8 },
        });
        await emit(events.saleInvoice.onEdited, {
          saleInvoice,
          oldSaleInvoice: saleInvoice,
        });
      },
    );
    expect(
      capture.mock.calls
        .map(
          /** Read the captured name without depending on listener order. */
          ([message]) => message.event,
        )
        .sort(),
    ).toEqual([
      'Sale estimate converted to invoice',
      'Sale invoice created',
      'Sale invoice delivered',
      'Sale invoice edited',
    ]);
  });

  /** A draft can become final through an edit without a separate publish command. */
  it('counts publishing a draft once across subsequent edits', async () => {
    await cls.run(
      /** Apply consecutive edits under the same user. */
      async () => {
        cls.set('userId', 11);
        const manualJournal = { isPublished: true };
        await emit(events.manualJournals.onEdited, {
          manualJournal,
          oldManualJournal: { isPublished: false },
        });
        await emit(events.manualJournals.onEdited, {
          manualJournal,
          oldManualJournal: manualJournal,
        });
      },
    );
    expect(capture).toHaveBeenCalledTimes(3);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'Manual journal published' }),
    );
  });

  /** Rollbacks suppress both the payment and any settlement events. */
  it('captures only committed settlements without sending payment data', async () => {
    await cls.run(
      /** Simulate a failed receipt followed by a successful bill payment. */
      async () => {
        cls.set('userId', 11);
        await emit(events.paymentReceive.onCreated, {
          settledCount: 1,
          trx: { executionPromise: Promise.reject(new Error('rollback')) },
        });
        expect(capture).not.toHaveBeenCalled();
        await emit(events.billPayment.onEdited, {
          settledCount: 2,
          billPayment: { amount: 99 },
          trx: { executionPromise: Promise.resolve() },
        });
      },
    );
    expect(capture).toHaveBeenCalledTimes(3);
    expect(
      capture.mock.calls.filter(
        /** Check the event for each bill. */
        ([message]) => message.event === 'Bill fully paid',
      ),
    ).toHaveLength(2);
    for (const [message] of capture.mock.calls)
      expect(message.properties).toEqual({ tenantId: 22, userId: 11 });
  });
});
