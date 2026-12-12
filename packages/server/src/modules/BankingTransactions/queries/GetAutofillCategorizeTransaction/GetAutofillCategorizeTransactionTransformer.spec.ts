import { GetAutofillCategorizeTransctionTransformer } from './GetAutofillCategorizeTransactionTransformer';

const makeTransformer = (assignedCategory: string | null, amount: number) => {
  const transformer = new GetAutofillCategorizeTransctionTransformer();
  const transaction = {
    amount,
    recognizedTransaction: assignedCategory ? { assignedCategory } : null,
  };
  (transformer as any).options = {
    uncategorizedTransactions: [transaction],
    firstUncategorizedTransaction: transaction,
  };
  return transformer;
};

describe('GetAutofillCategorizeTransctionTransformer', () => {
  it.each([
    ['Expense', -22.5, 'other_expense'],
    ['OtherIncome', 50, 'other_income'],
    ['InterestIncome', 1.2, 'other_income'],
    ['Deposit', 100, 'other_income'],
    ['OwnerDrawings', -500, 'owner_drawing'],
  ])(
    'maps the bank rule category %s to a categorize form type',
    (category, amount, expected) => {
      expect(makeTransformer(category, amount).transactionType()).toBe(
        expected,
      );
    },
  );

  it('falls back to the transaction direction when no rule matched', () => {
    expect(makeTransformer(null, 50).transactionType()).toBe('other_income');
    expect(makeTransformer(null, -5).transactionType()).toBe('other_expense');
  });
});
