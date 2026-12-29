import { Transformer } from '../Transformer/Transformer';
import { Account } from './models/Account.model';
import { flatToNestedArray } from '@/utils/flat-to-nested-array';
import { assocDepthLevelToObjectTree } from '@/utils/assoc-depth-level-to-object-tree';
import { nestedArrayToFlatten } from '@/utils/nested-array-to-flatten';
import { IAccountsStructureType } from './Accounts.types';

export class AccountTransformer extends Transformer {
  /**
   * Lists the computed fields included in each account response.
   */
  public includeAttributes = (): string[] => {
    return [
      'accountTypeLabel',
      'accountNormalFormatted',
      'formattedAmount',
      'flattenName',
      'bankBalanceFormatted',
      'lastFeedsUpdatedAtFormatted',
      'isFeedsPaused',
    ];
  };

  /**
   * Omits the underlying bank connection from the account response.
   */
  public excludeAttributes = (): string[] => {
    return ['plaidItem'];
  };

  /**
   * Builds the display name from the root account down to the current account.
   */
  public flattenName = (account: Account): string => {
    const parentDependantsIds = this.options.accountsGraph.dependantsOf(
      account.id,
    );
    const parentNames = parentDependantsIds.map(
      (id) => this.options.accountsGraph.getNodeData(id).name,
    );
    return [...parentNames, account.name].join(': ');
  };

  /**
   * Formats the ledger balance in the account's currency.
   */
  protected formattedAmount = (account: Account): string => {
    return this.formatMoney(account.amount, {
      currencyCode: account.currencyCode,
    });
  };

  /**
   * Formats the bank balance in the account's currency.
   */
  protected bankBalanceFormatted = (account: Account): string => {
    return this.formatMoney(account.bankBalance, {
      currencyCode: account.currencyCode,
    });
  };

  /**
   * Formats the last bank feed update or returns an empty string if absent.
   */
  protected lastFeedsUpdatedAtFormatted = (account: Account): string => {
    return account.lastFeedsUpdatedAt
      ? this.formatDate(account.lastFeedsUpdatedAt)
      : '';
  };

  /**
   * Reports whether the account's bank connection is paused.
   */
  protected isFeedsPaused = (account: Account): boolean => {
    return account.plaidItem?.isPaused || false;
  };

  /**
   * Translates the account type label for the current locale.
   */
  protected accountTypeLabel = (account: Account): string => {
    return this.context.i18n.t(account.accountTypeLabel);
  };

  /**
   * Translates the normal debit or credit balance label.
   */
  protected accountNormalFormatted = (account: Account): string => {
    return this.context.i18n.t(account.accountNormalFormatted);
  };

  /**
   * Builds the account tree and assigns one-based depth levels before
   * optionally flattening it in parent-first order.
   */
  protected postCollectionTransform = (accounts: Account[]) => {
    const tree = flatToNestedArray(accounts, {
      id: 'id',
      parentId: 'parentAccountId',
    });
    const leveledTree = assocDepthLevelToObjectTree(tree, 1, 'accountLevel');
    return this.options.structure === IAccountsStructureType.Flat
      ? nestedArrayToFlatten(leveledTree)
      : leveledTree;
  };
}
