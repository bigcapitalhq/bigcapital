import { ERRORS } from '../constants';
import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';

const buildValidators = (dueAmount = 100) => {
  const invoices = [{ id: 10, dueAmount }];

  const invoicesQuery: any = {
    whereIn: jest.fn(() => Promise.resolve(invoices)),
  };
  const saleInvoiceModel = jest.fn(() => ({
    query: jest.fn(() => invoicesQuery),
  }));

  return new PaymentReceivedValidators(
    jest.fn() as any,
    jest.fn() as any,
    saleInvoiceModel as any,
    jest.fn() as any,
  );
};

describe('PaymentReceivedValidators', () => {
  it('rejects entries of the same invoice that together exceed its due amount', async () => {
    const validators = buildValidators();

    await expect(
      validators.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 60 },
        { invoiceId: 10, paymentAmount: 60 },
      ] as any),
    ).rejects.toMatchObject({ errorType: ERRORS.INVALID_PAYMENT_AMOUNT });
  });

  it('accepts decimal entries of the same invoice that add up to its due amount', async () => {
    const validators = buildValidators(0.3);

    await expect(
      validators.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 0.1 },
        { invoiceId: 10, paymentAmount: 0.2 },
      ] as any),
    ).resolves.toBeUndefined();
  });

  it('rejects entries of the same invoice that exceed its due amount once stored', async () => {
    const validators = buildValidators(1.001);

    await expect(
      validators.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 0.5006 },
        { invoiceId: 10, paymentAmount: 0.5006 },
      ] as any),
    ).rejects.toMatchObject({ errorType: ERRORS.INVALID_PAYMENT_AMOUNT });
  });
});
