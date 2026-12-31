import { ERRORS } from '../../CreditNotes/constants';
import { CreditNoteApplyToInvoices } from './CreditNoteApplyToInvoices.service';

/**
 * Validates applying the amounts to one invoice, with the models mocked.
 */
const validate = (dueAmount: number, amounts: number[]) => {
  const creditNoteQuery: any = {
    findById: () => creditNoteQuery,
    forUpdate: () => creditNoteQuery,
    throwIfNotFound: () => Promise.resolve({ id: 1, customerId: 2 }),
  };
  const service = new CreditNoteApplyToInvoices(
    {
      validateInvoicesIDsExistance: () =>
        Promise.resolve([{ id: 10, dueAmount }]),
    } as any,
    {} as any,
    {} as any,
    { validateCreditRemainingAmount: () => {} } as any,
    {} as any,
    (() => ({ query: () => creditNoteQuery })) as any,
  );
  const entries = amounts.map((amount) => ({ invoiceId: 10, amount }));

  return service.validate(1, { entries }, {} as any);
};

describe('CreditNoteApplyToInvoices', () => {
  it('rejects entries of the same invoice that together exceed its due amount', async () => {
    await expect(validate(100, [60, 60])).rejects.toMatchObject({
      errorType: ERRORS.INVOICES_HAS_NO_REMAINING_AMOUNT,
    });
  });

  it('accepts decimal entries of the same invoice that add up to its due amount', async () => {
    await expect(validate(0.3, [0.1, 0.2])).resolves.toBeDefined();
  });
});
