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
import { trackWorkflow, WORKFLOW_EVENT } from './workflow-events';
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
      groups: { organization: '22' },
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
      groups: { organization: '22' },
      properties: {
        tenantId: 22,
        actorType: 'system',
        $process_person_profile: false,
      },
    });
    expect(capture).toHaveBeenCalledWith({
      event: 'Subscription payment failed',
      distinctId: 'tenant-33-system',
      groups: { organization: '33' },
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

  /** Use the workspace from the accepted membership or new workspace, independent of the current session. */
  it('attributes collaboration without collecting invite tokens or workspace metadata', async () => {
    await cls.run(
      /** Exercise initial invitation, resend and acceptance against distinct workspaces. */
      async () => {
        cls.set('userId', 11);
        await emit(events.inviteUser.sendInviteTenantSynced, {
          invite: { token: 'secret' },
        });
        await emit(events.inviteUser.resendInvite);
        await emit(events.inviteUser.acceptInvite, {
          inviteToken: { tenantId: 44, token: 'secret' },
          user: { id: 12 },
        });
        await emit(events.workspace.created, {
          tenantId: 55,
          userId: 11,
          buildDTO: { name: 'private' },
        });
      },
    );
    expect(capture.mock.calls).toEqual([
      [
        {
          event: 'User invited',
          distinctId: 'tenant-22-user-11',
          properties: { tenantId: 22, userId: 11 },
          groups: { organization: '22' },
        },
      ],
      [
        {
          event: 'Invitation accepted',
          distinctId: 'tenant-44-user-12',
          properties: { tenantId: 44, userId: 12 },
          groups: { organization: '44' },
        },
      ],
      [
        {
          event: 'Workspace created',
          distinctId: 'tenant-55-user-11',
          properties: { tenantId: 55, userId: 11 },
          groups: { organization: '55' },
        },
      ],
    ]);
  });

  /** A job can use a service account for writes while the workspace owns the action. */
  it('uses verified system identity ahead of a placeholder user and drops rolled back work', async () => {
    await cls.run(
      /** Simulate automated work inside two independent transactions. */
      async () => {
        cls.set('userId', 11);
        cls.set('systemActorTenantId', 22);
        const trx = { executionPromise: Promise.reject(new Error('rollback')) };
        await emit(WORKFLOW_EVENT, {
          event: 'Document linked',
          tenantId: 44,
          trx,
        });
        trackWorkflow(
          moduleRef.get(EventEmitter2),
          'Recurring transaction generated',
          { properties: { source: 'automation' } },
        );
        await setImmediate();
      },
    );
    expect(capture.mock.calls).toEqual([
      [
        {
          event: 'Recurring transaction generated',
          distinctId: 'tenant-22-system',
          groups: { organization: '22' },
          properties: {
            tenantId: 22,
            actorType: 'system',
            source: 'automation',
            $process_person_profile: false,
          },
        },
      ],
    ]);
  });

  /** First activity metrics must only see events after writes have committed. */
  it('skips rollbacks and document preview side effects', async () => {
    const imports = moduleRef.get(ImportAls);
    await cls.run(
      /** Reuse the same authenticated request for a dry run, a rollback and a committed change. */
      async () => {
        cls.set('userId', 11);
        const bus = moduleRef.get(EventEmitter2);
        imports.runPreview(
          /** Suppress file links made by rolled-back import trials. */
          () => trackWorkflow(bus, 'Document linked'),
        );
        await emit(events.expenses.onCreated, {
          trx: { executionPromise: Promise.reject(new Error('rollback')) },
        });
        await emit(events.customers.onCreated, {
          trx: { executionPromise: Promise.reject(new Error('rollback')) },
        });
        trackWorkflow(bus, 'Document uploaded');
        await setImmediate();
      },
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'Document uploaded' }),
    );
  });
});
