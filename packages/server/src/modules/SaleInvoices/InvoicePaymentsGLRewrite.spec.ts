import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { InvoicePaymentsGLEntriesRewrite } from './InvoicePaymentsGLRewrite';
import { InvoicePaymentGLRewriteSubscriber } from './subscribers/InvoicePaymentGLRewriteSubscriber';

const buildService = (rewritePaymentGLEntries: jest.Mock) => {
  const paymentReceivedEntryModel = () => ({
    query: () => ({
      where: () =>
        Promise.resolve([{ paymentReceiveId: 1 }, { paymentReceiveId: 2 }]),
    }),
  });
  return new InvoicePaymentsGLEntriesRewrite(
    { rewritePaymentGLEntries } as any,
    paymentReceivedEntryModel as any,
  );
};

describe('InvoicePaymentsGLEntriesRewrite', () => {
  it('rejects when a payment GL rewrite fails', async () => {
    const error = new Error('BANK_RECONCILIATION_TRANSACTION_LOCKED');
    const rewritePaymentGLEntries = jest.fn().mockRejectedValue(error);
    const service = buildService(rewritePaymentGLEntries);

    await expect(
      service.invoicePaymentsGLEntriesRewrite(1, {} as any),
    ).rejects.toBe(error);
  });

  it('waits for the running rewrites and drops the pending ones on failure', async () => {
    const error = new Error('BANK_RECONCILIATION_TRANSACTION_LOCKED');
    let settled = 0;
    const rewritePaymentGLEntries = jest.fn(async (paymentId: number) => {
      if (paymentId === 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10));
      settled++;
    });
    const service = buildService(rewritePaymentGLEntries);
    const paymentsIds = Array.from({ length: 15 }, (_, i) => i + 1);

    await expect(
      service.rewritePaymentsGLEntriesQueue(paymentsIds, {} as any),
    ).rejects.toBe(error);

    expect(rewritePaymentGLEntries).toHaveBeenCalledTimes(10);
    expect(settled).toBe(9);
  });

  it('rewrites every linked payment on the given transaction', async () => {
    const trx = {} as any;
    const rewritePaymentGLEntries = jest.fn().mockResolvedValue(undefined);
    const service = buildService(rewritePaymentGLEntries);

    await service.invoicePaymentsGLEntriesRewrite(1, trx);

    expect(rewritePaymentGLEntries).toHaveBeenCalledWith(1, trx);
    expect(rewritePaymentGLEntries).toHaveBeenCalledWith(2, trx);
  });

  describe('InvoicePaymentGLRewriteSubscriber', () => {
    let moduleRef: TestingModule;

    afterEach(async () => {
      await moduleRef?.close();
    });

    it('rejects the invoice onEdited event when a payment GL rewrite fails', async () => {
      const error = new Error('BANK_RECONCILIATION_TRANSACTION_LOCKED');
      const rewritePaymentGLEntries = jest.fn().mockRejectedValue(error);

      moduleRef = await Test.createTestingModule({
        imports: [EventEmitterModule.forRoot()],
        providers: [
          {
            provide: InvoicePaymentsGLEntriesRewrite,
            useValue: buildService(rewritePaymentGLEntries),
          },
          InvoicePaymentGLRewriteSubscriber,
        ],
      }).compile();

      await moduleRef.init();
      const eventEmitter = moduleRef.get(EventEmitter2);

      await expect(
        eventEmitter.emitAsync(events.saleInvoice.onEdited, {
          oldSaleInvoice: { id: 1 },
          trx: {},
        }),
      ).rejects.toBe(error);
    });
  });
});
