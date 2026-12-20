import type { IAccountEventDeletePayload } from '@/interfaces/Account';
import type { DeleteBankRulesService } from '@/modules/BankRules/commands/DeleteBankRules.service';
import type { RevertRecognizedTransactionsService } from '@/modules/BankingTranasctionsRegonize/commands/RevertRecognizedTransactions.service';
import { DeleteUncategorizedTransactionsOnAccountDeleting } from './DeleteUncategorizedTransactionsOnAccountDeleting';

describe('DeleteUncategorizedTransactionsOnAccountDeleting', () => {
  it.each([
    { scenario: 'no account-specific rules', rules: [] },
    { scenario: 'both shared and account-specific rules', rules: [{ id: 7 }] },
  ])(
    'scopes recognition cleanup to the deleted account with $scenario',
    async ({ rules }) => {
      const payload = {
        oldAccount: { id: 42 },
        trx: {},
      } as IAccountEventDeletePayload;
      const deleteBankRules = jest.fn();
      const revertRecognizedTransactions = jest.fn();
      const findRules = jest.fn().mockResolvedValue(rules);
      const filterTransactions = jest
        .fn()
        .mockReturnValue({ delete: jest.fn() });
      const subscriber = new DeleteUncategorizedTransactionsOnAccountDeleting(
        { deleteBankRules } as unknown as DeleteBankRulesService,
        {
          revertRecognizedTransactions,
        } as unknown as RevertRecognizedTransactionsService,
        jest.fn().mockReturnValue({ query: () => ({ where: findRules }) }),
        jest
          .fn()
          .mockReturnValue({ query: () => ({ where: filterTransactions }) }),
      );

      await subscriber.handleDeleteBankRulesOnAccountDeleting(payload);

      expect(revertRecognizedTransactions).toHaveBeenCalledTimes(1);
      expect(revertRecognizedTransactions).toHaveBeenCalledWith(
        undefined,
        { accountId: 42 },
        payload.trx,
      );
      expect(filterTransactions).toHaveBeenCalledWith('accountId', 42);
      expect(findRules).toHaveBeenCalledWith('applyIfAccountId', 42);
      expect(deleteBankRules).toHaveBeenCalledWith(
        rules.map((rule) => rule.id),
        payload.trx,
      );
    },
  );
});
