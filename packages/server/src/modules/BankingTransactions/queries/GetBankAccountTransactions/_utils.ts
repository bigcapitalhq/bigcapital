import * as R from 'ramda';
import { BankTransactionStatus } from './_constants';

/**
 * Resolves the register and drawer actions from the same bank feed references.
 */
export function getBankTransactionFeedLink(
  categorizedFeedId?: number | null,
  matchedFeedId?: number | null,
) {
  if (categorizedFeedId != null) {
    return {
      status: BankTransactionStatus.Categorized,
      uncategorizedTransactionId: categorizedFeedId,
    };
  }
  if (matchedFeedId != null) {
    return {
      status: BankTransactionStatus.Matched,
      uncategorizedTransactionId: matchedFeedId,
    };
  }
  return {
    status: BankTransactionStatus.Manual,
    uncategorizedTransactionId: null,
  };
}

export const groupUncategorizedTransactions = (
  uncategorizedTransactions: any,
): Map<string, any> => {
  return new Map(
    R.toPairs(
      R.groupBy(
        (transaction: any) =>
          `${transaction.categorizeRefType}-${transaction.categorizeRefId}`,
        uncategorizedTransactions,
      ),
    ),
  );
};

export const groupMatchedBankTransactions = (
  uncategorizedTransactions: any,
): Map<string, any> => {
  return new Map(
    R.toPairs(
      R.groupBy(
        (transaction: any) =>
          `${transaction.referenceType}-${transaction.referenceId}`,
        uncategorizedTransactions,
      ),
    ),
  );
};

export const formatBankTransactionsStatus = (status) => {
  switch (status) {
    case 'categorized':
      return 'Categorized';
    case 'matched':
      return 'Matched';
    case 'manual':
      return 'Manual';
  }
};

export const getBankAccountTransactionsDefaultQuery = () => {
  return {
    pageSize: 50,
    page: 1,
    numberFormat: {
      precision: 2,
      divideOn1000: false,
      showZero: false,
      formatMoney: 'total',
      negativeFormat: 'mines',
    },
  };
};
