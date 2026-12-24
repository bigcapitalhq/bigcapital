import { EventEmitter2 } from '@nestjs/event-emitter';
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import { CreateInvoiceCheckoutSession } from './CreateInvoiceCheckoutSession';
import { GetInvoicePaymentLinkMetadata } from './GetInvoicePaymentLinkMetadata';

/** Model a link, its verified tenant, and the associated invoice without touching either database. */
function queryFor(record: object) {
  return {
    query: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    findById: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    throwIfNotFound: jest.fn().mockResolvedValue(record),
    ...record,
  } as never;
}

/** Ensure the customer-facing checkout pipeline only reports verified workspace activity. */
describe('Payment link events', () => {
  const workflow = jest.fn();
  const emitter = new EventEmitter2();
  emitter.on(WORKFLOW_EVENT, workflow);
  const link = { id: 12, resourceId: 44, tenantId: 54, publicity: 'public' };
  const tenant = queryFor({ organizationId: 'verified', id: 54 });
  const cls = {
    get: jest.fn().mockReturnValue('other'),
    set: jest.fn(),
  } as never;
  const invoiceModel = jest
    .fn()
    .mockReturnValue(queryFor({ id: 44, invoiceNo: 'private', total: 125 }));

  /** Clear activity between requests. */
  afterEach(() => {
    workflow.mockClear();
  });

  /** Give repeated metadata requests one capture ID and never publish the public token. */
  it('reports successful shared link access under the owner only', async () => {
    const transform = jest.fn().mockResolvedValue({ customer: 'private' });
    const metadata = new GetInvoicePaymentLinkMetadata(
      { transform } as never,
      cls,
      invoiceModel,
      queryFor(link),
      tenant,
      emitter,
    );
    await metadata.getInvoicePaymentLinkMeta('private-token');
    await metadata.getInvoicePaymentLinkMeta('private-token');
    const opened = {
      event: 'Payment link opened',
      tenantId: 54,
      uuid: expect.stringMatching(/^[a-f0-9-]{36}$/),
    };
    expect(workflow.mock.calls).toEqual([[opened], [opened]]);
    expect(workflow.mock.calls[0][0].uuid).toBe(workflow.mock.calls[1][0].uuid);
  });

  /** Blocked access and failed metadata rendering never qualify as an open. */
  it('excludes inaccessible links and failed requests', async () => {
    const transform = jest.fn().mockRejectedValue(new Error('private'));
    for (const publicity of ['private', 'public']) {
      const metadata = new GetInvoicePaymentLinkMetadata(
        { transform } as never,
        cls,
        invoiceModel,
        queryFor({ ...link, publicity }),
        tenant,
        emitter,
      );
      await expect(
        metadata.getInvoicePaymentLinkMeta('private-token'),
      ).rejects.toThrow();
    }
    expect(transform).toHaveBeenCalledTimes(1);
    expect(workflow).not.toHaveBeenCalled();
  });

  /** A checkout has to return a usable hosted URL to count. */
  it('reports the invoice checkout without payment or session data', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'session' })
      .mockResolvedValueOnce({ id: 'session', url: 'private-url' });
    const checkout = new CreateInvoiceCheckoutSession(
      { stripe: { checkout: { sessions: { create } } } } as never,
      { get: jest.fn() } as never,
      cls,
      invoiceModel,
      queryFor(link),
      tenant,
      emitter,
    );
    await checkout.createInvoiceCheckoutSession('private-token');
    expect(workflow).not.toHaveBeenCalled();
    await checkout.createInvoiceCheckoutSession('private-token');
    expect(workflow.mock.calls).toEqual([
      [
        {
          event: 'Checkout started',
          tenantId: 54,
          properties: { checkoutType: 'invoice' },
        },
      ],
    ]);
  });
});
