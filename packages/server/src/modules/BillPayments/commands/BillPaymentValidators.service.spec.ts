import { BillPaymentValidators } from './BillPaymentValidators.service';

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

interface TestBill {
  id: number;
  total: number;
  paymentAmount: number;
  creditedAmount: number;
}

const buildBill = (
  overrides: Partial<TestBill> = {},
): TestBill & { dueAmount: number } => {
  const bill = {
    id: 10,
    total: 100,
    paymentAmount: 0,
    creditedAmount: 0,
    ...overrides,
  };
  return {
    ...bill,
    dueAmount: Math.max(
      bill.total - (bill.paymentAmount + bill.creditedAmount),
      0,
    ),
  };
};

describe('BillPaymentValidators', () => {
  let billModel: jest.Mock;
  let validator: BillPaymentValidators;

  beforeEach(() => {
    billModel = jest.fn();
    validator = new BillPaymentValidators(
      billModel as any,
      jest.fn() as any,
      jest.fn() as any,
      jest.fn() as any,
    );
  });

  const mockBills = (bills: any[]) => {
    const query = buildQuery(bills);
    billModel.mockReturnValue({ query: () => query });
  };

  it('accepts a payment that clears the floating-point due remainder', async () => {
    mockBills([buildBill({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateBillsDueAmount([{ billId: 10, paymentAmount: 25.94 }]),
    ).resolves.toBeUndefined();
  });

  it('rejects a payment one cent above the floating-point due amount', async () => {
    mockBills([buildBill({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateBillsDueAmount([{ billId: 10, paymentAmount: 25.95 }]),
    ).rejects.toMatchObject({ errorType: 'INVALID_BILL_PAYMENT_AMOUNT' });
  });

  it('rejects a third-decimal overpayment above the due amount', async () => {
    mockBills([buildBill({ total: 37.94, paymentAmount: 12 })]);

    await expect(
      validator.validateBillsDueAmount([{ billId: 10, paymentAmount: 25.944 }]),
    ).rejects.toMatchObject({ errorType: 'INVALID_BILL_PAYMENT_AMOUNT' });
  });

  it('accepts a payment equal to the bill due amount', async () => {
    mockBills([buildBill({ total: 50, paymentAmount: 25 })]);

    await expect(
      validator.validateBillsDueAmount([{ billId: 10, paymentAmount: 25 }]),
    ).resolves.toBeUndefined();
  });
});
