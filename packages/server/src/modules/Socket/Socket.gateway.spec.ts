import { setImmediate } from 'node:timers/promises';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { AuthSocketAuthorizationService } from '../Auth/commands/AuthSocketAuthorization.service';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { SocketGateway } from './Socket.gateway';

/** Checks when delivery becomes visible to dashboards in the owning workspace. */
describe('Delivery notifications', () => {
  let moduleRef: TestingModule;
  const emit = jest.fn();
  const to = jest.fn().mockReturnValue({ emit });
  const getTenant = jest.fn().mockResolvedValue({ id: 42 });

  /** Register the real event listener with a local socket transport. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        SocketGateway,
        { provide: AuthSocketAuthorizationService, useValue: {} },
        { provide: TenancyContext, useValue: { getTenant } },
      ],
    }).compile();
    Object.assign(moduleRef.get(SocketGateway), { server: { to } });
    await moduleRef.init();
  });

  /** Keep notification counts independent across transactions. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Unregister the listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Send the delivery event with a transaction that the test can finish later. */
  async function beginDelivery(event: string) {
    let commit: () => void;
    let rollback: (error: Error) => void;
    const executionPromise = new Promise<void>((resolve, reject) => {
      commit = resolve;
      rollback = reject;
    });
    await moduleRef.get(EventEmitter2).emitAsync(event, {
      trx: { executionPromise },
    });
    return { commit, rollback };
  }

  /** Check that each document type sends its own delivery notification. */
  describe.each([
    [events.saleInvoice.onDelivered, 'SALE_INVOICE_DELIVERED'],
    [events.saleEstimate.onDelivered, 'SALE_ESTIMATE_DELIVERED'],
  ])('%s', (event, signal) => {
    /** Announce committed data without exposing document or customer details. */
    it('notifies only the owning workspace after commit', async () => {
      const { commit } = await beginDelivery(event);
      expect(to).not.toHaveBeenCalled();
      commit();
      await setImmediate();
      expect(to.mock.calls).toEqual([['tenant:42']]);
      expect(emit.mock.calls).toEqual([[signal]]);
    });

    /** A rollback must keep the original draft and customer balance on screen. */
    it('does not notify dashboards when delivery rolls back', async () => {
      const { rollback } = await beginDelivery(event);
      rollback(new Error('Delivery rolled back'));
      await setImmediate();
      expect(to).not.toHaveBeenCalled();
    });
  });
});
