import { PaymentReceivedCostGLEntries } from './PaymentReceivedCostGLEntries';
import { PaymentReceived } from '../models/PaymentReceived';

/** Builds a half payment against the same foreign invoice. */
const halfPayment = (id: number, exchangeRate: number) =>
  ({
    id,
    exchangeRate,
    entries: [
      {
        id,
        paymentReceiveId: id,
        invoiceId: 10,
        paymentAmount: 50,
        invoice: { total: 100, totalLocal: 120 },
      },
    ],
  }) as unknown as PaymentReceived;

it('reconciles partial payments and carries rounding across a cost rebuild cutoff', async () => {
  const first = halfPayment(1, 1.5);
  const last = halfPayment(2, 0.9);
  const commit = jest.fn();
  const payments = {
    where: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockResolvedValue([last]),
  };
  const allocations = {
    whereIn: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockResolvedValue([...first.entries, ...last.entries]),
  };
  const service = new PaymentReceivedCostGLEntries(
    { commit } as any,
    jest.fn().mockReturnValue({ query: jest.fn().mockReturnValue(payments) }),
    null,
    jest
      .fn()
      .mockReturnValue({ query: jest.fn().mockReturnValue(allocations) }),
    null,
    null,
  );
  jest.spyOn(service, 'getInvoicesItemCosts').mockResolvedValue({
    10: [
      { itemId: 1, cost: 40.001, costAccountId: 600, inventoryAccountId: 700 },
    ],
  });

  const firstLedger = await service.getPaymentCostLedger(first);
  const lastLedger = await service.getPaymentCostLedger(last);
  expect(firstLedger.getEntries()).toMatchObject([
    { debit: 20.001 },
    { credit: 20.001 },
  ]);
  expect(lastLedger.getEntries()).toMatchObject([
    { debit: 20 },
    { credit: 20 },
  ]);

  await service.writePaymentsCostGLEntries(new Date('2024-01-02'));
  expect(commit.mock.calls[0][0].getEntries()).toEqual(lastLedger.getEntries());
});

it('checks every dependent receipt date before replacing any cost rows', async () => {
  const later = {
    whereIn: jest.fn().mockReturnThis(),
    withGraphFetched: jest
      .fn()
      .mockResolvedValue([
        { paymentDate: '2024-02-01' },
        { paymentDate: '2024-01-01' },
      ]),
  };
  const allocations = {
    select: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
  };
  const guard = jest
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('locked'));
  const rows = jest.fn();
  const service = new PaymentReceivedCostGLEntries(
    null,
    jest.fn().mockReturnValue({ query: jest.fn().mockReturnValue(later) }),
    null,
    jest
      .fn()
      .mockReturnValue({ query: jest.fn().mockReturnValue(allocations) }),
    rows,
    { transactionLockingGuard: guard } as any,
  );

  await expect(
    service.refreshLaterCosts(halfPayment(1, 1.5), null, null),
  ).rejects.toThrow('locked');
  expect(guard).toHaveBeenNthCalledWith(2, '2024-01-01');
  expect(rows).not.toHaveBeenCalled();
});
