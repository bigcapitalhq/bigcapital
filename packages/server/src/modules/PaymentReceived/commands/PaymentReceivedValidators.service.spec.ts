import { ERRORS } from '../constants';
import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';

const buildValidators = () => {
  const invoices = [{ id: 10, dueAmount: 100 }];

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
});
