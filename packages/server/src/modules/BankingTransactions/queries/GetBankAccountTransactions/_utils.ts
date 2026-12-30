import { groupBy } from 'lodash';
import { BankTransactionStatus } from './_constants';
import type { UncategorizedBankTransaction } from '../../models/UncategorizedBankTransaction';
import type { MatchedBankTransaction } from '@/modules/BankingMatching/models/MatchedBankTransaction';

// The register and details need the review state, not the bank's JSON snapshot.
export const bankFeedLinkColumns = [
  'id',
  'bankUpdatedAt',
  'bankUpdateResolvedAt',
] as const;

type FeedSource = Pick<
  UncategorizedBankTransaction,
  (typeof bankFeedLinkColumns)[number]
>;

/**
 * Resolves the register and drawer actions from the same bank feed references.
 */
export function getBankTransactionFeedLink(
  sources: readonly FeedSource[] = [],
  matchedFeedId?: number | null,
) {
  const categorizedFeedId = sources[0]?.id;
  return {
    status:
      categorizedFeedId != null
        ? BankTransactionStatus.Categorized
        : matchedFeedId != null
          ? BankTransactionStatus.Matched
          : BankTransactionStatus.Manual,
    uncategorizedTransactionId: categorizedFeedId ?? matchedFeedId ?? null,
    hasBankUpdate: sources.some(
      /** Include changes on any row of a grouped posting. */
      (row) => row.bankUpdatedAt != null && row.bankUpdateResolvedAt == null,
    ),
    hasAcknowledgedBankUpdate: sources.some(
      /** Keep accepted differences available for reconciliation. */
      (row) => row.bankUpdateResolvedAt != null,
    ),
  };
}

/** Group the ordered bank feed sources by the posting they created. */
export function groupUncategorizedTransactions(
  rows: UncategorizedBankTransaction[],
) {
  return groupBy(
    rows,
    /** Separate different posting types that share a numeric ID. */
    (row) => `${row.categorizeRefType}-${row.categorizeRefId}`,
  );
}

/** Index matches by their ledger references in feed ID order. */
export function groupMatchedBankTransactions(rows: MatchedBankTransaction[]) {
  return groupBy(
    rows,
    /** Match the same ledger reference used for categorized transactions. */
    (row) => `${row.referenceType}-${row.referenceId}`,
  );
}

/** Formats the register status for the transaction list. */
export const formatBankTransactionsStatus = (status: BankTransactionStatus) => {
  switch (status) {
    case 'categorized':
      return 'Categorized';
    case 'matched':
      return 'Matched';
    case 'manual':
      return 'Manual';
  }
};

/** Supplies the initial pagination and amount format for a register. */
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
