import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';

const buildQuery = (result: any) => {
  const promise = Promise.resolve(result);
  const chain: any = {
    whereIn: jest.fn(() => chain),
    forUpdate: jest.fn(() => chain),
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };
  return chain;
};

interface TestInvoice {
  id: number;
  total: number;
  paymentAmount: number;
  writtenoffAmount: number;
  creditedAmount: number;
}

const buildInvoice = (
  overrides: Partial<TestInvoice> = {},
): TestInvoice & { dueAmount: number } => {
  const invoice = {
    id: 10,
    total: 100,
    paymentAmount: 0,
    writtenoffAmount: 0,
    creditedAmount: 0,
    ...overrides,
  };
  return {
    ...invoice,
    dueAmount: Math.max(
      invoice.total -
        (invoice.paymentAmount +
          invoice.writtenoffAmount +
          invoice.creditedAmount),
      0,
    ),
  };
};

describe('PaymentReceivedValidators', () => {
  let saleInvoiceModel: jest.Mock;
  let validator: PaymentReceivedValidators;

  beforeEach(() => {
    saleInvoiceModel = jest.fn();
    validator = new PaymentReceivedValidators(
      jest.fn() as any,
      jest.fn() as any,
      saleInvoiceModel as any,
      jest.fn() as any,
    );
  });

  const mockInvoices = (invoices: any[]) => {
    const query = buildQuery(invoices);
    saleInvoiceModel.mockReturnValue({ query: () => query });
  };

  it('accepts a payment that clears the floating-point due remainder', async () => {
    mockInvoices([buildInvoice({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 25.94 },
      ]),
    ).resolves.toBeUndefined();
  });

  it('rejects a payment one cent above the floating-point due amount', async () => {
    mockInvoices([buildInvoice({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 25.95 },
      ]),
    ).rejects.toMatchObject({ errorType: 'INVALID_PAYMENT_AMOUNT' });
  });

  it('rejects a third-decimal overpayment above the due amount', async () => {
    mockInvoices([buildInvoice({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateInvoicesPaymentsAmount([{ invoiceId: 10, paymentAmount: 25.944 }]),
    ).rejects.toMatchObject({ errorType: 'INVALID_PAYMENT_AMOUNT' });
  });

  it('accepts a payment equal to the invoice due amount', async () => {
    mockInvoices([buildInvoice({ total: 50, paymentAmount: 25 })]);

    await expect(
      validator.validateInvoicesPaymentsAmount([
        { invoiceId: 10, paymentAmount: 25 },
      ]),
    ).resolves.toBeUndefined();
  });
});
