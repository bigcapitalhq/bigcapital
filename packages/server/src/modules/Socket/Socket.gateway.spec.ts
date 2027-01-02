import { setImmediate } from 'node:timers/promises';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { AuthSocketAuthorizationService } from '../Auth/commands/AuthSocketAuthorization.service';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { SocketGateway } from './Socket.gateway';

/** Checks when invoice posting becomes visible to dashboards in the owning workspace. */
describe('Invoice delivery notifications', () => {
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
  async function beginDelivery() {
    let commit: () => void;
    let rollback: (error: Error) => void;
    const executionPromise = new Promise<void>((resolve, reject) => {
      commit = resolve;
      rollback = reject;
    });
    await moduleRef
      .get(EventEmitter2)
      .emitAsync(events.saleInvoice.onDelivered, {
        trx: { executionPromise },
      });
    return { commit, rollback };
  }

  /** Announce committed data without exposing invoice or customer details. */
  it('notifies only the owning workspace after commit', async () => {
    const { commit } = await beginDelivery();
    expect(to).not.toHaveBeenCalled();
    commit();
    await setImmediate();
    expect(to.mock.calls).toEqual([['tenant:42']]);
    expect(emit.mock.calls).toEqual([['SALE_INVOICE_DELIVERED']]);
  });

  /** A rollback must keep the original draft and customer balance on screen. */
  it('does not notify dashboards when posting rolls back', async () => {
    const { rollback } = await beginDelivery();
    rollback(new Error('Posting rolled back'));
    await setImmediate();
    expect(to).not.toHaveBeenCalled();
  });
});
