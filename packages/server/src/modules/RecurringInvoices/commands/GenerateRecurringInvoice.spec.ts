import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { GenerateRecurringInvoice } from './GenerateRecurringInvoice.service';

jest.mock(
  '@bigcapital/pdf-templates',
  /** Keep template rendering out of generation tests. */
  () => ({}),
);
jest.mock(
  '@bigcapital/email-components',
  /** No mail is delivered in these tests. */
  () => ({}),
);

/** Check the event boundary around committed generation results. */
describe('Recurring invoice generation events', () => {
  const bus = new EventEmitter2();
  const emit = jest.spyOn(bus, 'emit');
  const withTransaction = jest.fn();
  const profile = jest.fn().mockReturnValue({
    query: jest
      .fn()
      .mockReturnValue({ findById: jest.fn().mockResolvedValue(null) }),
  });
  const service = new GenerateRecurringInvoice(
    bus,
    null,
    null,
    {
      getTenantMetadata: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
    } as any,
    { withTransaction } as any,
    profile,
    null,
  );

  /** Reset the captured events between attempts. */
  beforeEach(() => {
    emit.mockClear();
  });

  /** A retry may discover an existing invoice before reaching the next due occurrence. */
  it('skips recovered and not-yet-due occurrences', async () => {
    withTransaction
      .mockResolvedValueOnce({ generated: false })
      .mockResolvedValueOnce({ generated: true, invoiceId: 42 })
      .mockResolvedValueOnce(null);
    expect(await service.generateDueInvoices(1, '2026-01-01')).toBe(1);
    expect(emit.mock.calls).toEqual([
      [events.recurringInvoice.onGenerated, { mode: 'scheduled' }],
    ]);
  });

  /** Manual generation must have its own source and keep the original error. */
  it('distinguishes manual failures from successful retries', async () => {
    const error = new Error('private');
    withTransaction
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({ id: 42 });
    await expect(service.generateNow(1)).rejects.toBe(error);
    await service.generateNow(1);
    expect(emit.mock.calls).toEqual([
      [events.recurringInvoice.onGenerationFailed, { mode: 'manual' }],
      [events.recurringInvoice.onGenerated, { mode: 'manual' }],
    ]);
  });
});
