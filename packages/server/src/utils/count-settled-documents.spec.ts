import { countSettledDocuments } from './count-settled-documents';

/** Check net payment allocations against balances before the payment. */
describe('countSettledDocuments', () => {
  /** Combine split allocations without counting a partial payment or a zero balance. */
  it('counts each newly settled invoice once', () => {
    expect(
      countSettledDocuments(
        [
          { id: 1, dueAmount: 30 },
          { id: 2, dueAmount: 50 },
          { id: 3, dueAmount: 0 },
        ],
        [
          { invoiceId: 1, paymentAmount: 20 },
          { invoiceId: 1, paymentAmount: 10 },
          { invoiceId: 2, paymentAmount: 25 },
          { invoiceId: 3, paymentAmount: 2 },
        ],
        [],
        'invoiceId',
      ),
    ).toBe(1);
  });
  /** An edit can increase, decrease or leave individual allocations unchanged. */
  it('uses only the increase per bill when editing a payment', () => {
    expect(
      countSettledDocuments(
        [
          { id: 1, dueAmount: 10 },
          { id: 2, dueAmount: 5 },
          { id: 3, dueAmount: 5 },
        ],
        [
          { billId: 1, paymentAmount: 20 },
          { billId: 2, paymentAmount: 12 },
          { billId: 3, paymentAmount: 10 },
        ],
        [
          { billId: 1, paymentAmount: 10 },
          { billId: 2, paymentAmount: 10 },
          { billId: 3, paymentAmount: 10 },
        ],
        'billId',
      ),
    ).toBe(1);
  });
});
