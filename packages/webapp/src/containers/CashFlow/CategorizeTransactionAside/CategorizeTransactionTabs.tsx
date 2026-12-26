import { Tab, Tabs } from '@blueprintjs/core';
import React from 'react';
import { CategorizeTransactionContent } from '../CategorizeTransaction/drawers/CategorizeTransactionDrawer/CategorizeTransactionContent';
import styles from './CategorizeTransactionTabs.module.scss';
import { useCategorizeTransactionTabsBoot } from './CategorizeTransactionTabsBoot';
import { MatchingBankTransaction } from './MatchingTransaction';

/** Displays the selected categorization or matching panel for the current feed rows. */
export function CategorizeTransactionTabs() {
  const { selectedTabId, setSelectedTabId } =
    useCategorizeTransactionTabsBoot();

  return (
    <Tabs
      id="bank-transaction-review"
      size="large"
      renderActiveTabPanelOnly
      selectedTabId={selectedTabId}
      onChange={setSelectedTabId}
      className={styles.tabs}
    >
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
