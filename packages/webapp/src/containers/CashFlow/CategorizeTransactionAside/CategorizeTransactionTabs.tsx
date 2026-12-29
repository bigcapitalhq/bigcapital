import { Tab, Tabs } from '@blueprintjs/core';
import { isEmpty } from 'lodash';
import React from 'react';
import { CategorizeTransactionContent } from '../CategorizeTransaction/drawers/CategorizeTransactionDrawer/CategorizeTransactionContent';
import styles from './CategorizeTransactionTabs.module.scss';
import { useCategorizeTransactionTabsBoot } from './CategorizeTransactionTabsBoot';
import {
  MatchingBankTransaction,
  PerfectMatchBankTransaction,
} from './MatchingTransaction';
import { findNearestAmountMatch } from './utils';
import { ContentLoading } from '@/components/Loading';
import { useGetBankTransactionsMatches } from '@/hooks/query/banking';

export function CategorizeTransactionTabs() {
  const { uncategorizedTransactionIds } = useCategorizeTransactionTabsBoot();

  // Shares the same query cache with `MatchingTransactionBoot`, so the
  // matches are fetched only once.
  const { data: matchingTransactions, isLoading } =
    useGetBankTransactionsMatches(uncategorizedTransactionIds);

  // Wait for the matches to decide the default tab, since
  // `defaultSelectedTabId` is only read on mount.
  if (isLoading) {
    return <ContentLoading />;
  }
  const matches: Array<any> = [
    ...(matchingTransactions?.perfectMatches ?? []),
    ...(matchingTransactions?.possibleMatches ?? []),
  ];
  const hasPerfectMatch = !!findNearestAmountMatch(
    matches,
    matchingTransactions?.totalPending ?? 0,
  );
  // The perfect match comes first, then the other matches to choose from.
  const defaultSelectedTabId = hasPerfectMatch
    ? 'perfect-match'
    : !isEmpty(matches)
      ? 'matching'
      : 'categorize';

  return (
    <Tabs
      large
      renderActiveTabPanelOnly
      defaultSelectedTabId={defaultSelectedTabId}
      className={styles.tabs}
    >
      <Tab
        id="perfect-match"
        title="Perfect Match"
        panel={<PerfectMatchBankTransaction />}
      />
      <Tab
        id="categorize"
        title="Categorize Transaction"
        panel={<CategorizeTransactionContent />}
      />
      <Tab
        id="matching"
        title="Matching Transaction"
        panel={<MatchingBankTransaction />}
      />
    </Tabs>
  );
}
