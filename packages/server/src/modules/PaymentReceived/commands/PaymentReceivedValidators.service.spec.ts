import { PaymentReceived } from '../models/PaymentReceived';
import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';

it('locks both old and new invoices before checking the receipt ledger', async () => {
  const invoices = {
    select: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockResolvedValue([]),
  };
  const ledger = { validateReferenceNotReconciled: jest.fn() };
  const validators = new PaymentReceivedValidators(
    ledger as any,
    null,
    null,
    jest.fn().mockReturnValue({ query: jest.fn().mockReturnValue(invoices) }),
    null,
  );
  const payment = { id: 1, entries: [{ invoiceId: 20 }] } as PaymentReceived;

  await validators.validatePaymentNotReconciled(payment, null, [
    { invoiceId: 10, paymentAmount: 50 },
  ]);

  expect(invoices.whereIn).toHaveBeenCalledWith('id', [20, 10]);
  expect(invoices.orderBy).toHaveBeenCalledWith('id');
  expect(invoices.forUpdate.mock.invocationCallOrder[0]).toBeLessThan(
    ledger.validateReferenceNotReconciled.mock.invocationCallOrder[0],
  );
});
